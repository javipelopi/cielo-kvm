package dev.cielo.kvm;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;
import org.json.*;

/** Synthetic metadata and bytes. Never contacts GitHub or starts an installer. */
public final class ApkUpdatesTest {
    private static JSONObject release(String version) throws Exception {
        String name = "Cielo-KVM-" + version + "-Android.apk";
        String url = "https://github.com/javipelopi/cielo-kvm/releases/download/v" + version + "/" + name;
        JSONObject file = new JSONObject().put("state", "uploaded").put("name", name)
                .put("size", 1234567).put("browser_download_url", url)
                .put("digest", "sha256:" + "1".repeat(64));
        return new JSONObject().put("tag_name", "v" + version).put("draft", false)
                .put("prerelease", false).put("assets", new JSONArray().put(file));
    }

    private static void reject(Object invalid) throws Exception {
        try {
            ApkUpdates.release("0.9.0", invalid.toString());
            throw new AssertionError("Accepted invalid release: " + invalid);
        } catch (IOException | JSONException expected) {}
    }

    private static void verifyDownload() throws Exception {
        byte[] data = new byte[50000];
        String hash = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data));
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        long[] progress = {0};
        ApkUpdates.copyVerified(new ByteArrayInputStream(data), out, data.length, hash, (n, total) -> {
            assert n > progress[0] && n <= total && total == data.length;
            progress[0] = n;
        });
        assert out.size() == data.length && progress[0] == data.length;
        for (int size : new int[]{data.length-1, data.length+1, data.length}) {
            try {
                if (size == data.length) data[42]++;
                ApkUpdates.copyVerified(new ByteArrayInputStream(data), out, size, hash, (n, total) -> {});
                throw new AssertionError("Accepted incomplete, oversized or corrupted APK");
            } catch (IOException expected) {}
        }
        String redirect = "https://release-assets.githubusercontent.com/example?download=1";
        assert ApkUpdates.redirect(redirect).equals(redirect);
        for (String url : new String[]{"http://objects.githubusercontent.com/file",
                "https://release-assets.githubusercontent.com.example/file", "https://example.invalid/file",
                "https://user@objects.githubusercontent.com/file", "https://objects.githubusercontent.com:22/file"}) {
            try {
                ApkUpdates.redirect(url);
                throw new AssertionError("Accepted untrusted redirect");
            } catch (IOException expected) {}
        }
        String signer = ApkUpdates.SIGNER;
        assert ApkUpdates.matches("0.9.1", "cielo", 15, "cielo", "0.9.1", 16, signer);
        assert ApkUpdates.matches("0.9.1-final", "cielo", 16, "cielo", "0.9.1", 17, signer);
        assert !ApkUpdates.matches("0.9.1", "cielo", 15, "cielo", "0.9.1", 15, signer);
        assert !ApkUpdates.matches("0.9.1", "cielo", 15, "other", "0.9.1", 16, signer);
        assert !ApkUpdates.matches("0.9.1", "cielo", 15, "cielo", "0.9.2", 16, signer);
        assert !ApkUpdates.matches("0.9.1", "cielo", 15, "cielo", "0.9.1", 16, "different");
        assert ApkUpdates.shouldRestart(16, 16, 5000);
        assert !ApkUpdates.shouldRestart(15, 16, 5000);
        assert !ApkUpdates.shouldRestart(16, 16, -1);
        assert !ApkUpdates.shouldRestart(16, 16, 11 * 60_000);
    }

    public static void main(String[] args) throws Exception {
        verifyDownload();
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
            assert next.getString("digest").equals("1".repeat(64));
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
        for (String key : new String[]{"browser_download_url", "state", "name", "size", "digest"}) {
            JSONObject invalid = release(v);
            invalid.getJSONArray("assets").getJSONObject(0).put(key, "https://example.invalid/file.apk");
            reject(invalid);
        }
        for (Number size : new Number[]{0, -1, 10.5, 256 * 1024 * 1024 + 1, Long.MAX_VALUE}) {
            JSONObject invalid = release(v);
            invalid.getJSONArray("assets").getJSONObject(0).put("size", size);
            reject(invalid);
        }
        JSONObject missingDigest = release(v);
        missingDigest.getJSONArray("assets").getJSONObject(0).remove("digest");
        reject(missingDigest);
        System.out.println("OK • Android update channels, APK integrity, package identity and versions");
    }
}
