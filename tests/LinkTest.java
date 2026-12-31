package dev.cielo.kvm;

// Local HTTP/HTTPS simulation only. This file is not compiled into the APK.
import android.content.SharedPreferences;
import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.JSONObject;
import okhttp3.OkHttpClient;

public class LinkTest {
    static Map<String,String> prefs = new HashMap<>();
    static BlockingQueue<String> queue = new LinkedBlockingQueue<>();
    static List<String> progress = new ArrayList<>();
    static String appliance;

    // JDK execution uses the SDK's SharedPreferences interface, with a
    // memory-only implementation rather than an Android Context.
    static SharedPreferences fakePrefs() {
        return (SharedPreferences)Proxy.newProxyInstance(LinkTest.class.getClassLoader(),
            new Class<?>[]{SharedPreferences.class}, (proxy, method, a) -> {
                if (method.getName().equals("getString")) return prefs.getOrDefault(a[0], (String)a[1]);
                if (method.getName().equals("getAll")) return new HashMap<>(prefs);
                if (method.getName().equals("contains")) return prefs.containsKey(a[0]);
                if (method.getName().equals("edit")) return Proxy.newProxyInstance(LinkTest.class.getClassLoader(),
                    new Class<?>[]{SharedPreferences.Editor.class}, (editor, m, values) -> {
                        if (m.getName().equals("putString")) {
                            prefs.put((String)values[0], (String)values[1]); return editor;
                        }
                        if (m.getName().equals("remove")) { prefs.remove(values[0]); return editor; }
                        if (m.getName().equals("commit")) return true;
                        throw new UnsupportedOperationException();
                    });
                throw new UnsupportedOperationException();
            });
    }
    static Link localServer(String pin) throws Exception {
        return localServer(appliance, pin, "gl");
    }
    static Link localServer(String addr, String pin, String provider) throws Exception {
        Link link = new Link(addr, fakePrefs(), (type, fields) -> {
            if (type.equals("socket")) queue.add(fields[1] + ":" + fields[2]);
            if (type.equals("progress")) progress.add(fields[0] + "/" + fields[1]);
        }, pin, provider);
        // Inject just the fixture DNS mapping. Production refuses loopback.
        Field field = Link.class.getDeclaredField("client");
        field.setAccessible(true);
        OkHttpClient original = (OkHttpClient)field.get(link);
        OkHttpClient fixture = original.newBuilder()
            .dns(name -> Collections.singletonList(InetAddress.getByName("127.0.0.1"))).build();
        field.set(link, fixture);
        return link;
    }
    static void check(boolean b) { if (!b) throw new AssertionError(); }
    interface Operation { void run() throws Exception; }
    static void refused(Operation op) throws Exception {
        try { op.run(); } catch (Exception expected) { return; }
        throw new AssertionError("Expected rejection");
    }
    static JSONObject action(String name) throws Exception {
        return new JSONObject().put("action", name);
    }

