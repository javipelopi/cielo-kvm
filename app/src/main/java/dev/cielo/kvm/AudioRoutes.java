package dev.cielo.kvm;

import android.content.Context;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.Map;
import java.util.function.Consumer;

import static android.media.AudioDeviceInfo.*;

/**
 * One per window. Calls and callbacks run on the main thread. Android routes
 * communications for the process and chooses the matching input for a sink.
 * Older versions continue to use the system's normal WebView audio routing.
 */
final class AudioRoutes {
    private final Routes routes;

    AudioRoutes(Context context, Consumer<JSONObject> changed) {
        routes = Build.VERSION.SDK_INT >= 31
                ? new Routes(context.getSystemService(AudioManager.class), changed) : null;
    }

    JSONObject list() {
        return routes == null ? unsupported() : routes.update(null);
    }

    JSONObject select(String id) {
        if (routes == null) return unsupported();
        if (id.isEmpty()) release();
        return routes.update(id);
    }

    void release() {
        if (routes != null) routes.release();
    }

    private static JSONObject unsupported() {
        return state(false, new JSONArray(), "", "", "auto");
    }

    private static JSONObject state(boolean supported, JSONArray devices,
                                    String selected, String current, String status) {
        try {
            return new JSONObject().put("supported", supported).put("devices", devices)
                    .put("selected", selected).put("current", current).put("status", status);
        } catch (JSONException impossible) {
            throw new AssertionError(impossible);
        }
    }

