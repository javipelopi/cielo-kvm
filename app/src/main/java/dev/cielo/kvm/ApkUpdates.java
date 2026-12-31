package dev.cielo.kvm;

import android.content.Context;
import android.content.pm.InstallSourceInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.os.Build;

import java.io.IOException;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okio.ByteString;
import org.json.*;

/** The Play bundle substitutes a store-only implementation of this class. */
final class ApkUpdates {
    static final String SIGNER = "c9515affafbca923493126e601ed78d2f4132034f7d938492ddae5a1eec85809";
    private static final String LATEST = "https://api.github.com/repos/javipelopi/cielo-kvm/releases/latest";
    private static final String DOWNLOAD = "https://github.com/javipelopi/cielo-kvm/releases/download/";
    private static final String NUMBER = "(0|[1-9][0-9]{0,8})";
    private static final Pattern VERSION = Pattern.compile(NUMBER + "[.]" + NUMBER + "[.]" + NUMBER + "(-final)?");

    static String channel(Context context) {
        PackageManager pm = context.getPackageManager();
        String app = context.getPackageName();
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
            return channel(installer, owner, store, pm.hasSigningCertificate(app,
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
    static JSONObject check(String installed) throws IOException, JSONException {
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
            if (result.has("url") || !"uploaded".equals(asset.opt("state"))
                    || !url.equals(asset.opt("browser_download_url"))
                    || size <= 0 || size > 256 * 1024 * 1024)
                throw new IOException();
            result.put("size", size).put("url", url);
        }
        if (!result.has("url")) throw new IOException();
        return result;
    }
}
