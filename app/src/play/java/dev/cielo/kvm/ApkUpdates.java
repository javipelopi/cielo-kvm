package dev.cielo.kvm;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.UpdateAvailability;
import org.json.JSONException;
import org.json.JSONObject;

/** Compiled only into the Play bundle. Play owns the UI, install and restart. */
final class ApkUpdates {
    private static final int REQUEST = 204;
    private static final String PENDING = "targetVersion";
    private static final AppUpdateOptions OPTIONS = AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build();
    // All callbacks run on the main thread. Only one window can present Play at a time.
    private static Object owner;
    private final Object window = new Object();

    private final Activity activity;
    private final UpdateHost host;
    private final SharedPreferences state;
    private AppUpdateManager manager;
    private int offered, request;
    private boolean destroyed, querying;

    ApkUpdates(Activity activity, UpdateHost host) {
        this.activity = activity;
        this.host = host;
        state = activity.getSharedPreferences("play-updates", Activity.MODE_PRIVATE);
    }

    String channel() { return "play"; }

    private AppUpdateManager manager() {
        if (manager == null) manager = AppUpdateManagerFactory.create(activity);
        return manager;
    }

    void check(int id, String installed) {
        offered = 0;
        manager().getAppUpdateInfo().addOnCompleteListener(task -> {
            if (destroyed) return;
            try {
                if (!task.isSuccessful()) {
                    host.error(id);
                    return;
                }
                AppUpdateInfo info = task.getResult();
                int status = info.updateAvailability();
                boolean available = status == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS
                        || (status == UpdateAvailability.UPDATE_AVAILABLE && info.isUpdateTypeAllowed(OPTIONS));
                if (available) offered = info.availableVersionCode();
                // Play exposes the version code, not the human-readable version name.
                host.reply(id, new JSONObject().put("available", available).put("version", "")
                        .put("storeOnly", !available && status != UpdateAvailability.UPDATE_NOT_AVAILABLE));
            } catch (JSONException | RuntimeException failure) {
                host.error(id);
            }
        });
    }

    void download(int id) {
        if (offered <= 0 || owner != null) {
            host.error(id);
            return;
        }
        request = id;
        start(false);
    }

    void onResume() {
        // Do not query Play on routine launches. A process restart can lose an
        // activity result, so remember when the user has already requested an update.
        if ((owner != null && owner != window) || querying) return;
        int target = state.getInt(PENDING, 0);
        if (target <= 0) return;
        try {
            long current = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0)
                    .getLongVersionCode();
            if (current >= target) state.edit().remove(PENDING).apply();
            else start(true);
        } catch (PackageManager.NameNotFoundException ignored) {}
    }

    private void start(boolean resume) {
        owner = window;
        querying = true;
        try {
            // Each AppUpdateInfo can be used only once, including after cancellation.
            manager().getAppUpdateInfo().addOnCompleteListener(task -> {
                if (destroyed || owner != window) return;
                querying = false;
                try {
                    if (!task.isSuccessful() || !host.foreground()) {
                        finish(Activity.RESULT_FIRST_USER, false);
                        return;
                    }
                    AppUpdateInfo info = task.getResult();
                    boolean continuing = info.updateAvailability() ==
                            UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS;
                    if (!continuing && (resume || info.updateAvailability() != UpdateAvailability.UPDATE_AVAILABLE
                            || !info.isUpdateTypeAllowed(OPTIONS) || info.availableVersionCode() != offered)) {
                        finish(Activity.RESULT_FIRST_USER, true);
                        return;
                    }
                    state.edit().putInt(PENDING, info.availableVersionCode()).apply();
                    if (!manager().startUpdateFlowForResult(info, activity, OPTIONS, REQUEST))
                        finish(Activity.RESULT_FIRST_USER, true);
                } catch (Exception failure) {
                    finish(Activity.RESULT_FIRST_USER, true);
                }
            });
        } catch (RuntimeException failure) {
            finish(Activity.RESULT_FIRST_USER, false);
        }
    }

    boolean onActivityResult(int code, int result, Intent data) {
        if (code != REQUEST) return false;
        finish(result, result != Activity.RESULT_OK);
        return true;
    }

    private void finish(int result, boolean clear) {
        querying = false;
        if (owner == window) owner = null;
        if (clear) state.edit().remove(PENDING).apply();
        int id = request;
        request = 0;
        if (id == 0 || destroyed) return;
        try {
            if (result == Activity.RESULT_OK || result == Activity.RESULT_CANCELED)
                host.reply(id, new JSONObject().put("cancelled", result == Activity.RESULT_CANCELED));
            else host.error(id);
        } catch (JSONException failure) {
            host.error(id);
        }
    }

    void onDestroy() {
        destroyed = true;
        if (owner == window) owner = null;
    }
}