    // JVM fixture for the Android-facing key and prompt interface. The vault
    // still performs production AES/GCM, enrollment scope and login sequencing.
    static final class FakeDevice implements PasswordVault.Device {
        Map<String,javax.crypto.SecretKey> keys = new HashMap<>();
        boolean allow = true;
        int prompts;
        public boolean available() { return true; }
        public boolean busy() { return false; }
        public void cancel() {}
        public void delete(String alias) { keys.remove(alias); }
        public javax.crypto.SecretKey key(String alias, boolean create) throws Exception {
            if (create && !keys.containsKey(alias))
                keys.put(alias, javax.crypto.KeyGenerator.getInstance("AES").generateKey());
            return keys.get(alias);
        }
        public void authorize(javax.crypto.Cipher cipher, boolean save, String origin) throws Exception {
            check(origin.startsWith("https://"));
            prompts++;
            if (!allow) throw new Link.Failure("cancelled");
        }
    }
    static FakeDevice biometrics = new FakeDevice();
    static PasswordVault vault = new PasswordVault(fakePrefs(), biometrics);
    static JSONObject savePassword(String value) throws Exception {
        return new JSONObject().put("pass", value).put("savePassword", true);
    }
    static JSONObject unlock() throws Exception { return new JSONObject().put("usePassword", true); }
    static void protectedLogin(Link link) throws Exception {
        check(!vault.credential(link, action("status")).getBoolean("saved"));
        check(vault.login(link, savePassword("test"), false).getBoolean("pending"));
        check(vault.login(link, new JSONObject(), true).getBoolean("pending"));
        check(biometrics.prompts == 0 && biometrics.keys.isEmpty());
        JSONObject result = vault.login(link, new JSONObject(), true);
        check(result.getBoolean("ok") && result.getBoolean("saved") && result.length() == 2);
        check(biometrics.prompts == 1 && biometrics.keys.size() == 1);
        check(vault.credential(link, action("status")).getBoolean("saved"));
        check(!vault.credential(link, action("status").put("user", "other")).getBoolean("saved"));
        check(!prefs.containsValue("test"));
        check(!vault.credential(link, action("clear")).getBoolean("saved") && biometrics.keys.isEmpty());
        biometrics.allow = false;
        result = vault.login(link, savePassword("direct"), false);
        check(result.getBoolean("ok") && !result.getBoolean("saved") && biometrics.keys.isEmpty());
        biometrics.allow = true;
        check(vault.login(link, savePassword("direct"), false).getBoolean("saved"));
        check(!prefs.containsValue("direct"));
        biometrics.allow = false;
        refused(() -> vault.login(link, unlock(), false));
        biometrics.allow = true;
        result = vault.login(link, unlock(), false);
        check(result.getBoolean("ok") && result.length() == 1);
        check(biometrics.prompts == 5);
        check(!vault.credential(link, action("clear")).getBoolean("saved"));
        System.out.println("Password vault, biometric gating, cancellation and pending approval passed");
    }

