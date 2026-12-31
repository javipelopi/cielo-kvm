package dev.cielo.kvm;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.*;
import android.content.pm.InstallSourceInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageInstaller.SessionParams;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import java.io.*;
import java.net.URI;
import java.security.MessageDigest;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.TimeUnit;
import java.util.function.BiConsumer;
import java.util.regex.Pattern;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okio.ByteString;
import org.json.*;

/** The Play bundle substitutes a store-only implementation of this class. */
public final class ApkUpdates {
    static final String SIGNER = "c9515affafbca923493126e601ed78d2f4132034f7d938492ddae5a1eec85809";
    private static final String LATEST = "https://api.github.com/repos/javipelopi/cielo-kvm/releases/latest";
    private static final String DOWNLOAD = "https://github.com/javipelopi/cielo-kvm/releases/download/";
    private static final String NUMBER = "(0|[1-9][0-9]{0,8})";
    private static final Pattern VERSION = Pattern.compile(NUMBER + "[.]" + NUMBER + "[.]" + NUMBER + "(-final)?");

    private static final int SOURCES = 8;
    private static final String RESULT = "dev.cielo.kvm.client.INSTALL_RESULT";
    private static final String STATE = "apkInstall";
    private final Activity activity;
    private final UpdateHost host;
    private final PackageInstaller installer;
    // Multi-window tasks can check independently. Only one may replace the app.
    private static ApkUpdates installing;
    private JSONObject offer;
    private int request, session = -1;
    private long expectedCode;
    private boolean waitingForSources, staged;
    private volatile boolean destroyed;
    private Intent approval;

    ApkUpdates(Activity activity, UpdateHost host) {
        this.activity = activity;
        this.host = host;
        installer = activity.getPackageManager().getPackageInstaller();
    }

    String channel() {
        PackageManager pm = activity.getPackageManager();
        String app = activity.getPackageName();
        try {
            String installer, owner = null;
            boolean store = false;
            if (Build.VERSION.SDK_INT >= 30) {
                InstallSourceInfo source = pm.getInstallSourceInfo(app);
                installer = source.getInstallingPackageName();
                if (Build.VERSION.SDK_INT >= 33)
                    store = source.getPackageSource() == PackageInstaller.PACKAGE_SOURCE_STORE;
                if (Build.VERSION.SDK_INT >= 34) owner = source.getUpdateOwnerPackageName();
            } else installer = pm.getInstallerPackageName(app);
            return channel(installer, app.equals(owner) ? null : owner, store, pm.hasSigningCertificate(app,
                    ByteString.decodeHex(SIGNER).toByteArray(), PackageManager.CERT_INPUT_SHA256));
        } catch (PackageManager.NameNotFoundException | RuntimeException e) {
            return "managed";
        }
    }

    static String channel(String installer, String owner, boolean store, boolean signed) {
        if ("com.android.vending".equals(owner) || "com.android.vending".equals(installer)) return "play";
        if (owner != null || store || !signed) return "managed";
        return "apk";
    }

    // Keep this request separate from all KVM sessions, cookies and TLS decisions.
    private static JSONObject latest(String installed) throws IOException, JSONException {
        OkHttpClient client = new OkHttpClient.Builder().followRedirects(false)
                .callTimeout(15, TimeUnit.SECONDS).build();
        Request request = new Request.Builder().url(LATEST).header("User-Agent", "Cielo-KVM")
                .header("Accept", "application/vnd.github+json").build();
        try (Response r = client.newCall(request).execute()) {
            if (r.code() != 200 || r.body() == null) throw new IOException();
            return release(installed, PortableJson.read(r.body().byteStream()));
        }
    }

    private static boolean newer(String latest, String installed) throws IOException {
        var a = VERSION.matcher(latest);
        var b = VERSION.matcher(installed);
        if (!a.matches() || !b.matches()) throw new IOException();
        for (int i = 1; i <= 3; i++) {
            int diff = Integer.parseInt(a.group(i)) - Integer.parseInt(b.group(i));
            if (diff != 0) return diff > 0;
        }
        return a.group(4) != null && b.group(4) == null;
    }

