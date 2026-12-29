package dev.cielo.kvm;

import android.app.Activity;
import android.content.*;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.drawable.Icon;

import dev.cielo.kvm.client.R;
import org.json.JSONObject;

import java.util.*;

/**
 * Every document owns its WebView, HID surface, executor, credentials prompt and Link.
 * Only the launcher icon and a locally assigned opaque identifier leave the app.
 */
public final class SessionActivity extends MainActivity {
    private static final String SHORTCUT = "dev.cielo.kvm.client.OPEN_SAVED";
    private static final String ID = "shortcut";
    private static final String STORE = "pinned";

    static Intent document(Activity source) {
        return new Intent(source, SessionActivity.class)
                .setAction(Intent.ACTION_VIEW)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_DOCUMENT | Intent.FLAG_ACTIVITY_MULTIPLE_TASK);
    }

    static boolean pinSupported(Context context) {
        try {
            ShortcutManager manager = context.getSystemService(ShortcutManager.class);
            return manager != null && manager.isRequestPinShortcutSupported();
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    static boolean pin(Activity source, JSONObject args) throws Exception {
        if (!source.hasWindowFocus() || !pinSupported(source)) return false;
        String network = args.getString("network");
        if (!"lan".equals(network) && !"tail".equals(network)) return false;
        String host = args.getString("host").trim();
        Link.parseAddress(host, "auto");
        String label = args.getString("label").trim();
        if (label.isEmpty() || label.length() > 32 || label.matches("(?s).*\\p{Cntrl}.*"))
            return false;

        SharedPreferences prefs = source.getSharedPreferences(STORE, MODE_PRIVATE);
        String item = new JSONObject().put("host",host).put("network", network).toString();
        String id = null;
        for (Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
            if (item.equals(entry.getValue())) {
                id = entry.getKey();
                break;
            }
        }
        boolean newItem = id == null;
        if (newItem) id = UUID.randomUUID().toString();
        ShortcutManager manager = source.getSystemService(ShortcutManager.class);
        ShortcutInfo shortcut = new ShortcutInfo.Builder(source, id)
                .setActivity(new ComponentName(source, MainActivity.class))
                .setIcon(Icon.createWithResource(source, R.mipmap.ic_launcher))
                .setShortLabel(label)
                .setIntent(document(source).setAction(SHORTCUT).putExtra(ID, id))
                .build();
        if (newItem && !prefs.edit().putString(id, item).commit()) return false;
        boolean accepted = false;
        try {
            // A repeated pin request can refer to an existing pinned icon.
            if (!newItem) manager.updateShortcuts(Collections.singletonList(shortcut));
            accepted = manager.requestPinShortcut(shortcut, null);
            return accepted;
        } finally {
            if (!accepted && newItem) prefs.edit().remove(id).apply();
        }
    }

    static String target(Activity source) {
        // The exported main activity ignores all shortcut arguments.
        if (!(source instanceof SessionActivity)) return null;
        Intent intent = source.getIntent();
        if (!SHORTCUT.equals(intent.getAction())
                || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0)
            return null;
        String id = intent.getStringExtra(ID);
        if (id == null) return null;
        intent.removeExtra(ID);
        return source.getSharedPreferences(STORE, MODE_PRIVATE).getString(id, "");
    }

    static void forget(Context source, String host) throws Exception {
        SharedPreferences prefs = source.getSharedPreferences(STORE, MODE_PRIVATE);
        SharedPreferences.Editor edit = prefs.edit();
        List<String> ids = new ArrayList<>();
        String origin = Link.parseAddress(host, "auto").toString();
        for (Map.Entry<String, ?> item : prefs.getAll().entrySet()) {
            String candidate = new JSONObject((String)item.getValue()).getString("host");
            if (!origin.equals(Link.parseAddress(candidate, "auto").toString())) continue;
            edit.remove(item.getKey());
            ids.add(item.getKey());
        }
        if (ids.isEmpty()) return;
        if (!edit.commit()) throw new Link.Failure("No se pudo olvidar el KVM.");
        try {
            source.getSystemService(ShortcutManager.class).disableShortcuts(ids);
        } catch (RuntimeException ignored) {
            // The local target has already been removed, even on unsupported launchers.
        }
    }
}
