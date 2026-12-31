package dev.cielo.kvm;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.json.*;

/** Synthetic release metadata only. Never contacts GitHub or starts an installer. */
public final class ApkUpdatesTest {
    private static JSONObject release(String version) throws Exception {
        String name = "Cielo-KVM-" + version + "-Android.apk";
        String url = "https://github.com/javipelopi/cielo-kvm/releases/download/v" + version + "/" + name;
        JSONObject file = new JSONObject().put("state", "uploaded").put("name", name)
                .put("size", 1234567).put("browser_download_url", url);
        return new JSONObject().put("tag_name", "v" + version).put("draft", false)
                .put("prerelease", false).put("assets", new JSONArray().put(file));
    }

    private static void reject(Object invalid) throws Exception {
        try {
            ApkUpdates.release("0.9.0", invalid.toString());
            throw new AssertionError("Accepted invalid release: " + invalid);
        } catch (IOException | JSONException expected) {}
    }

    public static void main(String[] args) throws Exception {
        assert Files.readString(Path.of(args[0])).trim().equals(ApkUpdates.SIGNER);
        assert ApkUpdates.channel("com.android.vending", null, true, false).equals("play");
        assert ApkUpdates.channel(null, "com.android.vending", false, true).equals("play");
        assert ApkUpdates.channel(null, null, false, false).equals("managed");
        assert ApkUpdates.channel(null, "work.store", false, true).equals("managed");
        assert ApkUpdates.channel("other.store", null, true, true).equals("managed");
        assert ApkUpdates.channel("com.android.packageinstaller", null, false, true).equals("apk");
        assert ApkUpdates.channel(null, null, false, true).equals("apk");
        for (String v : new String[]{"0.10.0", "0.9.0-final", "0.9.1", "1.0.0"}) {
            JSONObject next = ApkUpdates.release("0.9.0", release(v).toString());
            assert next.getBoolean("available") && next.getString("version").equals(v);
            assert next.getInt("size") == 1234567;
            assert next.getString("url").endsWith("/v" + v + "/Cielo-KVM-" + v + "-Android.apk");
        }
        for (String v : new String[]{"0.8.99", "0.9.0", "0.9.0-final"}) {
            JSONObject older = ApkUpdates.release("0.9.0-final", release(v).toString());
            assert !older.getBoolean("available") && !older.has("url");
        }
        for (String v : new String[]{"01.0.0", "1.0.0-rc1", "1.0", "1.0.0/other", "9999999999.0.0"})
            reject(release(v));
        String v = "0.10.0";
        reject(release(v).put("draft", true));
        reject(release(v).put("prerelease", true));
        reject(release(v).put("draft", "false"));
        reject(release(v).put("assets", new JSONArray()));
        reject(release("0.9.0").put("assets", "missing"));
        JSONObject duplicate = release(v);
        JSONArray assets = duplicate.getJSONArray("assets");
        assets.put(assets.getJSONObject(0));
        reject(duplicate);
        reject(release(v).toString() + " extra");
        for (String key : new String[]{"browser_download_url", "state", "name", "size"}) {
            JSONObject invalid = release(v);
            invalid.getJSONArray("assets").getJSONObject(0).put(key, "https://example.invalid/file.apk");
            reject(invalid);
        }
        System.out.println("OK • Android update channels, versions and APK handoff");
    }
}