    static JSONObject release(String installed, String json) throws IOException, JSONException {
        JSONTokener parser = new JSONTokener(json);
        JSONObject data = new JSONObject(parser);
        String tag = data.getString("tag_name");
        if (parser.nextClean() != 0 || !tag.startsWith("v") || !Boolean.FALSE.equals(data.opt("draft"))
                || !Boolean.FALSE.equals(data.opt("prerelease"))) throw new IOException();
        String version = tag.substring(1);
        boolean available = newer(version, installed);
        JSONArray assets = data.getJSONArray("assets");
        JSONObject result = new JSONObject().put("version", version).put("available", available);
        if (!available) return result;

        String name = "Cielo-KVM-" + version + "-Android.apk";
        String url = DOWNLOAD + tag + "/" + name;
        for (int i = 0; i < assets.length(); i++) {
            JSONObject asset = assets.getJSONObject(i);
            if (!name.equals(asset.opt("name"))) continue;
            Object value = asset.opt("size");
            long size = value instanceof Integer || value instanceof Long ? ((Number)value).longValue() : 0;
            String digest = asset.optString("digest", "");
            if (!digest.matches("sha256:[0-9a-f]{64}") || result.has("url") || !"uploaded".equals(asset.opt("state"))
                    || !url.equals(asset.opt("browser_download_url"))
                    || size <= 0 || size > 256 * 1024 * 1024)
                throw new IOException();
            result.put("size", size).put("url", url).put("digest", digest.substring(7));
        }
        if (!result.has("url")) throw new IOException();
        return result;
    }

    void check(int id, String installed) {
        offer = null;
        String source = channel();
        if (source.equals("play")) {
            // An APK whose update owner is Play must defer to the store.
            try {
                host.reply(id, new JSONObject().put("available", false).put("version", "").put("storeOnly", true));
            } catch (JSONException invalid) { host.error(id); }
            return;
        }
        if (!source.equals("apk") || installing != null) {
            host.error(id);
            return;
        }
        CompletableFuture.supplyAsync(() -> {
            try { return latest(installed); }
            catch (Exception failed) { throw new CompletionException(failed); }
        }).whenComplete((result, failure) -> activity.runOnUiThread(() -> {
            if (destroyed) return;
            if (failure != null) host.error(id);
            else {
                try {
                    if (result.has("url")) offer = new JSONObject(result.toString());
                    result.remove("url");
                    result.remove("digest");
                    host.reply(id, result);
                } catch (JSONException invalid) { host.error(id); }
            }
        }));
    }

