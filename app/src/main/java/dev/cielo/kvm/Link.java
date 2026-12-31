package dev.cielo.kvm;

import android.content.ContentResolver;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;

import okhttp3.*;

import okio.BufferedSink;
import okio.BufferedSource;
import okio.ByteString;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLException;
import javax.net.ssl.X509TrustManager;

/**
 * A single GLKVM or JetKVM session. Credentials, HTTP endpoints and server identity stay on
 * this side of the trusted local WebView.
 */
final class Link {
    interface Events {
        void emit(String type, Object... args);
    }

    static final class Failure extends IOException {
        Failure(String message) {
            super(message);
        }
    }

    static String reason(Exception e) {
        if (e instanceof Failure) return e.getMessage();
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof CertificateException)
                return "El certificado del KVM ha cambiado. Verifica la huella antes de volver a"
                           + " vincularlo.";
        }
        if (e instanceof UnknownHostException)
            return "Dirección no válida o fuera de la red local y Tailscale.";
        if (e instanceof SocketTimeoutException) return "El KVM tarda demasiado en responder.";
        if (e instanceof SSLException)
            return "No se pudo establecer una conexión TLS de confianza con el KVM.";
        if (e instanceof SecurityException || e instanceof FileNotFoundException)
            return "No hay acceso al archivo seleccionado.";
        if (e instanceof JSONException)
            return "La respuesta del KVM no es compatible. Comprueba el firmware.";
        if (e instanceof IllegalArgumentException)
            return "Comprueba la dirección y el puerto del KVM.";
        return "No se pudo completar la conexión. Comprueba el KVM, la red y Tailscale.";
    }

    private final SharedPreferences prefs;
    private final Events events;
    private final String origin;
    private final boolean automatic;
    private volatile boolean jet;
    private final boolean cleartext;
    private final OkHttpClient client;
    private final Map<Integer, WebSocket> sockets = new ConcurrentHashMap<>();
    private volatile boolean closed, verified;
    private volatile String token, pending;
    private final String expected;
    private volatile String observed;

    static boolean privateAddress(InetAddress ip) {
        byte[] b = ip.getAddress();
        if (b.length == 4) {
            int a = b[0] & 255, c = b[1] & 255;
            return a == 10
                    || (a == 172 && c >= 16 && c <= 31)
                    || (a == 192 && c == 168)
                    || (a == 100 && c >= 64 && c <= 127);
        }
        return b.length == 16 && (b[0] & 0xfe) == 0xfc;
    }

    static HttpUrl parseAddress(String raw) throws IOException {
        return parseAddress(raw, "gl");
    }

    static HttpUrl parseAddress(String raw, String provider) throws IOException {
        boolean canUseJet = "jet".equals(provider) || "auto".equals(provider);
        if (!canUseJet && !"gl".equals(provider)) throw new Failure("Modelo de KVM desconocido.");
        String addr = raw == null ? "" : raw.trim();
        // HTTP must be explicitly requested and confirmed in the host UI.
        // A bare address always means HTTPS, even for JetKVM.
        boolean http = canUseJet && addr.regionMatches(true, 0, "http://", 0, 7);
        if (addr.regionMatches(true, 0, "https://", 0, 8)) addr = addr.substring(8);
        else if (http) addr = addr.substring(7);
        if (addr.endsWith("/")) addr = addr.substring(0, addr.length() - 1);
        if (addr.isEmpty() || addr.length() > 300 || !addr.matches("[a-zA-Z0-9.\\-_:\\[\\]]+"))
            throw new Failure(canUseJet
                    ? "Usa el nombre o la IP del KVM sin rutas."
                    : "Usa el nombre o la IP del KVM. Solo se admite HTTPS sin rutas.");
        if (!addr.startsWith("[") && addr.indexOf(':') != addr.lastIndexOf(':'))
            addr = "[" + addr + "]";
        HttpUrl u = HttpUrl.parse((http ? "http://" : "https://") + addr);
        if (u == null) throw new Failure("Dirección del KVM no válida.");
        String host = u.host();
        if (host.contains(":") || host.matches("[0-9.]+")) {
            if (!privateAddress(InetAddress.getByName(host))) throw new UnknownHostException();
        }
        return u;
    }

    private static String fingerprint(X509Certificate leaf) throws CertificateException {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(leaf.getEncoded());
            StringBuilder out = new StringBuilder(64);
            for (byte b : digest) out.append(String.format(Locale.ROOT, "%02x", b & 255));
            return out.toString();
        } catch (Exception e) {
            throw new CertificateException(e);
        }
    }

    String origin() {
        return origin;
    }

    String pinKey() {
        return "pin:" + origin;
    }

    boolean isJet() {
        return jet;
    }

    boolean isAuthenticated() {
        return !closed && verified && token != null;
    }

    boolean usedPassword() {
        String session = token;
        return isAuthenticated() && session != null && !session.isEmpty();
    }

    String passwordBinding() throws Failure {
        if (closed || cleartext || !verified || observed == null || expected.isEmpty()
                || !observed.equalsIgnoreCase(prefs.getString(pinKey(), "")))
            throw new Failure("La contraseña guardada requiere una conexión HTTPS verificada.");
        return origin + "\n" + observed + "\n" + (jet ? "jet" : "gl");
    }

    private void checkCleartext(String host) throws Failure {
        // Pins are per origin, but switching protocols also changes default
        // ports. A previously paired host stays on TLS across those changes.
        for (String key : prefs.getAll().keySet()) {
            if (!key.startsWith("pin:https://")) continue;
            HttpUrl pinned = HttpUrl.parse(key.substring(4));
            if (pinned != null && pinned.host().replaceFirst("[.]+$", "")
                    .equalsIgnoreCase(host.replaceFirst("[.]+$", "")))
                throw new Failure("Este KVM ya está vinculado por HTTPS. Usa su dirección HTTPS.");
        }
    }

    Link(String addr, SharedPreferences prefs, Events events, String approvedSha256)
            throws Exception {
        this(addr, prefs, events, approvedSha256, "gl");
    }

    Link(String addr, SharedPreferences prefs, Events events, String approvedSha256, String provider)
            throws Exception {
        this(addr, prefs, events, approvedSha256, provider, false);
    }

    Link(String addr, SharedPreferences prefs, Events events, String approvedSha256, String provider,
            boolean httpsOnly) throws Exception {
        this.prefs = prefs;
        this.events = events;
        HttpUrl endpoint = parseAddress(addr, provider);
        if (httpsOnly && !endpoint.isHttps()) throw new Failure("Esta versión requiere HTTPS.");
        automatic = "auto".equals(provider);
        jet = "jet".equals(provider);
        cleartext = !endpoint.isHttps();
        String base = endpoint.toString();
        origin = base.substring(0, base.length() - 1);
        String saved = prefs.getString(pinKey(), "");
        String approved = approvedSha256 == null ? "" : approvedSha256;
        if (cleartext) {
            checkCleartext(endpoint.host());
            if (!approved.isEmpty() || !saved.isEmpty()) throw new CertificateException();
        }
        if (!saved.isEmpty() && !approved.isEmpty() && !saved.equalsIgnoreCase(approved))
            throw new CertificateException();
        expected = saved.isEmpty() ? approved : saved;
        if (!expected.isEmpty() && !expected.matches("[a-fA-F0-9]{64}"))
            throw new CertificateException();

        // Private appliances commonly have self-signed certificates. Use the
        // user-confirmed, per-origin leaf fingerprint as the whole identity.
        // An unpaired TLS link permits only an anonymous status probe.
        X509TrustManager trust =
                new X509TrustManager() {
                    public void checkClientTrusted(X509Certificate[] c, String kind)
                            throws CertificateException {
                        throw new CertificateException();
                    }

                    public void checkServerTrusted(X509Certificate[] c, String kind)
                            throws CertificateException {
                        if (c == null || c.length == 0) throw new CertificateException();
                        String hash = fingerprint(c[0]);
                        if (!expected.isEmpty() && !expected.equalsIgnoreCase(hash))
                            throw new CertificateException();
                        if (observed != null && !observed.equals(hash))
                            throw new CertificateException();
                        observed = hash;
                    }

                    public X509Certificate[] getAcceptedIssuers() {
                        return new X509Certificate[0];
                    }
                };
        SSLContext tls = SSLContext.getInstance("TLS");
        tls.init(null, new X509TrustManager[] {trust}, null);
        client =
                new OkHttpClient.Builder()
                        .sslSocketFactory(tls.getSocketFactory(), trust)
                        .hostnameVerifier(
                                (host, session) -> {
                                    if (!endpoint.host().equals(host) || observed == null)
                                        return false;
                                    try {
                                        String leaf =
                                                fingerprint(
                                                        (X509Certificate)
                                                                session.getPeerCertificates()[0]);
                                        return leaf.equals(observed)
                                                && (expected.isEmpty()
                                                        || leaf.equalsIgnoreCase(expected));
                                    } catch (Exception bad) {
                                        return false;
                                    }
                                })
                        .dns(
                                host -> {
                                    if (!endpoint.host().equals(host))
                                        throw new UnknownHostException();
                                    List<InetAddress> allowed = new ArrayList<>();
                                    for (InetAddress ip : InetAddress.getAllByName(host))
                                        if (privateAddress(ip)) allowed.add(ip);
                                    if (allowed.isEmpty()) throw new UnknownHostException();
                                    return allowed;
                                })
                        .proxy(Proxy.NO_PROXY)
                        .followRedirects(false)
                        .followSslRedirects(false)
                        .retryOnConnectionFailure(false)
                        .protocols(Collections.singletonList(Protocol.HTTP_1_1))
                        .connectTimeout(8, TimeUnit.SECONDS)
                        .readTimeout(45, TimeUnit.SECONDS)
                        .writeTimeout(45, TimeUnit.SECONDS)
                        .build();
    }

    // One user-selected origin, anonymous requests only. Keep these separate
    // from request(), which is available only after the probe and TLS approval.
    private boolean checkingRoute;

    private Response anonymousStatus(String path) throws Exception {
        if (closed) throw new Failure("Sesión cerrada.");
        Request r = new Request.Builder()
                .url(origin + path)
                .header("Cache-Control", "no-store")
                .build();
        Call status = client.newCall(r);
        if (checkingRoute) status.timeout().timeout(3500, TimeUnit.MILLISECONDS);
        Response res = status.execute();
        if (!cleartext && (observed == null || res.handshake() == null)) {
            res.close();
            throw new CertificateException();
        }
        return res;
    }

    private static Object document(Response res, long limit) throws IOException {
        ResponseBody body = res.body();
        MediaType type = body == null ? null : body.contentType();
        if (type == null || !"application".equalsIgnoreCase(type.type())
                || !"json".equalsIgnoreCase(type.subtype())
                || body.source().request(limit + 1)) return null;
        try {
            JSONTokener input = new JSONTokener(body.string());
            Object root = input.nextValue();
            if (input.nextClean() == 0) return root;
        } catch (JSONException ignored) {
            // A front end or unrelated device can return a non-JSON page.
        }
        return null;
    }

    private static JSONObject statusBody(Response res) throws IOException {
        Object status = document(res, 64L * 1024);
        return status instanceof JSONObject ? (JSONObject) status : null;
    }

    private static boolean isGlStatus(int code, JSONObject payload) {
        if (payload == null || payload.length() != 2) return false;
        JSONObject result = payload.optJSONObject("result");
        if (result == null) return false;
        if (code == 200) return Boolean.TRUE.equals(payload.opt("ok")) && result.length() == 0;
        if (!Boolean.FALSE.equals(payload.opt("ok"))) return false;
        if (result.has("error_msg") && !(result.opt("error_msg") instanceof String)) return false;
        if (result.length() != (result.has("error_msg") ? 2 : 1)) return false;
        Object error = result.opt("error");
        return (code == 401 && "UnauthorizedError".equals(error))
                || (code == 403 && "ForbiddenError".equals(error));
    }

    private boolean detectJet() throws Exception {
        try (Response status = anonymousStatus("/device/status")) {
            JSONObject data = status.code() == 200 ? statusBody(status) : null;
            if (data != null && data.opt("isSetup") instanceof Boolean
                    && data.opt("sku") instanceof String
                    && data.getString("sku").matches("(?i)jetkvm(?:[-_][a-z0-9_-]+)?")) {
                if (!data.getBoolean("isSetup"))
                    throw new Failure("Completa la configuración inicial en la web de JetKVM.");
                return true;
            }
        }
        // Cleartext is an explicit opt-in for JetKVM. Never try GL routes over HTTP.
        if (cleartext)
            throw new Failure("No se reconoce JetKVM. Selecciona JetKVM manualmente o usa HTTPS.");
        try (Response status = anonymousStatus("/api/auth/check")) {
            if (isGlStatus(status.code(), statusBody(status))) return false;
        }
        throw new Failure("No se pudo identificar el KVM. Elige GLKVM o JetKVM manualmente.");
    }

    private void probeSelectedProvider() throws Exception {
        try (Response res = anonymousStatus(jet ? "/device/status" : "/api/auth/check")) {
            if (jet) {
                if (!res.isSuccessful())
                    throw new Failure("No se ha encontrado la API de JetKVM en esa dirección.");
                Object setup = unpack(res).opt("isSetup");
                if (!(setup instanceof Boolean))
                    throw new Failure("JetKVM no ha indicado si está configurado.");
                if (!Boolean.TRUE.equals(setup))
                    throw new Failure("Completa la configuración inicial en la web de JetKVM.");
            } else if (!res.isSuccessful() && res.code() != 401 && res.code() != 403) {
                throw new Failure("No se ha encontrado la API de GLKVM en esa dirección.");
            }
        }
    }

    // Only a previously paired HTTPS endpoint can participate. The caller
    // owns a temporary Link, separate from any active session and its cookies.
    boolean reachable() throws Exception {
        if (closed || verified || automatic || cleartext || expected.isEmpty()
                || !expected.equalsIgnoreCase(prefs.getString(pinKey(), ""))) return false;
        checkingRoute = true;
        probeSelectedProvider();
        return !closed && expected.equalsIgnoreCase(observed)
                && expected.equalsIgnoreCase(prefs.getString(pinKey(), ""));
    }

    JSONObject probe() throws Exception {
        return probe(false);
    }

    JSONObject probe(boolean allowHttp) throws Exception {
        if (closed) throw new Failure("Sesión cerrada.");
        if (verified) throw new Failure("La sesión ya se ha verificado.");
        if (cleartext && !allowHttp) throw new Failure("El acceso HTTP requiere confirmación.");
        if (automatic) jet = detectJet();
        else probeSelectedProvider();
        if (closed) throw new Failure("Sesión cerrada.");
        JSONObject result = new JSONObject();
        if (automatic) result.put("provider", jet ? "jet" : "gl");
        if (!cleartext) {
            if (expected.isEmpty())
                return result.put("verify", observed).put("host", origin);
            if (!expected.equalsIgnoreCase(observed) || closed) throw new CertificateException();
            synchronized (prefs) {
                String saved = prefs.getString(pinKey(), "");
                if (!saved.isEmpty() && !saved.equalsIgnoreCase(observed))
                    throw new CertificateException();
                if (saved.isEmpty() && !prefs.edit().putString(pinKey(), observed).commit())
                    throw new Failure("No se pudo guardar la huella.");
            }
        }
        verified = true;
        return result.put("ok", true);
    }

    Request.Builder request(String path, boolean authenticated) throws Failure {
        if (!verified || closed) throw new Failure("Vuelve a conectar el KVM.");
        if (jet && !("/device".equals(path) || "/auth/login-local".equals(path)
                || "/auth/logout".equals(path) || "/webrtc/signaling/client".equals(path)))
            throw new Failure("Esta función solo está disponible en GLKVM.");
        Request.Builder b =
                new Request.Builder()
                        .url(origin + path)
                        .header("Cache-Control", "no-store")
                        .header("User-Agent", "Cielo/0.2 Android");
        if (jet) b.header("Origin", origin);
        if (authenticated) {
            String t = token;
            if (t == null) throw new Failure("Inicia sesión en el KVM.");
            if (!t.isEmpty()) b.header("Cookie", jet ? t : "auth_token=" + t);
        }
        return b;
    }

    private static void check(Response r) throws Failure {
        if (r.isSuccessful()) return;
        switch (r.code()) {
            case 401:
            case 403:
                throw new Failure(
                        "Acceso rechazado. Revisa la contraseña o la aprobación en el KVM.");
            case 404:
            case 405:
                throw new Failure("El firmware no ofrece esta función.");
            case 409:
            case 423:
                throw new Failure("El dispositivo está ocupado o el archivo ya existe.");
            case 429:
                throw new Failure("Demasiados intentos. Espera antes de volver a conectar.");
            case 507:
                throw new Failure("No hay espacio suficiente en el KVM.");
            default:
                throw new Failure("El KVM ha rechazado la operación (HTTP " + r.code() + ").");
        }
    }

    private static JSONObject unpack(Response r) throws Exception {
        check(r);
        if (r.body() == null || r.body().source().request(8L * 1024 * 1024 + 1))
            throw new Failure("Respuesta inesperada del KVM.");
        JSONObject payload = new JSONObject(r.body().string());
        if (!payload.optBoolean("ok", true))
            throw new Failure("El KVM no pudo realizar la operación.");
        JSONObject result = payload.optJSONObject("result");
        return result != null ? result : payload;
    }

    JSONObject json(Request req) throws Exception {
        try (Response r = client.newCall(req).execute()) {
            return unpack(r);
        }
    }

    JSONObject get(String path) throws Exception {
        return json(request("/api/" + path, true).build());
    }

    JSONObject post(String path) throws Exception {
        return json(request("/api/" + path, true).post(new FormBody.Builder().build()).build());
    }

    JSONObject edidList() throws Exception {
        Request req = request("/api/upgrade/edid_list", true).build();
        try (Response r = client.newCall(req).execute()) {
            check(r);
            // GL firmware serves edid.json directly, unlike its other API endpoints.
            Object list = document(r, 8L * 1024 * 1024);
            if (list instanceof JSONObject && !Boolean.FALSE.equals(((JSONObject) list).opt("ok")))
                list = ((JSONObject) list).optJSONArray("result");
            if (!(list instanceof JSONArray)) throw new Failure("Lista de EDID no válida.");
            return new JSONObject().put("entries", list);
        }
    }

    JSONObject login(String user, String password, boolean complete) throws Exception {
        if (jet) {
            if (complete) throw new Failure("JetKVM no tiene aprobaciones pendientes.");
            return loginJet(password);
        }
        FormBody.Builder form = new FormBody.Builder();
        if (complete) {
            String t = pending;
            if (t == null) throw new Failure("La aprobación ya no está pendiente.");
            form.add("two_step_token", t);
        } else {
            token = pending = null;
            form.add("user", user == null || user.isEmpty() ? "admin" : user)
                    .add("passwd", password == null ? "" : password);
        }
        String path = complete ? "/api/auth/two_step_complete" : "/api/auth/login";
        Request req = request(path, false).post(form.build()).build();
        try (Response r = client.newCall(req).execute()) {
            JSONObject result = unpack(r);
            if (closed) throw new Failure("Sesión cerrada.");
            if (result.optBoolean("two_step_required")) {
                pending = result.getString("two_step_token");
                return new JSONObject().put("pending", true);
            }
            if (complete && "pending".equals(result.optString("status")))
                return new JSONObject().put("pending", true);
            String t = result.optString("token", "");
            if (t.isEmpty()) {
                for (Cookie cookie : Cookie.parseAll(req.url(), r.headers()))
                    if ("auth_token".equals(cookie.name())) t = cookie.value();
            }
            if (t.isEmpty()) {
                // A KVM with authentication disabled still has to confirm
                // access. Never treat an arbitrary empty response as a login.
                json(request("/api/auth/check", false).build());
            } else if (!t.matches("[a-zA-Z0-9+=._~-]{1,1024}")) {
                throw new Failure("Sesión no válida.");
            }
            synchronized (sockets) {
                if (closed) throw new Failure("Sesión cerrada.");
                pending = null;
                token = t;
            }
            return new JSONObject().put("ok", true);
        }
    }

    private JSONObject loginJet(String password) throws Exception {
        // Check the actual protection mode before transmitting a password.
        // A device with noPassword should never receive user credentials.
        token = null;
        String session = "";
        Request device = request("/device", false).build();
        try (Response r = client.newCall(device).execute()) {
            if (r.code() != 401) {
                if (!"noPassword".equals(unpack(r).optString("authMode")))
                    throw new Failure("Modo de acceso de JetKVM desconocido.");
                return jetSession(session);
            }
        }
        if (password == null || password.isEmpty())
            throw new Failure("Introduce la contraseña local de JetKVM.");
        RequestBody body = RequestBody.create(
                new JSONObject().put("password", password).toString(),
                MediaType.get("application/json; charset=utf-8"));
        Request login = request("/auth/login-local", false).post(body).build();
        try (Response r = client.newCall(login).execute()) {
            check(r);
            // JetKVM 0.5.12 uses a different cookie name on TLS. Older
            // firmware and TLS-terminating reverse proxies use authToken.
            for (Cookie cookie : Cookie.parseAll(login.url(), r.headers())) {
                if (!cookie.matches(device.url()) || cookie.expiresAt() <= System.currentTimeMillis()
                        || !cookie.value().matches("[a-zA-Z0-9+=._~-]{1,1024}")) continue;
                if ("__Secure-authToken".equals(cookie.name()) && cookie.secure() && !cleartext) {
                    session = cookie.name() + "=" + cookie.value();
                    break;
                }
                if ("authToken".equals(cookie.name())) session = cookie.name() + "=" + cookie.value();
            }
        }
        if (session.isEmpty())
            throw new Failure("JetKVM no ha devuelto una sesión válida.");
        JSONObject confirmed = json(request("/device", false).header("Cookie", session).build());
        if (!"password".equals(confirmed.optString("authMode")))
            throw new Failure("JetKVM no ha confirmado el acceso local.");
        return jetSession(session);
    }

    private JSONObject jetSession(String session) throws Exception {
        synchronized (sockets) {
            if (closed) throw new Failure("Sesión cerrada.");
            token = session;
        }
        return new JSONObject().put("ok", true);
    }

    private static boolean mounted(JSONObject state, String key) {
        JSONObject d = state.optJSONObject(key);
        return d != null && d.optBoolean("connected");
    }

    private static boolean hasTransfer(JSONObject storage, String key) {
        Object value = storage.opt(key);
        return !storage.isNull(key)
                && !Boolean.FALSE.equals(value)
                && !(value instanceof Number && ((Number) value).longValue() == 0);
    }

    private JSONObject idle(boolean allowMounted) throws Exception {
        JSONObject state = get("msd");
        JSONObject storage = state.optJSONObject("storage");
        if (state.optBoolean("busy")
                || (storage != null
                        && (hasTransfer(storage, "uploading")
                                || hasTransfer(storage, "downloading"))))
            throw new Failure("Hay una transferencia en curso.");
        if (!allowMounted && (mounted(state, "drive_partition") || mounted(state, "drive")))
            throw new Failure("Expulsa primero la unidad del ordenador y desconéctala en Cielo.");
        return state;
    }

    private static String filename(String name) throws Failure {
        if (name == null
                || name.isEmpty()
                || name.length() > 255
                || !name.equals(name.trim())
                || name.equals(".")
                || name.equals("..")
                || name.indexOf('/') >= 0
                || name.indexOf('\\') >= 0
                || name.matches("(?s).*\\p{Cntrl}.*"))
            throw new Failure("Nombre de archivo no válido.");
        return name;
    }

    private static String encode(String value) throws Exception {
        return URLEncoder.encode(value, "UTF-8").replace("+", "%20");
    }

    private static JSONObject storage(JSONObject state) throws Exception {
        JSONObject s = state.optJSONObject("storage");
        if (s == null || s.optJSONObject("images") == null)
            throw new Failure("El almacenamiento virtual no está disponible.");
        return s;
    }

    synchronized JSONObject resetUsb() throws Exception {
        idle(false);
        return post("system/reinit_udc");
    }

    private JSONObject newImageStorage(String name) throws Exception {
        JSONObject store = storage(idle(false));
        Iterator<String> existing = store.getJSONObject("images").keys();
        while (existing.hasNext())
            if (name.equalsIgnoreCase(existing.next()))
                throw new Failure("Ya existe ese nombre en el USB. Cambia el nombre del archivo.");
        return store;
    }

    private static String imageUrl(Object raw) throws Failure {
        String message = "Usa una URL HTTP o HTTPS válida, sin credenciales ni fragmentos.";
        if (!(raw instanceof String)) throw new Failure(message);
        String text = (String) raw;
        if (text.length() > 4096 || text.indexOf('\\') >= 0 || text.indexOf('#') >= 0
                || text.matches("(?is).*%(?:0[0-9a-f]|1[0-9a-f]|7f).*"))
            throw new Failure(message);
        try {
            URI uri = new URI(text);
            String authority = uri.getRawAuthority();
            if (authority == null || authority.contains("@") || authority.contains("%"))
                throw new Failure(message);
        } catch (URISyntaxException e) {
            throw new Failure(message);
        }
        HttpUrl url = HttpUrl.parse(text);
        if (url == null) throw new Failure(message);
        String host = url.host().replaceFirst("[.]+$", "");
        if (host.isEmpty() || host.equals("localhost") || host.endsWith(".localhost"))
            throw new Failure(message);
        // Validate literals without resolving the file host on the phone. The
        // KVM itself fetches the URL using its own network and TLS settings.
        if (host.contains(":")) {
            if (!host.matches("(?:f[cd][a-f0-9]{2}|[23][a-f0-9]{3}):.*"))
                throw new Failure(message);
        } else if (host.matches("(?i)(?:0x[0-9a-f]+|[0-9]+)(?:[.](?:0x[0-9a-f]+|[0-9]+))*")) {
            String[] octets = host.split("[.]");
            if (octets.length != 4) throw new Failure(message);
            for (String part : octets)
                if (!part.matches("0|[1-9][0-9]{0,2}") || Integer.parseInt(part) > 255)
                    throw new Failure(message);
            int first = Integer.parseInt(octets[0]);
            if (first == 0 || first == 127 || first >= 224
                    || (first == 169 && octets[1].equals("254"))) throw new Failure(message);
        }
        return url.toString();
    }

    private static long byteCount(Object value) throws Failure {
        if (!(value instanceof Long || value instanceof Integer))
            throw new Failure("El KVM no confirmó el número de bytes.");
        long count = ((Number) value).longValue();
        if (count < 0 || count > 9007199254740991L)
            throw new Failure("El tamaño de la imagen no es válido.");
        return count;
    }

    private JSONObject remote(JSONObject args) throws Exception {
        if (args.has("insecure") && !Boolean.FALSE.equals(args.opt("insecure")))
            throw new Failure("No se puede omitir la verificación TLS.");
        String name = filename(args.getString("name"));
        if (name.startsWith(".") || "lost+found".equals(name))
            throw new Failure("Nombre de archivo no válido.");
        String url = imageUrl(args.opt("url"));
        JSONObject parts = newImageStorage(name).optJSONObject("parts");
        JSONObject root = parts == null ? null : parts.optJSONObject("");
        long free = root == null ? Long.MAX_VALUE : root.optLong("free", Long.MAX_VALUE);
        String path = "/api/msd/write_remote?remove_incomplete=1&image="
                + encode(name) + "&url=" + encode(url);
        Request req = request(path, true).post(new FormBody.Builder().build()).build();
        try (Response r = client.newCall(req).execute()) {
            if (r.code() == 400) throw new Failure("GLKVM no pudo descargar la imagen. Revisa la URL.");
            check(r);
            if (r.body() == null || !"application/x-ndjson".equalsIgnoreCase(
                    r.header("Content-Type", "").split(";", 2)[0].trim()))
                throw new Failure("GLKVM no confirmó la descarga.");
            BufferedSource source = r.body().source();
            long size = -1, written = 0;
            while (!source.exhausted()) {
                if (closed || Thread.currentThread().isInterrupted())
                    throw new Failure("Transferencia cancelada.");
                // Bound each line independently without buffering the entire transfer.
                if (source.indexOf((byte) '\n', 0, 65537) < 0 && source.request(65537))
                    throw new Failure("Respuesta de descarga demasiado larga.");
                String line = source.readUtf8Line();
                if (line == null || line.trim().isEmpty())
                    throw new Failure("Respuesta de descarga no válida.");
                JSONTokener input = new JSONTokener(line);
                Object record = input.nextValue();
                if (!(record instanceof JSONObject) || input.nextClean() != 0
                        || !Boolean.TRUE.equals(((JSONObject) record).opt("ok")))
                    throw new Failure("GLKVM no pudo completar la descarga de la imagen.");
                JSONObject image = ((JSONObject) record).getJSONObject("result").getJSONObject("image");
                long total = byteCount(image.opt("size"));
                long progress = byteCount(image.opt("written"));
                if (!name.equals(image.opt("name")) || total <= 0 || (size >= 0 && size != total)
                        || progress < written || progress > total)
                    throw new Failure("Los datos de la descarga no coinciden con la imagen.");
                if (total > free) throw new Failure("No hay espacio suficiente en el KVM.");
                size = total;
                written = progress;
                events.emit("progress", written, size);
            }
            if (closed || written != size) throw new Failure("La descarga quedó incompleta.");
            return new JSONObject().put("name", name).put("size", size);
        }
    }

    // Firmware 1.10 uses POST. Some KVMD revisions expose these routes
    // only as GET. Retry only an explicit method rejection, never a timeout.
    private JSONObject partition(boolean mount) throws Exception {
        String endpoint = "msd/partition_" + (mount ? "connect" : "disconnect");
        String params = mount ? "?path=%2Fdev%2Fblock%2Fby-name%2Fmedia" : "";
        Request req =
                request("/api/" + endpoint + params, true)
                        .post(new FormBody.Builder().build())
                        .build();
        try (Response r = client.newCall(req).execute()) {
            if (r.code() != 405) return unpack(r);
        }
        return get(endpoint);
    }

    synchronized JSONObject command(String op, JSONObject a) throws Exception {
        if (jet) throw new Failure("Esta operación solo está disponible en GLKVM.");
        switch (op) {
            case "otg":
                return get("system/otg_functions?wait_ready=false");
            case "fec":
                return post("streamer/set_params?gl_webrtc=false");
            case "state":
                return get("msd");
            case "remote":
                return remote(a);
            case "remove":
                {
                    String name = filename(a.getString("name"));
                    if (!storage(idle(false)).getJSONObject("images").has(name))
                        throw new Failure("El archivo ya no está en el USB virtual.");
                    return post("msd/remove?image=" + encode(name));
                }
            case "enable":
                {
                    String key = a.getString("key");
                    if (!Arrays.asList("enable_mic", "enable_camera", "start_flash", "start_cdrom")
                            .contains(key)) throw new Failure("Función USB no válida.");
                    if (a.has("value") && !(a.opt("value") instanceof Boolean))
                        throw new Failure("Estado USB no válido.");
                    idle(false);
                    return post("system/otg_functions?" + key + "=" + a.optBoolean("value", true));
                }
            case "mount":
                {
                    JSONObject state = idle(false);
                    if (!state.optBoolean("online")
                            || state.optJSONObject("drive_partition") == null)
                        throw new Failure("Activa antes el almacenamiento USB virtual.");
                    return partition(true);
                }
            case "eject":
                if (!mounted(idle(true), "drive_partition"))
                    throw new Failure("La unidad ya está desconectada.");
                return partition(false);
            case "disc":
                {
                    String name = filename(a.getString("name"));
                    if (a.has("disk") && !(a.opt("disk") instanceof Boolean))
                        throw new Failure("Tipo de unidad no válido.");
                    boolean disk = a.optBoolean("disk", false);
                    String lower = name.toLowerCase(Locale.ROOT);
                    if (!(lower.endsWith(".iso") || (disk && (lower.endsWith(".img")
                            || lower.endsWith(".raw")))))
                        throw new Failure(disk ? "Selecciona una imagen IMG, RAW o ISO."
                                : "Selecciona una imagen ISO del almacenamiento del KVM.");
                    JSONObject images = storage(idle(false)).getJSONObject("images");
                    JSONObject meta = images.optJSONObject(name);
                    if (!images.has(name) || (meta != null && !meta.optBoolean("complete", true)))
                        throw new Failure("La imagen no está disponible o está incompleta.");
                    post("msd/set_params?image=" + encode(name) + "&cdrom=" + (disk ? 0 : 1) + "&rw=0");
                    return post("msd/set_connected?connected=1");
                }
            case "ejectDisc":
                if (!mounted(idle(true), "drive"))
                    throw new Failure("El disco ya está desconectado.");
                return post("msd/set_connected?connected=0");
            default:
                throw new Failure("Operación no disponible.");
        }
    }

    private static void ensureContent(Uri uri) throws Failure {
        if (uri == null || !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme()))
            throw new Failure("Selecciona un archivo desde Android.");
    }

    private void copy(InputStream input, OutputStream output, long size) throws IOException {
        byte[] buffer = new byte[65536];
        long total = 0, nextUpdate = 0;
        events.emit("progress", 0L, size);
        while (true) {
            if (closed || Thread.currentThread().isInterrupted())
                throw new Failure("Transferencia cancelada.");
            int count = input.read(buffer);
            if (count < 0) break;
            if (count == 0) continue;
            if (size >= 0 && total + count > size)
                throw new Failure("El tamaño del archivo ha cambiado.");
            output.write(buffer, 0, count);
            total += count;
            long now = System.nanoTime();
            if (now >= nextUpdate) {
                events.emit("progress", total, size);
                nextUpdate = now + 150_000_000L;
            }
        }
        if (size >= 0 && size != total) throw new Failure("La transferencia quedó incompleta.");
        output.flush();
        events.emit("progress", total, size);
    }

    synchronized JSONObject upload(ContentResolver cr, Uri uri) throws Exception {
        if (jet) throw new Failure("Usa el selector de imágenes de JetKVM.");
        ensureContent(uri);
        final String name;
        final long length;
        try (Cursor cursor =
                cr.query(
                        uri,
                        new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE},
                        null,
                        null,
                        null)) {
            if (cursor == null || !cursor.moveToFirst())
                throw new Failure("No se puede abrir este archivo.");
            name =
                    filename(
                            cursor.getString(
                                    cursor.getColumnIndexOrThrow(OpenableColumns.DISPLAY_NAME)));
            int idx = cursor.getColumnIndex(OpenableColumns.SIZE);
            length = idx < 0 || cursor.isNull(idx) ? -1L : cursor.getLong(idx);
        }
        if (length < 0)
            throw new Failure("Descarga el archivo en el móvil para conocer su tamaño.");
        JSONObject store = newImageStorage(name);
        JSONObject parts = store.optJSONObject("parts");
        JSONObject root = parts == null ? null : parts.optJSONObject("");
        if (root != null && root.optLong("free", Long.MAX_VALUE) < length)
            throw new Failure("No hay espacio suficiente en el KVM.");
        RequestBody body =
                new RequestBody() {
                    public MediaType contentType() {
                        return MediaType.get("application/octet-stream");
                    }

                    public long contentLength() {
                        return length;
                    }

                    public boolean isOneShot() {
                        return true;
                    }

                    public void writeTo(BufferedSink sink) throws IOException {
                        try (InputStream in = cr.openInputStream(uri)) {
                            if (in == null) throw new FileNotFoundException();
                            copy(in, sink.outputStream(), length);
                        }
                    }
                };
        JSONObject result =
                json(
                        request("/api/msd/write?remove_incomplete=1&image=" + encode(name), true)
                                .post(body)
                                .build());
        JSONObject image = result.optJSONObject("image");
        if (image != null && image.optLong("written", length) != length)
            throw new Failure("El KVM solo recibió parte del archivo.");
        return new JSONObject().put("name", name).put("size", length);
    }

    synchronized JSONObject download(ContentResolver cr, Uri uri, String name) throws Exception {
        if (jet) throw new Failure("La descarga de archivos solo está disponible en GLKVM.");
        ensureContent(uri);
        filename(name);
        JSONObject images = storage(idle(false)).getJSONObject("images");
        if (!images.has(name)) throw new Failure("El archivo ya no está en el USB virtual.");
        try (Cursor c = cr.query(uri, new String[] {OpenableColumns.SIZE}, null, null, null)) {
            if (c != null && c.moveToFirst() && !c.isNull(0) && c.getLong(0) > 0)
                throw new Failure("El archivo de destino ya contiene datos. Elige otro nombre.");
        }
        Request req = request("/api/msd/read?image=" + encode(name), true).build();
        try (Response r = client.newCall(req).execute()) {
            check(r);
            ResponseBody body = r.body();
            if (body == null
                    || r.header("Content-Type", "")
                            .toLowerCase(Locale.ROOT)
                            .contains("application/json"))
                throw new Failure("No se recibió el archivo del KVM.");
            long size = body.contentLength();
            JSONObject meta = images.optJSONObject(name);
            if (size < 0 && meta != null) size = meta.optLong("size", -1);
            try (OutputStream out = cr.openOutputStream(uri, "w");
                    InputStream in = body.byteStream()) {
                if (out == null) throw new FileNotFoundException();
                copy(in, out, size);
            }
            return new JSONObject().put("name", name).put("size", size);
        }
    }

    void open(int id, String path) throws Exception {
        boolean allowed = jet
                ? "/webrtc/signaling/client".equals(path)
                : "/api/ws?stream=1".equals(path)
                        || "/api/ws?stream=0".equals(path)
                        || "/pion/ws".equals(path);
        if (!allowed) throw new Failure("Canal no permitido.");
        Request req = request(path, true).header("Origin", origin).build();
        synchronized (sockets) {
            if (closed) throw new Failure("Sesión cerrada.");
            drop(id);
            WebSocket socket =
                    client.newWebSocket(
                            req,
                            new WebSocketListener() {
                                private void publish(
                                        WebSocket ws, String kind, Object data, boolean finished) {
                                    synchronized (sockets) {
                                        if (closed || sockets.get(id) != ws) return;
                                        if (finished) sockets.remove(id);
                                    }
                                    events.emit("socket", id, kind, data);
                                }

                                @Override
                                public void onOpen(WebSocket ws, Response response) {
                                    publish(ws, "open", "", false);
                                }

                                @Override
                                public void onMessage(WebSocket ws, String value) {
                                    publish(ws, "text", value, false);
                                }

                                @Override
                                public void onMessage(WebSocket ws, ByteString bytes) {
                                    publish(ws, "bin", bytes.base64(), false);
                                }

                                @Override
                                public void onClosing(WebSocket ws, int code, String reason) {
                                    ws.close(1000, null);
                                }

                                @Override
                                public void onClosed(WebSocket ws, int code, String reason) {
                                    publish(ws, "close", code, true);
                                }

                                @Override
                                public void onFailure(
                                        WebSocket ws, Throwable t, Response response) {
                                    publish(ws, "error", response == null ? 1006 : response.code(), true);
                                }
                            });
            sockets.put(id, socket);
        }
    }

    void send(int id, String value, boolean binary) {
        WebSocket ws = sockets.get(id);
        if (closed || ws == null) return;
        try {
            boolean ok =
                    binary
                            ? ws.send(ByteString.of(Base64.getDecoder().decode(value)))
                            : ws.send(value);
            if (ok) return;
        } catch (IllegalArgumentException ignored) {
        }
        if (sockets.remove(id, ws)) {
            ws.cancel();
            events.emit("socket", id, "error", "No se pudieron enviar los datos.");
        }
    }

    void drop(int id) {
        WebSocket ws = sockets.remove(id);
        if (ws != null && !ws.close(1000, null)) ws.cancel();
    }

    void close() {
        Request logout = null;
        if (verified && token != null && !token.isEmpty() && !closed) {
            try {
                logout =
                        request(jet ? "/auth/logout" : "/api/auth/logout", true)
                                .post(new FormBody.Builder().build())
                                .build();
            } catch (Failure ignored) {
            }
        }
        synchronized (sockets) {
            if (closed) return;
            closed = true;
            verified = false;
            token = pending = null;
            for (WebSocket socket : sockets.values()) socket.cancel();
            sockets.clear();
        }
        client.dispatcher().cancelAll();
        if (logout != null) {
            Call end = client.newCall(logout);
            end.timeout().timeout(2, TimeUnit.SECONDS);
            try (Response ignored = end.execute()) {
                /* Best effort, never retry. */
            } catch (IOException ignored) {
            }
        }
        client.connectionPool().evictAll();
        client.dispatcher().executorService().shutdown();
    }
}