    static JSONObject image(String name) throws Exception {
        return new JSONObject().put("name", name);
    }
    static JSONObject remoteImage(String name) throws Exception {
        return image(name).put("url", "https://images.invalid/disk.img?a=1&b=two%20words");
    }
    static void extendedGl(Link link) throws Exception {
        String first = "00ffffffffffff00" + "00".repeat(118);
        String one = first + "0006";
        String two = first + "0105" + "02" + "00".repeat(126) + "fe";
        check(GlTools.command(link, action("edid")).getString("edid").equals(one));
        check(GlTools.command(link, action("edidList")).getJSONArray("entries").length() == 1);
        check(GlTools.command(link, action("edidList")).getJSONArray("entries").length() == 0);
        for (String hex : new String[]{" " + one.toUpperCase(Locale.ROOT) + " ", two})
            check(GlTools.command(link, action("setEdid").put("edid", hex)).getBoolean("success"));
        for (String hex : new String[]{"00", "00".repeat(128), first + "0105",
                first + "0000", two.substring(0, 510) + "ff", one + "zz"})
            refused(() -> GlTools.command(link, action("setEdid").put("edid", hex)));
        GlTools.command(link, action("resetUSB"));
        for (String name : new String[]{"bad/name.iso", "SAFE FILE.ISO", ".hidden", "lost+found"})
            refused(() -> link.command("remote", remoteImage(name)));
        for (String url : new String[]{"file:///tmp/test", "https://images.invalid/a#fragment",
                "https://user@images.invalid/a", "http://localhost/x", "http://127.0.0.1/x",
                "http://[::1]/x", "http://224.0.0.1/x", "https://169.254.0.1/x", "http://a/x y"})
            refused(() -> link.command("remote", image("bad.img").put("url", url)));
        refused(() -> link.command("remote", remoteImage("bad.img").put("insecure", true)));
        JSONObject finished = link.command("remote", remoteImage("my + image.img"));
        check(finished.getString("name").equals("my + image.img") && finished.getLong("size") == 100);
        check(progress.equals(Arrays.asList("0/100", "42/100", "100/100")));
        for (String name : new String[]{"short", "error", "swap", "empty", "name", "space",
                "oversize", "rollback", "text", "invalid", "malformed"})
            refused(() -> link.command("remote", remoteImage(name + ".img")));
        refused(() -> link.command("remove", image("../unknown")));
        refused(() -> link.command("remove", image("missing")));
        link.command("remove", image("old.raw"));
        refused(() -> link.command("disc", image("disk.img")));
        refused(() -> link.command("disc", image("partial.raw").put("disk", true)));
        link.command("disc", image("disk.img").put("disk", true));
        refused(() -> link.command("remove", image("disk.img")));
        refused(() -> link.command("remote", remoteImage("busy.img")));
        refused(() -> link.command("enable", new JSONObject().put("key", "start_flash").put("value", false)));
        refused(() -> GlTools.command(link, action("resetUSB")));
        link.command("ejectDisc", null);
        link.command("enable", new JSONObject().put("key", "start_flash").put("value", false));
        refused(() -> link.command("enable", new JSONObject().put("key", "enable_mic").put("value", "true")));
        System.out.println("GL EDID checks, disk images, removal, USB switches and streamed remote transfers passed");
    }
    static void glTool(Link link, JSONObject args) throws Exception {
        JSONObject result = GlTools.command(link, args);
        check(args.getString("action").equals(result.getString("fixture")));
    }
    static void glTools(Link link) throws Exception {
        for (String name : new String[]{"identity", "info", "stream", "params", "capability", "atx",
                "finger", "wol", "keymaps", "fingerClick", "resetVideo", "resetHid"})
            glTool(link, action(name));
        check("Lectura OCR".equals(GlTools.command(link, action("ocr")).getString("text")));
        glTool(link, action("wake").put("mac", "02:11:22:33:44:55"));
        for (String button : new String[]{"power", "power_long", "reset"})
            glTool(link, action("power").put("button", button));
        glTool(link, action("video").put("fps", 15).put("kbps", 500));
        glTool(link, action("video").put("fps", 60).put("kbps", 20000));
        glTool(link, action("privacy").put("value", true));
        glTool(link, action("privacy").put("value", false));
        glTool(link, action("print").put("text", "Texto á & +"));
        glTool(link, action("print").put("text", "Texto á & +").put("keymap", "es-ES"));
        for (JSONObject args : new JSONObject[]{
                action("unknown"),
                action("power").put("button", "invalid"),
                action("wake").put("mac", "unavailable"),
                action("video").put("fps", 25).put("kbps", 3000),
                action("video").put("fps", 30).put("kbps", 499),
                action("video").put("fps", 30).put("kbps", 20001),
                action("privacy").put("value", "true"),
                action("print").put("text", ""),
                action("print").put("text", "a".repeat(4097)),
                action("print").put("text", "a").put("keymap", "bad/path")
        }) {
            try { GlTools.command(link, args); }
            catch (IllegalArgumentException | Link.Failure expected) { continue; }
            throw new AssertionError("Invalid GL operation accepted");
        }
        System.out.println("GL tools, method routing, OCR, text and parameter validation passed");
    }
    static void jetTests(String httpsPort, String pin, String httpPort) throws Exception {
        check(Link.parseAddress("jet.invalid", "jet").isHttps());
        check(!Link.parseAddress("http://100.80.1.2:8000", "jet").isHttps());
        refused(() -> Link.parseAddress("http://127.0.0.1/", "jet"));
        refused(() -> Link.parseAddress("http://1.1.1.1/", "jet"));
        refused(() -> Link.parseAddress("http://jet.invalid/path", "jet"));
        refused(() -> Link.parseAddress("http://jet.invalid", "gl"));
        refused(() -> Link.parseAddress("jet.invalid", "unknown"));
        refused(() -> localServer("http://test.invalid:" + httpPort, "", "jet"));
        refused(() -> localServer("http://jet.invalid:" + httpPort, pin, "jet"));
        String jet = "jet.invalid:" + httpsPort;
        String socket = "/webrtc/signaling/client";
        Link first = localServer(jet, "", "jet");
        try {
            check(first.isJet());
            check(!first.reachable());
            check(pin.equals(first.probe().getString("verify")));
            refused(() -> first.login("", "never", false));
            refused(() -> first.open(42, socket));
        } finally { first.close(); }
        Link secure = localServer(jet, pin, "jet");
        try {
            check(secure.probe().getBoolean("ok"));
            check(pin.equals(prefs.get(secure.pinKey())));
            Link route = localServer(jet, "", "jet");
            try {
                check(route.reachable());
                refused(() -> route.login("", "unused", false));
            } finally { route.close(); }
            refused(() -> secure.login("", "unused", true));
            refused(() -> secure.login("", "", false));
            refused(() -> secure.login("", "invalid", false));
            refused(() -> secure.login("", "no-cookie", false));
            refused(() -> secure.login("", "bad-cookie", false));
            refused(() -> secure.open(42, socket));
            check(secure.login("ignored", "test", false).getBoolean("ok"));
            refused(() -> secure.open(42, "/api/ws?stream=1"));
            refused(() -> secure.open(42, "/pion/ws"));
            refused(() -> secure.open(42, socket + "?not-allowed"));
            refused(() -> secure.command("state", null));
            refused(() -> secure.command("remote", remoteImage("foreign.img")));
            refused(() -> GlTools.command(secure, action("edid")));
            refused(() -> GlTools.command(secure, action("info")));
            refused(() -> secure.get("msd"));
            refused(() -> secure.upload(null, null));
            refused(() -> secure.download(null, null, "test.iso"));
            queue.clear();
            secure.open(42, socket);
            check("open:".equals(queue.poll(3,TimeUnit.SECONDS)));
            secure.send(42, "hello", false);
            check("text:hello".equals(queue.poll(3,TimeUnit.SECONDS)));
            secure.drop(42);
        } finally { secure.close(); }
        refused(() -> localServer("http://JET.invalid.:" + httpPort, "", "jet"));
        Link legacy = localServer("legacy.invalid:" + httpsPort, pin, "jet");
        try {
            check(legacy.probe().getBoolean("ok"));
            check(legacy.login("", "test", false).getBoolean("ok"));
        } finally { legacy.close(); }
        System.out.println("JetKVM pinning, cookie login, device check and signaling passed");

        for (String host : new String[]{"new", "malformed"}) {
            Link unready = localServer("http://" + host + ".invalid:" + httpPort, "", "jet");
            try {
                refused(() -> unready.probe(true));
                refused(() -> unready.login("", "never", false));
            } finally { unready.close(); }
        }
        for (String host : new String[]{"mismatch", "public", "plain"}) {
            Link http = localServer("http://" + host + ".invalid:" + httpPort, "", "jet");
            try {
                refused(http::probe);
                JSONObject reply = http.probe(true);
                check(reply.getBoolean("ok") && !reply.has("provider"));
                refused(() -> vault.credential(http, action("status")));
                refused(() -> vault.login(http, savePassword("never"), false));
                if (host.equals("mismatch")) {
                    refused(() -> http.login("", "never", false));
                    continue;
                }
                check(http.login("", host.equals("public") ? "never" : "test", false)
                        .getBoolean("ok"));
                queue.clear();
                http.open(42, socket);
                check("open:".equals(queue.poll(3,TimeUnit.SECONDS)));
                http.drop(42);
            } finally { http.close(); }
        }
        check(prefs.size() == 3);
        System.out.println("JetKVM explicit HTTP, setup state, passwordless access and downgrade checks passed");
    }
    static void autoTests(String port, String pin, String plainPort) throws Exception {
        check(Link.parseAddress("auto.invalid", "auto").isHttps());
        refused(() -> Link.parseAddress("http://127.0.0.1", "auto"));
        refused(() -> Link.parseAddress("https://8.8.8.8", "auto"));
        refused(() -> Link.parseAddress("10.0.0.1/status", "auto"));
        for (String host : new String[]{"autojet", "autosku", "autogl401", "autogl403",
                "autogl200", "autoglhtml"}) {
            String addr = host + ".invalid:" + port;
            boolean jet = host.equals("autojet") || host.equals("autosku");
            String provider = jet ? "jet" : "gl";
            Link first = localServer(addr, "", "auto");
            try {
                refused(() -> first.login("admin", "never", false));
                JSONObject verify = first.probe();
                check(verify.getString("verify").equals(pin));
                check(verify.getString("provider").equals(provider));
                check(verify.getString("host").equals("https://" + addr));
                check(!verify.has("ok") && !prefs.containsKey(first.pinKey()));
                refused(() -> first.login("admin", "never", false));
            } finally { first.close(); }

            Link paired = localServer(addr, pin, "auto");
            try {
                JSONObject ready = paired.probe();
                check(ready.getBoolean("ok") && ready.getString("provider").equals(provider));
                check(paired.isJet() == jet && pin.equals(prefs.get(paired.pinKey())));
                if (host.equals("autojet") || host.equals("autogl401"))
                    check(paired.login("admin", "test", false).getBoolean("ok"));
            } finally { paired.close(); }
        }
        String paired = "autojet.invalid:" + port;
        Link stored = localServer(paired, "", "auto");
        try { check(stored.probe().getString("provider").equals("jet")); }
        finally { stored.close(); }
        refused(() -> localServer(paired, "f".repeat(64), "auto"));
        refused(() -> localServer("http://autojet.invalid:" + plainPort, "", "auto"));
        Link changed = localServer("autobadpin.invalid:" + port, "f".repeat(64), "auto");
        try {
            refused(changed::probe);
            refused(() -> changed.login("", "never", false));
            check(!prefs.containsKey(changed.pinKey()));
        } finally { changed.close(); }
        for (String host : new String[]{"autosetup", "autogeneric", "autowrong", "autotype",
                "autoxtra", "automissing", "autoerror", "autobadgl", "autotrailing"}) {
            Link failed = localServer(host + ".invalid:" + port, pin, "auto");
            try {
                try {
                    failed.probe();
                    throw new AssertionError("Misidentified " + host);
                } catch (Link.Failure expected) {
                    String message = host.equals("autosetup") ? "configuración inicial" : "manualmente";
                    check(Link.reason(expected).contains(message));
                }
                check(!prefs.containsKey(failed.pinKey()));
                refused(() -> failed.login("admin", "never", false));
            } finally { failed.close(); }
        }
        for (String host : new String[]{"autoplain", "autoplainbad"}) {
            Link http = localServer("http://" + host + ".invalid:" + plainPort, "", "auto");
            try {
                refused(http::probe);
                refused(() -> http.login("", "never", false));
                if (host.equals("autoplain")) {
                    JSONObject ready = http.probe(true);
                    check(ready.getBoolean("ok") && ready.getString("provider").equals("jet"));
                    check(http.isJet() && !ready.has("verify"));
                } else {
                    refused(() -> http.probe(true));
                    refused(() -> http.login("", "never", false));
                }
                check(!prefs.containsKey(http.pinKey()));
            } finally { http.close(); }
        }
        System.out.println("Automatic detection, anonymous probes, HTTPS pinning and Jet-only HTTP passed");
    }
    public static void main(String[] args) throws Exception {
        for (String addr : new String[]{"10.1.2.3", "172.16.1.1","172.31.255.255", "192.168.0.1",
            "100.64.0.0", "100.127.255.255", "fd7a:115c:a1e0::1"}) {
            check(Link.privateAddress(InetAddress.getByName(addr)));
            check("https".equals(Link.parseAddress(addr).scheme()));
        }
        for (String addr : new String[]{"127.0.0.1","0.0.0.0","8.8.8.8","100.128.0.0","100.63.0.1",
            "172.32.0.1","fe80::1","::1","::ffff:8.8.8.8","ff02::1","http://10.1.2.3",
            "10.1.2.3#fragment","10.1.2.3/login","foo@example.com",""})
            refused(() -> Link.parseAddress(addr));
        System.out.println("LAN and Tailscale allowlist passed");
        appliance = "test.invalid:" + args[0];
        Link first = localServer("");
        try {
            String hash = first.probe().getString("verify");
            check(hash.equals(args[1]));
            check(prefs.size() == 0);
            refused(() -> first.login("admin", "test", false));
            refused(() -> vault.credential(first, action("status")));
            refused(() -> vault.login(first, unlock(), false));
        } finally { first.close(); }
        Link bad = localServer("f".repeat(64));
        try { refused(bad::probe); } finally { bad.close(); }
        check(prefs.size() == 0);
        Link link = localServer(args[1]);
        try {
            check(!link.isJet());
            refused(() -> link.open(1, "/webrtc/signaling/client"));
            check(link.probe().getBoolean("ok"));
            check(prefs.get(link.pinKey()).equals(args[1]));
            refused(() -> link.command("state", null));
            protectedLogin(link);
            System.out.println("TLS probe, pin check and two-step login passed");
            check(link.command("state", null).getBoolean("online"));
            glTools(link);
            extendedGl(link);
            link.command("fec", null);
            refused(() -> link.command("enable", new JSONObject().put("key","start_other")));
            link.command("enable", new JSONObject().put("key","enable_mic"));
            link.command("mount", null);
            refused(() -> link.command("enable", new JSONObject().put("key","enable_camera")));
            refused(() -> link.command("mount", null));
            link.command("eject", null);
            refused(() -> link.command("disc", new JSONObject().put("name","../photo.iso")));
            link.command("disc", new JSONObject().put("name","safe file.iso"));
            link.command("ejectDisc", null);
            System.out.println("USB, ISO, busy-state checks and FEC passed");
            refused(() -> link.open(1, "/bad"));
            for (String path : new String[]{"/api/ws?stream=1","/pion/ws"}) {
                link.open(2,path);
                check("open:".equals(queue.poll(3,TimeUnit.SECONDS)));
                link.send(2,"hello",false);
                check("text:hello".equals(queue.poll(3,TimeUnit.SECONDS)));
                check("bin:/w==".equals(queue.poll(3,TimeUnit.SECONDS)));
                link.send(2,"AA==",true);
                check("bin:/w==".equals(queue.poll(3,TimeUnit.SECONDS)));
                link.drop(2);
            }
            System.out.println("Authenticated HID and WebRTC signaling sockets passed");
        } finally { link.close(); }
        refused(() -> link.command("state",null));
        Link stored = localServer("");
        try {
            check(stored.probe().getBoolean("ok"));
            check(stored.login("admin", "direct", false).getBoolean("ok"));
            check(stored.command("state",null).getBoolean("online"));
        } finally { stored.close(); }
        System.out.println("Pin reuse and direct login passed");
        jetTests(args[0], args[1], args[2]);
        autoTests(args[0], args[1], args[2]);
        Link old = localServer("");
        try {
            check(old.probe().getBoolean("ok"));
            check(vault.login(old, savePassword("direct"), false).getBoolean("saved"));
            vault.forget(Link.parseAddress(appliance, "auto"));
            check(!prefs.containsKey(old.pinKey()) && biometrics.keys.isEmpty());
            refused(() -> vault.login(old, unlock(), false));
        } finally { old.close(); }
    }
}