    void download(int id) {
        if (installing != null || offer == null || !channel().equals("apk")) {
            host.error(id);
            return;
        }
        installing = this;
        request = id;
        try {
            if (!activity.getPackageManager().canRequestPackageInstalls()) {
                waitingForSources = true;
                activity.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.fromParts("package", activity.getPackageName(), null)), SOURCES);
            } else prepare();
        } catch (RuntimeException failed) { finish(false); }
    }

    boolean onActivityResult(int code, int result, Intent data) {
        if (code != SOURCES) return false;
        if (waitingForSources && installing == this) {
            waitingForSources = false;
            try {
                // Settings does not guarantee RESULT_OK. Recheck the actual grant.
                if (activity.getPackageManager().canRequestPackageInstalls()) prepare();
                else finish(true);
            } catch (RuntimeException failed) { finish(false); }
        }
        return true;
    }

    static String redirect(String location) throws IOException {
        URI uri = URI.create(location);
        if (!"https".equals(uri.getScheme()) || uri.getRawUserInfo() != null || uri.getPort() != -1
                || !("release-assets.githubusercontent.com".equals(uri.getHost())
                     || "objects.githubusercontent.com".equals(uri.getHost()))) throw new IOException();
        return location;
    }

    private static Response fetch(OkHttpClient client, String url) throws IOException {
        return client.newCall(new Request.Builder().url(url).header("User-Agent", "Cielo-KVM")
                .header("Accept-Encoding", "identity").build()).execute();
    }

    static void copyVerified(InputStream in, OutputStream out, long size, String sha256,
                             BiConsumer<Long, Long> progress) throws Exception {
        MessageDigest hash = MessageDigest.getInstance("SHA-256");
        byte[] buffer = new byte[32768];
        long written = 0, percent = 0;
        for (int n; (n = in.read(buffer)) != -1;) {
            if (n <= 0 || n > size - written) throw new IOException();
            out.write(buffer, 0, n);
            hash.update(buffer, 0, n);
            written += n;
            if (written * 100 / size > percent) {
                percent = written * 100 / size;
                progress.accept(written, size);
            }
        }
        if (written != size || !hex(hash.digest()).equals(sha256)) throw new IOException();
    }

    private static String hex(byte[] bytes) {
        StringBuilder text = new StringBuilder();
        for (byte b : bytes) text.append(Character.forDigit((b & 255) >>> 4, 16))
                .append(Character.forDigit(b & 15, 16));
        return text.toString();
    }

    private void downloadFile(File file) throws Exception {
        OkHttpClient client = new OkHttpClient.Builder().followRedirects(false)
                .callTimeout(120, TimeUnit.SECONDS).build();
        Response response = fetch(client, offer.getString("url"));
        if (response.code() == 302) {
            String location = response.header("Location", "");
            response.close();
            response = fetch(client, redirect(location));
        }
        try (Response r = response; OutputStream out = new FileOutputStream(file)) {
            if (r.code() != 200 || r.body() == null) throw new IOException();
            copyVerified(r.body().byteStream(), out, offer.getLong("size"), offer.getString("digest"),
                    (written, total) -> {
                        if (destroyed) throw new IllegalStateException();
                        host.progress(written, total);
                    });
        }
    }

    static boolean matches(String version, String app, long installedCode, String packageName,
                           String versionName, long versionCode, String signer) {
        return app.equals(packageName) && versionCode > installedCode && SIGNER.equals(signer)
                && version.replaceFirst("-final$", "").equals(versionName);
    }

    private long verify(File file) throws Exception {
        PackageManager pm = activity.getPackageManager();
        String app = activity.getPackageName();
        PackageInfo apk = pm.getPackageArchiveInfo(file.getPath(), PackageManager.GET_SIGNING_CERTIFICATES);
        if (apk == null || apk.signingInfo == null) throw new IOException();
        Signature[] signers = apk.signingInfo.getApkContentsSigners();
        if (signers == null || signers.length != 1 || !matches(offer.getString("version"), app,
                pm.getPackageInfo(app, 0).getLongVersionCode(), apk.packageName, apk.versionName,
                apk.getLongVersionCode(), hex(MessageDigest.getInstance("SHA-256").digest(signers[0].toByteArray()))))
            throw new IOException();
        return apk.getLongVersionCode();
    }

    private void abandon(int id) {
        try { installer.abandonSession(id); } catch (RuntimeException ignored) {}
    }

    private int stage(File file) throws Exception {
        SessionParams params = new SessionParams(SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(activity.getPackageName());
        params.setSize(file.length());
        if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(SessionParams.USER_ACTION_NOT_REQUIRED);
        if (Build.VERSION.SDK_INT >= 33) params.setPackageSource(PackageInstaller.PACKAGE_SOURCE_DOWNLOADED_FILE);
        int id = installer.createSession(params);
        try (PackageInstaller.Session target = installer.openSession(id);
             InputStream in = new FileInputStream(file);
             OutputStream out = target.openWrite("base.apk", 0, file.length())) {
            byte[] buffer = new byte[32768];
            for (int n; (n = in.read(buffer)) != -1;) out.write(buffer, 0, n);
            target.fsync(out);
            if (destroyed) throw new IOException();
            return id;
        } catch (Exception failed) {
            abandon(id);
            throw failed;
        }
    }

    private void prepare() {
        CompletableFuture.supplyAsync(() -> {
            try {
                File file = File.createTempFile("update-", ".apk", activity.getCacheDir());
                try {
                    downloadFile(file);
                    expectedCode = verify(file);
                    return stage(file);
                } finally { file.delete(); }
            } catch (Exception failure) { throw new CompletionException(failure); }
        }).whenComplete((id, failure) -> activity.runOnUiThread(() -> {
            if (destroyed) {
                if (id != null) abandon(id);
                return;
            }
            if (failure != null) finish(false);
            else {
                session = id;
                staged = true;
                onResume();
            }
        }));
    }

    // Never open a system confirmation while another app is in the foreground.
    void onResume() {
        if (installing != this || !host.foreground()) return;
        try {
            if (approval != null) {
                Intent intent = approval;
                approval = null;
                activity.startActivity(intent);
            } else if (staged) {
                if (!channel().equals("apk") || !activity.getPackageManager().canRequestPackageInstalls())
                    throw new IllegalStateException();
                // PackageInstaller supplies status extras, so its callback must be
                // mutable. Restrict it to our private component and this session.
                Intent result = new Intent(activity, Result.class).setAction(RESULT)
                        .putExtra(PackageInstaller.EXTRA_SESSION_ID, session);
                int flags = PendingIntent.FLAG_CANCEL_CURRENT;
                if (Build.VERSION.SDK_INT >= 31) flags |= PendingIntent.FLAG_MUTABLE;
                PendingIntent callback = PendingIntent.getBroadcast(activity, session, result, flags);
                try (PackageInstaller.Session target = installer.openSession(session)) {
                    // The installer may kill this process immediately. Persist only
                    // the user-requested session that is about to be committed.
                    if (!activity.getSharedPreferences(STATE, Context.MODE_PRIVATE).edit()
                            .putInt("session", session).putLong("version", expectedCode)
                            .putLong("time", System.currentTimeMillis()).commit()) throw new IOException();
                    target.commit(callback.getIntentSender());
                    staged = false;
                }
            }
        } catch (Exception failure) { finish(false); }
    }

    private void finish(boolean cancelled) {
        if (session >= 0) {
            abandon(session);
            activity.getSharedPreferences(STATE, Context.MODE_PRIVATE).edit().clear().apply();
        }
        session = -1;
        installing = null;
        waitingForSources = staged = false;
        approval = null;
        if (cancelled) {
            try {
                host.reply(request, new JSONObject().put("cancelled", true));
                return;
            } catch (JSONException ignored) {}
        }
        host.error(request);
    }

    void onDestroy() {
        destroyed = true;
        if (installing == this) {
            if (staged || approval != null) {
                abandon(session);
                activity.getSharedPreferences(STATE, Context.MODE_PRIVATE).edit().clear().apply();
            }
            installing = null;
        }
    }

    static boolean shouldRestart(long installedCode, long expectedCode, long elapsed) {
        return installedCode == expectedCode && elapsed >= 0 && elapsed <= 10 * 60_000L;
    }

    /** Package replacement ends the old process. The new version receives
     * either the successful session callback or MY_PACKAGE_REPLACED first. */
    public static final class Result extends BroadcastReceiver {
        @Override public void onReceive(Context context, Intent intent) {
            SharedPreferences state = context.getSharedPreferences(STATE, Context.MODE_PRIVATE);
            int id = state.getInt("session", -1);
            if (id < 0) return;
            boolean replaced = Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction());
            if (!replaced && (!RESULT.equals(intent.getAction())
                    || id != intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1))) return;
            int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (replaced || status == PackageInstaller.STATUS_SUCCESS) {
                restart(context, state);
                return;
            }
            ApkUpdates owner = installing;
            if (owner == null || id != owner.session) {
                // The requesting activity was closed while Android was checking
                // the session. Do not launch a confirmation in another task.
                state.edit().clear().apply();
                if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                    try { context.getPackageManager().getPackageInstaller().abandonSession(id); }
                    catch (RuntimeException ignored) {}
                }
                return;
            }
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                owner.approval = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                if (owner.approval != null) {
                    owner.onResume();
                    return;
                }
            }
            owner.finish(status == PackageInstaller.STATUS_FAILURE_ABORTED);
        }

        private void restart(Context context, SharedPreferences state) {
            try {
                long age = System.currentTimeMillis() - state.getLong("time", 0);
                PackageManager pm = context.getPackageManager();
                String app = context.getPackageName();
                if (!shouldRestart(pm.getPackageInfo(app, 0).getLongVersionCode(),
                        state.getLong("version", -1), age)) return;
                state.edit().clear().apply();
                Intent launch = pm.getLaunchIntentForPackage(app);
                if (launch != null) context.startActivity(launch.addFlags(
                        Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP));
            } catch (PackageManager.NameNotFoundException | RuntimeException blocked) {
                // The OS may require the user to reopen the updated app.
            }
        }
    }
}