    // Keep references to the API 31 listener out of the class loaded on Android 9–11.
    private static final class Routes extends AudioDeviceCallback
            implements AudioManager.OnCommunicationDeviceChangedListener, AudioManager.OnModeChangedListener {
        private static Routes owner;
        private final Handler main = new Handler(Looper.getMainLooper());
        private final AudioManager audio;
        private final Consumer<JSONObject> changed;
        private final Map<String, String> ids = new HashMap<>();
        private boolean watching, setMode, pending, retried;
        private String selected = "";
        private int port = -1;

        Routes(AudioManager audio, Consumer<JSONObject> changed) {
            this.audio = audio;
            this.changed = changed;
        }

        private static String kind(AudioDeviceInfo device) {
            return switch (device.getType()) {
                case TYPE_BLUETOOTH_SCO, TYPE_BLE_HEADSET, TYPE_BLE_SPEAKER, TYPE_HEARING_AID -> "bluetooth";
                case TYPE_BUILTIN_SPEAKER, TYPE_BUILTIN_SPEAKER_SAFE -> "speaker";
                case TYPE_BUILTIN_EARPIECE -> "earpiece";
                case TYPE_WIRED_HEADSET, TYPE_WIRED_HEADPHONES -> "wired";
                case TYPE_USB_HEADSET, TYPE_USB_DEVICE, TYPE_USB_ACCESSORY -> "usb";
                default -> "other";
            };
        }

        private String id(AudioDeviceInfo device) {
            // Bluetooth ports can be renumbered on reconnect. Keep hardware
            // addresses inside this instance and never match by name alone.
            String address;
            try { address = device.getAddress(); }
            catch (SecurityException unavailable) { address = null; }
            if (address == null || address.isEmpty() || address.equals("02:00:00:00:00:00")
                    || address.equals("00:00:00:00:00:00")) address = "port/" + device.getId();
            String key = device.getType() + "/" + address;
            return ids.computeIfAbsent(key, ignored -> "r" + (ids.size() + 1));
        }

        private void watch() {
            if (watching) return;
            watching = true;
            audio.registerAudioDeviceCallback(this, main);
            audio.addOnCommunicationDeviceChangedListener(main::post, this);
            audio.addOnModeChangedListener(main::post, this);
        }

        private void notifyChange() {
            if (watching) changed.accept(update(null));
        }

        @Override public void onAudioDevicesAdded(AudioDeviceInfo[] devices) { notifyChange(); }
        @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] devices) { notifyChange(); }
        @Override public void onCommunicationDeviceChanged(AudioDeviceInfo device) { notifyChange(); }
        @Override public void onModeChanged(int mode) { notifyChange(); }

        private final Runnable timeout = () -> {
            if (owner != this || !pending) return;
            pending = false;
            notifyChange();
        };

        // A null request refreshes state, an empty one returns to system routing.
        JSONObject update(String request) {
            JSONArray devices = new JSONArray();
            String current = "";
            if (audio == null) return unsupported();
            try {
                if (!"".equals(request)) watch();
                Map<String, AudioDeviceInfo> available = new HashMap<>();
                AudioDeviceInfo actual = audio.getCommunicationDevice();
                for (AudioDeviceInfo device : audio.getAvailableCommunicationDevices()) {
                    if (!device.isSink() || device.getType() == TYPE_BLUETOOTH_A2DP) continue;
                    String id = id(device);
                    if (available.putIfAbsent(id, device) != null) continue;
                    CharSequence name = device.getProductName();
                    String label = name == null ? "" : name.toString().trim();
                    devices.put(new JSONObject().put("id", id).put("kind", kind(device))
                            .put("label", label.substring(0, Math.min(label.length(), 120))));
                    if (actual != null && actual.getId() == device.getId()) current = id;
                }
                if (owner != null && owner != this)
                    return state(true, devices, "", current, "busy");
                boolean selecting = request != null && !request.isEmpty();
                int mode = audio.getMode();
                if (mode != AudioManager.MODE_NORMAL && mode != AudioManager.MODE_IN_COMMUNICATION) {
                    // Yield to phone calls, including those arriving while a
                    // route is active or its connection request is pending.
                    if (owner == this) release();
                    return state(true, devices, "", current, "busy");
                }
                if (selecting) {
                    if (!available.containsKey(request))
                        return state(true, devices, selected, current, "missing");
                    selected = request;
                    owner = this;
                }
                if (selected.isEmpty()) return state(true, devices, "", current, "auto");

                AudioDeviceInfo target = available.get(selected);
                if (target == null) {
                    // Remember the headset while the call is still open.
                    clearRoute();
                    return state(true, devices, selected, current, "missing");
                }
                if (selecting || port != target.getId()) {
                    current = apply(target, mode, false, current);
                } else if (selected.equals(current)) {
                    main.removeCallbacks(timeout);
                    pending = false;
                } else if (!pending) {
                    // WebView can change the route when it opens the recorder.
                    // Allow one retry per selection or physical reconnection.
                    if (retried) throw new IllegalStateException();
                    current = apply(target, mode, true, current);
                }
                return state(true, devices, selected, current, pending ? "pending" : "active");
            } catch (RuntimeException | JSONException failure) {
                // Firmware can reject an unavailable device, including a
                // headset disconnected between enumeration and selection.
                release();
                return state(true, devices, "", current, "error");
            }
        }

        private String apply(AudioDeviceInfo target, int mode, boolean retry, String current) {
            if (mode == AudioManager.MODE_NORMAL) {
                audio.setMode(AudioManager.MODE_IN_COMMUNICATION);
                setMode = true;
            }
            if (retry) audio.clearCommunicationDevice();
            retried = retry;
            port = target.getId();
            if (!audio.setCommunicationDevice(target)) throw new IllegalStateException();
            // Acceptance isn't confirmation. Wait at most 30 s across two attempts.
            AudioDeviceInfo actual = audio.getCommunicationDevice();
            pending = actual == null || actual.getId() != port;
            main.removeCallbacks(timeout);
            if (pending) main.postDelayed(timeout, 15000);
            return pending ? current : selected;
        }

        private void clearRoute() {
            main.removeCallbacks(timeout);
            pending = false;
            if (port != -1) {
                port = -1;
                try { audio.clearCommunicationDevice(); } catch (RuntimeException ignored) {}
            }
            if (setMode) {
                setMode = false;
                // MODE_NORMAL withdraws this process's request. It must also
                // be withdrawn when telephony has temporarily taken priority.
                try { audio.setMode(AudioManager.MODE_NORMAL); } catch (RuntimeException ignored) {}
            }
        }

        void release() {
            if (watching) {
                watching = false;
                try { audio.unregisterAudioDeviceCallback(this); } catch (RuntimeException ignored) {}
                try { audio.removeOnCommunicationDeviceChangedListener(this); } catch (RuntimeException ignored) {}
                try { audio.removeOnModeChangedListener(this); } catch (RuntimeException ignored) {}
            }
            if (owner != this) return;
            selected = "";
            owner = null;
            clearRoute();
        }
    }
}
