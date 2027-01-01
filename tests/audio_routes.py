"""Exercise production Android routing against an asynchronous AudioManager.

Run with python3 tests/audio_routes.py and JDK 17+. These shims model route
ownership and callbacks, not the WebView audio stack or physical Bluetooth.
"""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

source = Path(__file__).resolve().parents[1] / "app/src/main/java/dev/cielo/kvm/AudioRoutes.java"
shims = {
    "android.os.Build": "public static class VERSION { public static int SDK_INT = 31; }",
    "android.os.Looper": "public static Looper getMainLooper() { return new Looper(); }",
    "android.os.Handler": """
        static final List<Runnable> timers = new ArrayList<>();
        public Handler(Looper main) {}
        public void post(Runnable task) { task.run(); }
        public void postDelayed(Runnable task, long delay) { timers.add(task); }
        public void removeCallbacks(Runnable task) { timers.remove(task); }
        public static void expire() { timers.remove(0).run(); }
        public static boolean idle() { return timers.isEmpty(); }
    """,
    "android.content.Context": """
        public final android.media.AudioManager audio = new android.media.AudioManager();
        public <T> T getSystemService(Class<T> cls) { return cls.cast(audio); }
    """,
    "org.json.JSONException": "",
    "org.json.JSONObject": """
        private final Map<String, Object> values = new HashMap<>();
        public JSONObject put(String key, Object value) throws JSONException {
            values.put(key, value); return this;
        }
        public Object get(String key) { return values.get(key); }
        public String toString() { return values.toString(); }
    """,
    "org.json.JSONArray": """
        public final List<JSONObject> values = new ArrayList<>();
        public void put(JSONObject obj) { values.add(obj); }
        public String toString() { return values.toString(); }
    """,
    "android.media.AudioDeviceInfo": """
        public static final int TYPE_BLUETOOTH_SCO = 1, TYPE_BLE_HEADSET = 2, TYPE_BLE_SPEAKER = 3,
            TYPE_HEARING_AID = 4, TYPE_BUILTIN_SPEAKER = 5, TYPE_BUILTIN_SPEAKER_SAFE = 6,
            TYPE_BUILTIN_EARPIECE = 7, TYPE_WIRED_HEADSET = 8, TYPE_WIRED_HEADPHONES = 9,
            TYPE_USB_HEADSET = 10, TYPE_USB_DEVICE = 11, TYPE_USB_ACCESSORY = 12,
            TYPE_BLUETOOTH_A2DP = 13;
        final int type, id; final String address;
        public AudioDeviceInfo(int type, int id, String address) {
            this.type = type; this.id = id; this.address = address;
        }
        public boolean isSink() { return id > 0; }
        public int getType() { return type; }
        public int getId() { return id; }
        public String getAddress() { return address; }
        public String getProductName() { return "Device"; }
    """,
    "android.media.AudioDeviceCallback": """
        public void onAudioDevicesAdded(AudioDeviceInfo[] items) {}
        public void onAudioDevicesRemoved(AudioDeviceInfo[] items) {}
    """,
    "android.media.AudioManager": """
        public static final int MODE_NORMAL = 0, MODE_IN_COMMUNICATION = 3;
        public interface OnCommunicationDeviceChangedListener {
            void onCommunicationDeviceChanged(AudioDeviceInfo device);
        }
        public interface OnModeChangedListener { void onModeChanged(int mode); }
        public final List<OnModeChangedListener> modes = new ArrayList<>();
        public final List<AudioDeviceInfo> devices = new ArrayList<>();
        public final List<AudioDeviceCallback> listeners = new ArrayList<>();
        public final List<OnCommunicationDeviceChangedListener> routes = new ArrayList<>();
        public AudioDeviceInfo actual, requested;
        public int mode, attempts, clears;
        public boolean fail, rejected;
        public void registerAudioDeviceCallback(AudioDeviceCallback cb, android.os.Handler h) {
            listeners.add(cb);
        }
        public void unregisterAudioDeviceCallback(AudioDeviceCallback cb) { listeners.remove(cb); }
        public void addOnCommunicationDeviceChangedListener(java.util.concurrent.Executor e,
                                                           OnCommunicationDeviceChangedListener cb) {
            if (fail) throw new SecurityException();
            routes.add(cb);
        }
        public void removeOnCommunicationDeviceChangedListener(OnCommunicationDeviceChangedListener cb) {
            routes.remove(cb);
        }
        public void addOnModeChangedListener(java.util.concurrent.Executor e, OnModeChangedListener cb) {
            modes.add(cb);
        }
        public void removeOnModeChangedListener(OnModeChangedListener cb) { modes.remove(cb); }
        public List<AudioDeviceInfo> getAvailableCommunicationDevices() { return devices; }
        public AudioDeviceInfo getCommunicationDevice() { return actual; }
        public boolean phone;
        public int getMode() { return phone ? 2 : mode; }
        public void setMode(int mode) { this.mode = mode; }
        public void phoneCall() {
            phone = true;
            for (var cb : List.copyOf(modes)) cb.onModeChanged(getMode());
        }
        public boolean setCommunicationDevice(AudioDeviceInfo device) {
            attempts++; requested = device; return !rejected;
        }
        public void clearCommunicationDevice() { clears++; requested = null; }
        public void route(AudioDeviceInfo device) {
            actual = device;
            for (var cb : List.copyOf(routes)) cb.onCommunicationDeviceChanged(actual);
        }
        public void plug(AudioDeviceInfo device) {
            devices.add(device);
            for (var cb : List.copyOf(listeners)) cb.onAudioDevicesAdded(new AudioDeviceInfo[]{device});
        }
        public void unplug(AudioDeviceInfo device) {
            devices.remove(device);
            for (var cb : List.copyOf(listeners)) cb.onAudioDevicesRemoved(new AudioDeviceInfo[]{device});
        }
    """,
}

