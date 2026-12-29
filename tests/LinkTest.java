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
    static String appliance;

    // JDK execution uses the SDK's SharedPreferences interface, with a
    // memory-only implementation rather than an Android Context.
    static SharedPreferences fakePrefs() {
        return (SharedPreferences)Proxy.newProxyInstance(LinkTest.class.getClassLoader(),
            new Class<?>[]{SharedPreferences.class}, (proxy, method, a) -> {
                if (method.getName().equals("getString")) return prefs.getOrDefault(a[0], (String)a[1]);
                if (method.getName().equals("getAll")) return new HashMap<>(prefs);
                if (method.getName().equals("edit")) return Proxy.newProxyInstance(LinkTest.class.getClassLoader(),
                    new Class<?>[]{SharedPreferences.Editor.class}, (editor, m, values) -> {
                        if (m.getName().equals("putString")) {
                            prefs.put((String)values[0], (String)values[1]); return editor;
                        }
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
    static void glTool(Link link, JSONObject args) throws Exception {
        JSONObject result = GlTools.command(link, args);
        check(args.getString("action").equals(result.getString("fixture")));
    }
    static void glTools(Link link) throws Exception {
        for (String name : new String[]{"info", "stream", "params", "capability", "atx",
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
            check(pin.equals(first.probe().getString("verify")));
            refused(() -> first.login("", "never", false));
            refused(() -> first.open(42, socket));
        } finally { first.close(); }
        Link secure = localServer(jet, pin, "jet");
        try {
            check(secure.probe().getBoolean("ok"));
            check(pin.equals(prefs.get(secure.pinKey())));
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
                refused(unready::probe);
                refused(() -> unready.login("", "never", false));
            } finally { unready.close(); }
        }
        for (String host : new String[]{"mismatch", "public", "plain"}) {
            Link http = localServer("http://" + host + ".invalid:" + httpPort, "", "jet");
            try {
                check(http.probe().getBoolean("ok"));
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
            check(link.login("admin", "test", false).getBoolean("pending"));
            check(link.login("", "", true).getBoolean("pending"));
            check(link.login("", "", true).getBoolean("ok"));
            System.out.println("TLS probe, pin check and two-step login passed");
            check(link.command("state", null).getBoolean("online"));
            glTools(link);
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
    }
}