checks = """
package dev.cielo.kvm;
import android.content.Context;
import android.media.*;
import android.os.*;
import org.json.*;
import java.util.*;
import static android.media.AudioDeviceInfo.*;
import static android.media.AudioManager.*;
public class Checks {
    static void status(JSONObject state, String expected) {
        assert expected.equals(state.get("status")) : state;
    }
    public static void main(String[] args) {
        var ctx = new Context();
        var audio = ctx.audio;
        var events = new ArrayList<JSONObject>();
        Build.VERSION.SDK_INT = 28;
        var old = new AudioRoutes(ctx, events::add);
        assert old.list().get("supported").equals(false);
        old.select("r1");
        old.release();
        assert audio.attempts == 0 && audio.routes.isEmpty();
        Build.VERSION.SDK_INT = 31;
        var speaker = new AudioDeviceInfo(TYPE_BUILTIN_SPEAKER, 1, "");
        var headset = new AudioDeviceInfo(TYPE_BLUETOOTH_SCO, 2, "private-address");
        var ble = new AudioDeviceInfo(TYPE_BLE_HEADSET, 3, "private-ble");
        audio.plug(speaker);
        audio.plug(headset);
        audio.plug(ble);
        audio.plug(new AudioDeviceInfo(TYPE_BLUETOOTH_A2DP, 4, ""));
        audio.plug(new AudioDeviceInfo(TYPE_WIRED_HEADSET, -1, ""));
        audio.route(speaker);
        var call = new AudioRoutes(ctx, events::add);
        var other = new AudioRoutes(ctx, ignored -> {});
        JSONObject state = call.list();
        status(state, "auto");
        assert !state.toString().contains("private");
        var available = ((JSONArray)state.get("devices")).values;
        assert available.size() == 3;
        assert available.get(1).get("kind").equals("bluetooth");
        assert available.get(2).get("kind").equals("bluetooth");
        String bluetooth = (String) available.get(1).get("id");
        String lowEnergy = (String) available.get(2).get("id");
        String phone = (String) available.get(0).get("id");
        status(call.select("unavailable"), "missing");
        assert audio.mode == MODE_NORMAL && audio.attempts == 0;
        status(call.select(bluetooth), "pending");
        assert audio.mode == MODE_IN_COMMUNICATION && audio.requested == headset;
        assert !Handler.idle();
        status(other.list(), "busy");
        status(other.select(phone), "busy");
        other.release();
        assert audio.clears == 0 && audio.requested == headset;
        audio.route(headset);
        status(events.get(events.size() - 1), "active");
        assert Handler.idle() && audio.attempts == 1;
        // WebView opening a recorder changes the route. Reapply once.
        audio.route(speaker);
        status(call.list(), "pending");
        assert audio.attempts == 2;
        audio.route(headset);
        status(call.list(), "active");
        // A different headset with an identical product name is not a match.
        audio.unplug(headset);
        audio.plug(new AudioDeviceInfo(TYPE_BLUETOOTH_SCO, 5, "someone-else"));
        status(call.list(), "missing");
        assert audio.requested == null && audio.mode == MODE_NORMAL;
        var reconnected = new AudioDeviceInfo(TYPE_BLUETOOTH_SCO, 6, "private-address");
        audio.plug(reconnected);
        assert audio.requested == reconnected;
        audio.route(reconnected);
        status(call.list(), "active");
        assert call.list().get("current").equals(bluetooth);
        var stale = audio.routes.get(0);
        status(call.select(lowEnergy), "pending");
        assert audio.requested == ble;
        call.release();
        call.release();
        stale.onCommunicationDeviceChanged(ble);
        assert audio.routes.isEmpty() && audio.listeners.isEmpty() && Handler.idle();
        assert audio.mode == MODE_NORMAL && audio.requested == null;
        // A rejected request, permission failure or timeout must free ownership.
        audio.rejected = true;
        status(call.select(lowEnergy), "error");
        audio.rejected = false;
        audio.fail = true;
        status(call.list(), "error");
        audio.fail = false;
        assert audio.routes.isEmpty() && audio.listeners.isEmpty() && audio.mode == MODE_NORMAL;
        status(call.select(lowEnergy), "pending");
        Handler.expire();
        status(call.list(), "pending");
        Handler.expire();
        status(events.get(events.size() - 1), "error");
        assert audio.mode == MODE_NORMAL && Handler.idle();
        status(call.select(lowEnergy), "pending");
        audio.phoneCall();
        status(events.get(events.size() - 1), "busy");
        assert audio.modes.isEmpty() && audio.mode == MODE_NORMAL && audio.requested == null;
        assert Handler.idle();
        status(call.select(lowEnergy), "busy");
        assert audio.getMode() == 2;
        call.release();
        audio.phone = false;
        audio.mode = MODE_IN_COMMUNICATION;
        audio.route(ble);
        status(other.select(lowEnergy), "active");
        status(other.select(""), "auto");
        assert audio.mode == MODE_IN_COMMUNICATION && audio.requested == null;
        assert audio.modes.isEmpty() && audio.routes.isEmpty() && audio.listeners.isEmpty();
    }
}
"""

with TemporaryDirectory() as directory:
    files = [source]
    for key, body in shims.items():
        package, name = key.rsplit(".", 1)
        parent = " extends Exception" if name == "JSONException" else ""
        path = Path(directory) / (name + ".java")
        path.write_text(f"package {package}; import java.util.*; public class {name}{parent} {{{body}}}")
        files.append(path)
    path = Path(directory) / "Checks.java"
    path.write_text(checks)
    run(["java", "-m", "jdk.compiler/com.sun.tools.javac.Main", "-d", directory, *files, path], check=True)
    run(["java", "-ea", "-cp", directory, "dev.cielo.kvm.Checks"], check=True)
