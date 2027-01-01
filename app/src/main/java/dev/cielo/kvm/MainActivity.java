package dev.cielo.kvm;

import android.Manifest;
import android.app.Activity;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.content.res.Resources;
import android.net.Uri;
import android.os.*;
import android.text.InputType;
import android.view.*;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.view.inputmethod.InputConnectionWrapper;
import android.webkit.*;
import android.widget.FrameLayout;

import dev.cielo.kvm.client.R;

import org.json.*;

import java.io.*;
import java.util.*;
import java.util.concurrent.*;

public class MainActivity extends Activity implements ControlSurface.Sink {
    static final String ORIGIN = "https://cielo.invalid";
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final ExecutorService routes = Executors.newFixedThreadPool(2);
    private WebView web;
    private ValueCallback<Uri[]> webPicker;
    private Link webPickerLink;
    private FrameLayout root;
    private volatile int page;
    private int displayId, densityDpi;
    private boolean foreground, manualFit, moving;
    private volatile boolean visible;
    private boolean httpsOnly, pinSupported, permissionReady;
    private ApkUpdates updates;
    private AudioRoutes audioRoutes;
    private final BroadcastReceiver screenOff = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (Intent.ACTION_SCREEN_OFF.equals(intent.getAction())) suspendInput();
        }
    };
    private int updateRequest;
    private volatile String shortcutTarget, displayState;
    private PasswordVault passwords;
    private final Runnable recheck = this::checkDisplay;
    private String uiLanguage;

    // Use the app language for our own prompts without overriding the system
    // locale, restarting the Activity or interrupting a running session.
    private Resources uiResources() {
        if (uiLanguage == null) return getResources();
        Configuration config = new Configuration(getResources().getConfiguration());
        config.setLocale(Locale.forLanguageTag(uiLanguage));
        return createConfigurationContext(config).getResources();
    }

    private int currentDisplay() {
        Display display = root.getDisplay();
        return display == null ? getWindowManager().getDefaultDisplay().getDisplayId()
                               : display.getDisplayId();
    }

    private void scheduleDisplayCheck() {
        if (root == null || destroyed || rendererLost) return;
        root.removeCallbacks(recheck);
        root.postDelayed(recheck, 200);
    }

    private void checkDisplay() {
        if (destroyed || rendererLost || !foreground || moving || !root.isAttachedToWindow()) return;
        if (root.getWidth() <= 0 || root.getHeight() <= 0) return;
        boolean changed = currentDisplay() != displayId
                || densityDpi != getResources().getConfiguration().densityDpi;
        if (!changed && !manualFit) return;
        // Wait for the last resize, any system picker, and outstanding confirmations.
        if (capture != null || fileLink != null || webPicker != null || jsonPicker != null
                || passwords.busy() || updateRequest != 0) {
            scheduleDisplayCheck();
            return;
        }
        moving = true;
        final int expected = page;
        web.evaluateJavascript("window.detachAndroidDisplay ? window.detachAndroidDisplay() : -1", result -> {
            if (destroyed || rendererLost || expected != page) return;
            moving = false;
            int state = -1;
            try { state = Integer.parseInt(result); } catch (NumberFormatException ignored) {}
            if (state < 0) { root.postDelayed(recheck, 500); return; }
            manualFit = false;
            // JS has released inputs and closed only its streaming channels.
            // Link retains the authenticated session in native memory.
            page++;
            audioRoutes.release();
            trackOrientation(false);
            surface.releaseAll();
            root.removeView(surface);
            root.removeView(web);
            web.removeJavascriptInterface("CieloNative");
            web.destroy();
            createDisplay(state);
            root.requestApplyInsets();
            root.requestLayout();
            scheduleDisplayCheck();
        });
    }

    @Override protected void onResume() {
        super.onResume();
        visible = true;
        foreground = true;
        updates.onResume();
        grantCaptureWhenFocused();
        scheduleDisplayCheck();
    }

    @Override protected void onPause() {
        foreground = false;
        // DeX and split-screen windows may remain visible while paused.
        releaseControls();
        super.onPause();
    }

    private void releaseControls() {
        if (!active || destroyed || rendererLost) return;
        surface.releaseAll();
        emit("release");
    }

    private void suspendInput() {
        audioRoutes.release();
        if (!active || destroyed || rendererLost) return;
        surface.releaseAll();
        trackOrientation(false);
        web.evaluateJavascript("window.suspendAndroidInput && window.suspendAndroidInput()", null);
    }

    private ControlSurface surface;
    private SharedPreferences prefs;
    private volatile Link link;
    private boolean active, destroyed, rendererLost;
    private float scale = 1;
    private PermissionRequest capture;
    private int fileRequest;
    private String filename, exportData;
    private Link fileLink;
    private JsonPicker jsonPicker;
    private OrientationEventListener sensor;
    private int physical = -1, lastDisplay = -1;

    private void trackOrientation(boolean enable) {
        if (sensor != null) sensor.disable();
        sensor = null;
        physical = lastDisplay = -1;
        if (!enable || !active || destroyed || isFinishing()) return;
        sensor = new OrientationEventListener(this) {
            @Override public void onOrientationChanged(int angle) {
                if (angle == ORIENTATION_UNKNOWN || sensor != this) return;
                int quadrant = ((angle + 45) / 90) % 4;
                // Avoid repeated flips when the phone rests near a diagonal.
                if (Math.abs(((angle - quadrant * 90 + 540) % 360) - 180) > 34) return;
                Display phone = getSystemService(android.hardware.display.DisplayManager.class)
                        .getDisplay(Display.DEFAULT_DISPLAY);
                int display = phone == null ? 0 : phone.getRotation();
                if (physical != quadrant || lastDisplay != display) {
                    physical = quadrant;
                    lastDisplay = display;
                    emit("orientation", physical, display);
                }
            }
        };
        if (sensor.canDetectOrientation()) sensor.enable();
    }

    @Override public void onConfigurationChanged(android.content.res.Configuration config) {
        super.onConfigurationChanged(config);
        scheduleDisplayCheck();
        if (root != null) root.requestApplyInsets();
        if (sensor != null && physical >= 0) {
            lastDisplay = -1;
            sensor.onOrientationChanged(physical * 90);
        }
    }

    @Override
    public void onCreate(Bundle b) {
        super.onCreate(b);
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false);
        // Each task has its own WebView and Link. Avoid exposing addresses in Recents.
        setTaskDescription(new android.app.ActivityManager.TaskDescription("Cielo KVM · " + getTaskId()));
        if (b == null) shortcutTarget = SessionActivity.target(this);
        pinSupported = SessionActivity.pinSupported(this);
        try {
            boolean playDistribution = Arrays.asList(getAssets().list("")).contains("PLAY_DISTRIBUTION");
            httpsOnly = playDistribution || !android.security.NetworkSecurityPolicy.getInstance().isCleartextTrafficPermitted();
        } catch (IOException e) {
            httpsOnly = true;
        }
        updates = new ApkUpdates(this, new UpdateHost() {
            public void reply(int id, JSONObject result) {
                if (id == updateRequest) {
                    updateRequest = 0;
                    MainActivity.this.reply(id, result);
                }
            }
            public void error(int id) {
                if (id == updateRequest) {
                    updateRequest = 0;
                    MainActivity.this.error(id, "No se pudo buscar la actualización. Comprueba la conexión o inténtalo más tarde.");
                }
            }
            public void progress(long written, long total) { emit("updateProgress", written, total); }
            public boolean foreground() { return foreground && !destroyed && !rendererLost && !isFinishing(); }
        });
        audioRoutes = new AudioRoutes(this, state -> emit("audioRoutesChanged", state));
        IntentFilter off = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(screenOff, off, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(screenOff, off);
        prefs = getSharedPreferences("devices", MODE_PRIVATE);
        passwords = new PasswordVault(prefs, new AndroidBiometrics(this, () -> visible, this::uiResources));
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        root = new FrameLayout(this);
        root.setBackgroundColor(0xff080d17);
        root.addOnLayoutChangeListener((v,l,t,r,bottom,ol,ot,or,ob) -> scheduleDisplayCheck());
        if (Build.VERSION.SDK_INT >= 30)
            root.setOnApplyWindowInsetsListener(
                    (v, i) -> {
                        android.graphics.Insets p =
                                i.getInsets(
                                        WindowInsets.Type.systemBars()
                                                | WindowInsets.Type.displayCutout()
                                                | WindowInsets.Type.ime());
                        v.setPadding(p.left, p.top, p.right, p.bottom);
                        return WindowInsets.CONSUMED;
                    });
        setContentView(root);
        createDisplay(0);
        if (Build.VERSION.SDK_INT >= 33)
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, () -> emit("back"));
    }

    // WebView can consume deleteSurroundingText without giving the page a
    // backward-delete event. Use the editor's own key path for one Backspace
    // so the focused field, IME composition and live queue retain ownership.
    private static final class LiveInputConnection extends InputConnectionWrapper {
        LiveInputConnection(InputConnection editor) {
            super(editor, false);
        }

        private boolean backspace() {
            long now = SystemClock.uptimeMillis();
            KeyEvent down = new KeyEvent(now, now, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_DEL,
                    0, 0, KeyCharacterMap.VIRTUAL_KEYBOARD, 14, KeyEvent.FLAG_SOFT_KEYBOARD,
                    InputDevice.SOURCE_KEYBOARD);
            if (!super.sendKeyEvent(down)) return false;
            super.sendKeyEvent(KeyEvent.changeAction(down, KeyEvent.ACTION_UP));
            return true;
        }

        @Override public boolean deleteSurroundingText(int before, int after) {
            if (before == 1 && after == 0) return backspace();
            return super.deleteSurroundingText(before, after);
        }

        @Override public boolean deleteSurroundingTextInCodePoints(int before, int after) {
            if (before == 1 && after == 0) return backspace();
            return super.deleteSurroundingTextInCodePoints(before, after);
        }
    }

    private void createDisplay(int resume) {
        displayId = currentDisplay();
        densityDpi = getResources().getConfiguration().densityDpi;
        scale = 1;
        final int generation = page;
        web = new WebView(this) {
            @Override public InputConnection onCreateInputConnection(EditorInfo info) {
                InputConnection editor = super.onCreateInputConnection(info);
                // Some keyboards keep a whole word in composition for suggestions.
                // Request immediate typing only in the live editor. The IME still
                // owns genuine compositions, such as accents and candidate lists.
                if (editor != null && active && surface != null && surface.liveKeyboard()
                        && surface.getVisibility() == View.VISIBLE
                        && (info.inputType & InputType.TYPE_MASK_CLASS) == InputType.TYPE_CLASS_TEXT) {
                    info.inputType &= ~InputType.TYPE_TEXT_FLAG_AUTO_CORRECT;
                    info.inputType |= InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS;
                    info.imeOptions |= EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING;
                    return new LiveInputConnection(editor);
                }
                return editor;
            }
        };
        web.setBackgroundColor(0xff080d17);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        surface = new ControlSurface(this, this);
        surface.setVisibility(View.GONE);
        root.addView(surface, new FrameLayout.LayoutParams(1, 1));
        web.addOnLayoutChangeListener((view,l,t,r,b,ol,ot,or,ob) -> {
            if (view != web || destroyed || rendererLost) return;
            if (r-l != or-ol || b-t != ob-ot) {
                surface.releaseAll();
                surface.resetZoom();
                // The IME can move both the bar and the video. Wait for the
                // renderer's new hit regions before accepting remote touches.
                if (surface.liveKeyboard()) surface.setVisibility(View.GONE);
                web.scrollTo(0,0);
                emit("refit");
                scheduleDisplayCheck();
            }
        });
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowContentAccess(false);
        s.setAllowFileAccess(false);
        s.setSupportZoom(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setTextZoom(100);
        web.setWebViewClient(
                new WebViewClient() {
                    @Override
                    public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                        if (generation != page) return true;
                        rendererLost = true;
                        deactivate();
                        worker.execute(
                                () -> {
                                    if (link != null) link.close();
                                    link = null;
                                });
                        root.removeView(v);
                        v.destroy();
                        Resources strings = uiResources();
                        new android.app.AlertDialog.Builder(MainActivity.this)
                                .setTitle(strings.getString(R.string.renderer_title))
                                .setMessage(strings.getString(R.string.renderer_message))
                                .setPositiveButton(strings.getString(R.string.restart), (dlg, k) -> recreate())
                                .setNegativeButton(strings.getString(R.string.quit), (dlg, k) -> finish())
                                .setCancelable(false)
                                .show();
                        return true;
                    }

                    @Override
                    public void onPageFinished(WebView v, String url) {
                        if (v != web || destroyed || rendererLost || generation != page) return;
                        web.evaluateJavascript("window.restoreAndroidDisplay && window.restoreAndroidDisplay("
                                + (active ? resume : 0) + ")", null);
                        emit("refit");
                        scheduleDisplayCheck();
                    }

                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                        return true;
                    }

                    @Override
                    public WebResourceResponse shouldInterceptRequest(
                            WebView v, WebResourceRequest r) {
                        String u = r.getUrl().toString();
                        if (u.startsWith(ORIGIN + "/")) {
                            String name = u.substring(ORIGIN.length() + 1);
                            if (name.matches("[a-z0-9_-]+[.](html|css|js|woff2)")) {
                                String type =
                                        name.endsWith("js")
                                                ? "application/javascript"
                                                : name.endsWith("html")
                                                        ? "text/html"
                                                        : name.endsWith("css")
                                                                ? "text/css"
                                                                : "font/woff2";
                                try {
                                    return new WebResourceResponse(
                                            type, "UTF-8", getAssets().open(name));
                                } catch (Exception ignored) {
                                }
                            }
                        }
                        return new WebResourceResponse(
                                "text/plain",
                                "UTF-8",
                                403,
                                "Forbidden",
                                null,
                                new ByteArrayInputStream(new byte[0]));
                    }
                });
        web.setWebChromeClient(
                new WebChromeClient() {
                    @Override
                    public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result,
                            FileChooserParams params) {
                        Link current = link;
                        // EDID files on both models and JetKVM disk images. Android
                        // grants access only to the document selected in the system UI.
                        if (generation != page || view != web || !active || current == null
                                || !current.isAuthenticated() || webPicker != null || fileLink != null || jsonPicker != null
                                || params.getMode() != FileChooserParams.MODE_OPEN
                                || !(ORIGIN + "/index.html").equals(view.getUrl())) return false;
                        webPicker = result;
                        webPickerLink = current;
                        try {
                            startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                                    .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), 6);
                        } catch (ActivityNotFoundException e) {
                            webPicker = null;
                            webPickerLink = null;
                            result.onReceiveValue(null);
                        }
                        return true;
                    }
                    @Override
                    public void onPermissionRequest(PermissionRequest r) {
                        if (generation != page || capture != null
                                || !ORIGIN.equals(r.getOrigin().toString().replaceAll("/$", ""))
                                || !active || !foreground || !hasWindowFocus()) {
                            r.deny();
                            return;
                        }
                        ArrayList<String> need = new ArrayList<>();
                        for (String res : r.getResources()) {
                            String perm;
                            if (res.equals(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
                                perm = Manifest.permission.CAMERA;
                            else if (res.equals(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                                perm = Manifest.permission.RECORD_AUDIO;
                            else {
                                r.deny();
                                return;
                            }
                            if (checkSelfPermission(perm) != PackageManager.PERMISSION_GRANTED)
                                need.add(perm);
                        }
                        if (need.isEmpty()) r.grant(r.getResources());
                        else {
                            capture = r;
                            permissionReady = false;
                            requestPermissions(need.toArray(new String[0]), 4);
                        }
                    }

                    @Override
                    public void onPermissionRequestCanceled(PermissionRequest r) {
                        if (r == capture) capture = null;
                    }
                });
        web.addJavascriptInterface(new Bridge(), "CieloNative");
        web.loadUrl(ORIGIN + "/index.html");
    }

    private void emit(String type, Object... values) {
        JSONArray a = new JSONArray().put(type);
        for (Object v : values) a.put(v);
        String line =
                "window.receive&&window.receive.apply(null,"
                        + a.toString().replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
                        + ")";
        runOnUiThread(
                () -> {
                    if (!destroyed && !rendererLost) web.evaluateJavascript(line, null);
                });
    }

    private void reply(int id, Object data) {
        emit("reply", id, data, "");
    }

    private void error(int id, String reason) {
        emit("reply", id, null, reason);
    }

    private void deactivate() {
        audioRoutes.release();
        if (capture != null) capture.deny();
        capture = null;
        displayState = null;
        trackOrientation(false);
        active = false;
        surface.releaseAll();
        surface.resetZoom();
        surface.setVisibility(View.GONE);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        immersive(false);
    }

    private void immersive(boolean value) {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            if (c == null) return;
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            if (value) c.hide(WindowInsets.Type.systemBars());
            else c.show(WindowInsets.Type.systemBars());
        } else getWindow().getDecorView().setSystemUiVisibility(value ? 5894 : 0);
    }

    private void handleLayout(JSONObject a) {
        if (!active || !a.optBoolean("show")) {
            surface.releaseAll();
            surface.setVisibility(View.GONE);
            return;
        }
        if (web.getWidth() <= 0 || web.getHeight() <= 0) return;
        float sx = web.getWidth() / Math.max(1f, (float) a.optDouble("width", 1));
        float sy = web.getHeight() / Math.max(1f, (float) a.optDouble("height", 1));
        // A layout posted by the old viewport may arrive after the native resize.
        // Avoid sending pointer events with the wrong aspect ratio.
        if (Math.abs(sx - sy) > .03f * Math.max(sx, sy)) {
            surface.releaseAll();
            surface.setVisibility(View.GONE);
            return;
        }
        scale = sx;
        int width = Math.round((float) a.optDouble("w") * scale),
                height = Math.round((float) a.optDouble("h") * scale);
        if (width < 1 || height < 1) return;
        FrameLayout.LayoutParams p = new FrameLayout.LayoutParams(width, height);
        p.leftMargin = Math.round((float) a.optDouble("x") * scale);
        p.topMargin = Math.round((float) a.optDouble("y") * scale);
        surface.setLayoutParams(p);
        surface.setCameraControl((float) a.optDouble("flipX", 0) * scale,
                (float) a.optDouble("flipY", 0) * scale, (float) a.optDouble("flipSize", 0) * scale);
        surface.setLiveKeyboard(a.optBoolean("liveKeyboard"),
                (float) a.optDouble("liveX", 0) * scale, (float) a.optDouble("liveY", 0) * scale,
                (float) a.optDouble("liveW", 0) * scale, (float) a.optDouble("liveH", 0) * scale);
        surface.setVideoSize(a.optInt("vw", 16), a.optInt("vh", 9));
        surface.setTrackpad(a.optBoolean("pad"));
        surface.setNaturalScroll(a.optBoolean("reverse"));
        surface.setShowCursor(!a.optBoolean("hideCursor", true));
        surface.setLongPen(a.optBoolean("longPen", true));
        surface.setVisibility(View.VISIBLE);
    }

    public void move(int x, int y) {
        if (foreground && hasWindowFocus()) emit("input", "move", x, y);
    }

    public void button(String b, boolean down) {
        if (!down || (foreground && hasWindowFocus())) emit("input", "button", b, down);
    }

    public void wheel(int x, int y) {
        if (foreground && hasWindowFocus()) emit("input", "wheel", x, y);
    }

    public void transform(float z, float x, float y) {
        emit("zoom", z, x / scale, y / scale);
    }

    private final class Bridge {
        private final int generation = page;
        private final ControlSurface.DeviceFeatures features = surface.features;

        private final int clientDisplay = displayId;

        // Query the output mode for this task, including external DeX displays.
        // The WebView's own dimensions can reflect only a small window.
        @JavascriptInterface public String displayPixels() {
            if (generation != page) return null;
            Display display = getSystemService(android.hardware.display.DisplayManager.class)
                    .getDisplay(clientDisplay);
            if (display == null) return null;
            Display.Mode mode = display.getMode();
            return "{\"width\":" + mode.getPhysicalWidth()
                    + ",\"height\":" + mode.getPhysicalHeight() + "}";
        }

        @JavascriptInterface public String deviceFeatures() {
            try {
                return new JSONObject(features.json()).put("biometric", passwords.available())
                        .put("httpsOnly", httpsOnly).put("pinShortcut", pinSupported)
                        .put("apiLevel", Build.VERSION.SDK_INT).put("shareTest", true)
                        .put("multiSession", true).put("audioRoutes", true).toString();
            } catch (JSONException e) {
                return features.json();
            }
        }

        @JavascriptInterface public int firstId() { return generation * 1000000; }

        @JavascriptInterface public String takeShortcut() {
            if (generation != page) return null;
            String item = shortcutTarget;
            shortcutTarget = null;
            return item;
        }

        @JavascriptInterface public void keepDisplay(String value) {
            if (generation == page && value != null && value.length() <= 2048) displayState = value;
        }

        @JavascriptInterface public String takeDisplay() {
            if (generation != page) return null;
            String value = displayState;
            displayState = null;
            return value;
        }

        @JavascriptInterface public void setLanguage(String language) {
            if (!Arrays.asList("en", "es", "de", "fr").contains(language)) return;
            runOnUiThread(() -> {
                if (!destroyed && generation == page) uiLanguage = language;
            });
        }

        @JavascriptInterface
        public void send(int id, String value, boolean binary) {
            if (generation != page) return;
            Link l = link;
            if (l != null) l.send(id, value, binary);
        }

        @JavascriptInterface
        public void drop(int id) {
            if (generation != page) return;
            Link l = link;
            if (l != null) l.drop(id);
        }

        @JavascriptInterface
        public void socket(int id, String path) {
            if (generation != page) return;
            Link l = link;
            try {
                if (l != null) {
                    l.open(id, path);
                    return;
                }
            } catch (Exception ignored) {
            }
            emit("socket", id, "error", 0);
        }

        @JavascriptInterface
        public void post(String message) {
            try {
                JSONObject a = new JSONObject(message);
                String op = a.getString("op");
                int id = a.optInt("id");
                runOnUiThread(
                        () -> {
                            if (!destroyed && !rendererLost && generation == page) handle(id, op, a);
                        });
            } catch (Exception ignored) {
            }
        }
    }

    private void handle(int id, String op, JSONObject a) {
        switch (op) {
            case "updateInfo":
            case "checkUpdate":
            case "openStore":
            case "downloadUpdate":
                if (id <= 0 || a.length() != 2 || updateRequest != 0 || moving) {
                    error(id, "Operación no disponible.");
                    return;
                }
                updateApp(id, op);
                return;
            case "clipboardText":
                try {
                    if (id <= 0 || a.length() != 2 || !foreground || !hasWindowFocus() || !active
                            || link == null || !link.isAuthenticated()
                            || !(ORIGIN + "/index.html").equals(web.getUrl()))
                        throw new IllegalStateException();
                    ClipboardManager manager = getSystemService(ClipboardManager.class);
                    ClipData clip = manager.getPrimaryClip();
                    // Only plain text. Never dereference a clipboard URI or intent.
                    CharSequence text = clip == null || clip.getItemCount() == 0
                            ? null : clip.getItemAt(0).getText();
                    if (text == null) throw new IllegalStateException();
                    reply(id, text.length() > 4096 ? new JSONObject().put("tooLong", true)
                            : new JSONObject().put("text", text.toString()));
                } catch (Exception ignored) {
                    error(id, "Operación no disponible.");
                }
                return;
            case "releaseAudioRoute":
                audioRoutes.release();
                return;
            case "audioRoutes":
            case "selectAudioRoute":
                boolean select = op.equals("selectAudioRoute");
                if (id <= 0 || !active || !visible || moving || isFinishing()
                        || a.length() != (select ? 3 : 2)
                        || (select && (!foreground || !hasWindowFocus() || !(a.opt("device") instanceof String)))
                        || !(ORIGIN + "/index.html").equals(web.getUrl())) {
                    error(id, "Operación no disponible.");
                    return;
                }
                reply(id, select ? audioRoutes.select(a.optString("device")) : audioRoutes.list());
                return;
            case "newSession":
                try {
                    if (!foreground || !hasWindowFocus()) throw new IllegalStateException();
                    releaseControls();
                    startActivity(SessionActivity.document(this));
                    reply(id, true);
                } catch (RuntimeException e) {
                    error(id, "No se pudo abrir otra ventana.");
                }
                return;
            case "pinShortcut":
                try {
                    if (!SessionActivity.pin(this, a)) throw new IllegalStateException();
                    reply(id, true);
                } catch (Exception e) {
                    error(id, "No se pudo solicitar el acceso directo.");
                }
                return;
            case "shareTest":
                try {
                    String text = a.getString("text");
                    if (!foreground || !hasWindowFocus() || text.length() > 64 * 1024)
                        throw new IllegalArgumentException();
                    String schema = new JSONObject(text).getString("schema");
                    if (!"cielo-tests-v2".equals(schema)
                            && !("cielo-tests-v1".equals(schema) && text.length() <= 16384))
                        throw new IllegalArgumentException();
                    Intent share = new Intent(Intent.ACTION_SEND).setType("text/plain")
                            .putExtra(Intent.EXTRA_TEXT, text);
                    startActivity(Intent.createChooser(share, null));
                    reply(id, true);
                } catch (Exception e) {
                    error(id, "No se pudo abrir el menú para compartir.");
                }
                return;
            case "loadJSON":
            case "saveJSON":
                pickJson(id, op.equals("saveJSON"), a);
                return;
            case "cameraSensor":
                trackOrientation(a.optBoolean("value"));
                return;
            case "layout":
                handleLayout(a);
                return;
            case "quit":
                finish();
                return;
            case "active":
                active = true;
                getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                return;
            case "refreshDisplay":
                manualFit = true;
                scheduleDisplayCheck();
                return;
            case "resetZoom":
                surface.resetZoom();
                return;
            case "fullscreen":
                immersive(a.optBoolean("value"));
                return;
            case "vibrate":
                web.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
                return;
            case "disconnect":
                deactivate();
                break;
            case "console":
                Link current = link;
                if (!active || current == null) {
                    error(id, "Necesitas una sesión activa.");
                    return;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(current.origin() + "/"))
                            .addCategory(Intent.CATEGORY_BROWSABLE));
                    reply(id, true);
                } catch (Exception e) {
                    error(id, "No se encuentra un navegador.");
                }
                return;
            case "export":
            case "upload":
            case "download":
                if (!active || webPicker != null || fileLink != null || jsonPicker != null || link == null
                        || !link.isAuthenticated() || (link.isJet() && !op.equals("export"))) {
                    error(id, "No hay una sesión disponible.");
                    return;
                }
                filename = op.equals("upload") ? null : a.optString("name");
                String mime = filename == null ? "*/*" : "application/octet-stream";
                exportData = null;
                if (op.equals("export")) {
                    String type = a.optString("type"), encoded = a.optString("data");
                    if (!Arrays.asList("png", "webm", "bin").contains(type)
                            || encoded.isEmpty() || encoded.length() > 16 * 1024 * 1024
                            || (type.equals("bin") && encoded.length() > 344)) {
                        error(id, "Formato o tamaño de archivo no válido.");
                        return;
                    }
                    if (type.equals("png")) mime = "image/png";
                    if (type.equals("webm")) mime = "video/webm";
                    filename = "Cielo-" + System.currentTimeMillis() + "." + type;
                    exportData = encoded;
                }
                fileRequest = id;
                fileLink = link;
                Intent intent =
                        new Intent(
                                        filename == null
                                                ? Intent.ACTION_OPEN_DOCUMENT
                                                : Intent.ACTION_CREATE_DOCUMENT)
                                .addCategory(Intent.CATEGORY_OPENABLE)
                                .setType(mime);
                if (filename != null) intent.putExtra(Intent.EXTRA_TITLE, filename);
                try {
                    startActivityForResult(intent, 3);
                } catch (Exception e) {
                    fileLink = null;
                    exportData = null;
                    error(id, "No se encuentra el selector de archivos.");
                }
                return;
        }
        if (op.equals("route")) {
            int generation = page;
            routes.execute(() -> {
                Link candidate = null;
                boolean reachable = false;
                try {
                    String provider = a.getString("provider");
                    if ("gl".equals(provider) || "jet".equals(provider)) {
                        candidate = new Link(a.getString("host"), prefs, this::emit, "", provider, true);
                        reachable = candidate.reachable();
                    }
                } catch (Exception ignored) {
                    // A normal connection still reports the specific verification error.
                } finally {
                    if (candidate != null) candidate.close();
                }
                if (generation == page) reply(id, reachable);
            });
            return;
        }
        if (op.equals("disconnect") || op.equals("probe") || op.equals("forget"))
            passwords.cancel();
        worker.execute(
                () -> {
                    try {
                        if (op.equals("disconnect")) {
                            if (link != null) link.close();
                            link = null;
                            reply(id, true);
                            return;
                        }
                        if (op.equals("forget")) {
                            passwords.forget(Link.parseAddress(a.getString("host"), a.optString("provider", "gl")));
                            SessionActivity.forget(this, a.getString("host"));
                            reply(id, true);
                            return;
                        }
                        if (op.equals("probe")) {
                            if (link != null) link.close();
                            link = null;
                            link =
                                    new Link(
                                            a.getString("host"),
                                            prefs,
                                            this::emit,
                                            a.optString("pin", ""),
                                            a.optString("provider", "gl"),
                                            httpsOnly);
                            reply(id, link.probe(Boolean.TRUE.equals(a.opt("allowHttp"))));
                            return;
                        }
                        if (link == null) {
                            error(id, "Sesión cerrada.");
                            return;
                        }
                        if (op.equals("login") || op.equals("complete")) {
                            reply(id, passwords.login(link, a, op.equals("complete")));
                            return;
                        }
                        if (op.equals("credential")) {
                            reply(id, passwords.credential(link, a));
                            return;
                        }
                        reply(id, op.equals("gl") ? GlTools.command(link, a) : link.command(op, a));
                    } catch (Exception e) {
                        error(id, Link.reason(e));
                    }
                });
    }

    // No renderer-controlled URL, file path, channel or version crosses the bridge.
    private void updateApp(int id, String op) {
        try {
            if (op.equals("updateInfo") || op.equals("checkUpdate")) {
                String installed;
                try (InputStream in = getAssets().open("release.txt")) {
                    installed = PortableJson.read(in).trim();
                }
                if (op.equals("updateInfo")) {
                    reply(id, new JSONObject().put("installed", installed)
                            .put("channel", updates.channel()).put("target", "Android"));
                } else {
                    if (!foreground) throw new IllegalStateException();
                    updateRequest = id;
                    updates.check(id, installed);
                }
                return;
            }
            if (!foreground || !hasWindowFocus()) throw new IllegalStateException();
            if (op.equals("openStore") && updates.channel().equals("play")) {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(
                        "https://play.google.com/store/apps/details?id=" + getPackageName()));
                try { startActivity(intent.setPackage("com.android.vending")); }
                catch (ActivityNotFoundException absent) { startActivity(intent.setPackage(null)); }
                reply(id, new JSONObject());
            } else if (op.equals("downloadUpdate")) {
                updateRequest = id;
                updates.download(id);
            } else throw new IllegalStateException();
        } catch (Exception failed) {
            updateRequest = 0;
            error(id, "Operación no disponible.");
        }
    }

    // SAF grants apply only to the document chosen here. Backups and reports
    // work from the connection screen and never pass through a KVM Link.
    private static final class JsonPicker {
        final int id;
        final byte[] bytes;

        JsonPicker(int id, byte[] bytes) {
            this.id = id;
            this.bytes = bytes;
        }
    }

    private void pickJson(int id, boolean save, JSONObject request) {
        if (!foreground || !hasWindowFocus() || jsonPicker != null || webPicker != null || fileLink != null) {
            error(id, "El selector de archivos no está disponible.");
            return;
        }
        try {
            Intent picker = new Intent(save ? Intent.ACTION_CREATE_DOCUMENT : Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE);
            if (save) {
                String kind = request.optBoolean("report") ? "diagnostics" : "settings";
                picker.setType("application/json").putExtra(Intent.EXTRA_TITLE,
                        "Cielo-" + kind + "-" + System.currentTimeMillis() + ".json");
            } else {
                picker.setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES,
                        new String[]{"application/json", "text/plain", "application/octet-stream"});
            }
            jsonPicker = new JsonPicker(id, save ? PortableJson.encode(request.optString("text", "")) : null);
            startActivityForResult(picker, 7);
        } catch (IOException invalid) {
            error(id, "Formato o tamaño de archivo no válido.");
        } catch (RuntimeException unavailable) {
            jsonPicker = null;
            error(id, "No se encuentra el selector de archivos.");
        }
    }

    private void finishJson(int result, Uri uri) {
        final JsonPicker picker = jsonPicker;
        if (picker == null) return;
        if (result != RESULT_OK || uri == null || !"content".equals(uri.getScheme())) {
            jsonPicker = null;
            error(picker.id, "Selección cancelada.");
            return;
        }
        worker.execute(() -> {
            try {
                JSONObject response = new JSONObject();
                if (picker.bytes == null) {
                    try (InputStream input = getContentResolver().openInputStream(uri)) {
                        response.put("text", PortableJson.read(input));
                    }
                } else {
                    try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                        if (out == null) throw new IOException();
                        out.write(picker.bytes);
                    }
                    response.put("ok", true);
                }
                reply(picker.id, response);
            } catch (Exception e) {
                error(picker.id, "No se pudo leer o guardar el archivo JSON. El límite es 256 KiB.");
            } finally {
                runOnUiThread(() -> jsonPicker = null);
            }
        });
    }

    private void grantCaptureWhenFocused() {
        if (capture == null || !permissionReady || !foreground || !hasWindowFocus()) return;
        PermissionRequest request = capture;
        capture = null;
        permissionReady = false;
        if (visible && active && !destroyed && !rendererLost) request.grant(request.getResources());
        else request.deny();
    }

    @Override
    public void onRequestPermissionsResult(int r, String[] names, int[] grants) {
        super.onRequestPermissionsResult(r, names, grants);
        if (r == 4 && capture != null) {
            boolean ok = grants.length > 0 && active && visible;
            for (int g : grants) if (g != PackageManager.PERMISSION_GRANTED) ok = false;
            if (ok) {
                permissionReady = true;
                grantCaptureWhenFocused();
            } else {
                capture.deny();
                capture = null;
            }
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (updates.onActivityResult(request, result, data)) return;
        if (request == 7) {
            finishJson(result, data == null ? null : data.getData());
            return;
        }
        if (request == 6) {
            ValueCallback<Uri[]> callback = webPicker;
            boolean valid = active && link != null && link == webPickerLink && !rendererLost;
            webPicker = null;
            webPickerLink = null;
            Uri choice = data != null ? data.getData() : null;
            if (callback != null) callback.onReceiveValue(
                    valid && result == RESULT_OK && choice != null && "content".equals(choice.getScheme())
                            ? new Uri[] { choice } : null);
            return;
        }
        if (request != 3) return;
        final Link l = fileLink;
        fileLink = null;
        final int id = fileRequest;
        final String name = filename, encoded = exportData;
        exportData = null;
        final Uri uri = data == null ? null : data.getData();
        if (result != RESULT_OK
                || uri == null
                || !"content".equals(uri.getScheme())
                || l == null
                || l != link) {
            error(id, "Selección cancelada.");
            return;
        }
        worker.execute(
                () -> {
                    try {
                        if (encoded != null) {
                            byte[] bytes = Base64.getDecoder().decode(encoded);
                            if (name.endsWith(".bin") && bytes.length != 128 && bytes.length != 256)
                                throw new IOException("EDID");
                            try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                                if (out == null) throw new IOException();
                                out.write(bytes);
                            }
                            reply(id, new JSONObject().put("ok", true));
                            return;
                        }
                        reply(
                                id,
                                name == null
                                        ? l.upload(getContentResolver(), uri)
                                        : l.download(getContentResolver(), uri, name));
                    } catch (Exception ex) {
                        error(id, encoded != null ? "No se pudo guardar el archivo. Comprueba el formato y el espacio disponible." : Link.reason(ex));
                    }
                });
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (!foreground || !hasWindowFocus()) return super.dispatchKeyEvent(event);
        if (active && surface.getVisibility() == View.VISIBLE
                && (event.getKeyCode() == KeyEvent.KEYCODE_STYLUS_BUTTON_PRIMARY
                        || event.getKeyCode() == KeyEvent.KEYCODE_STYLUS_BUTTON_SECONDARY)
                && event.getAction() != KeyEvent.ACTION_MULTIPLE
                && surface.stylusKey(event.getAction() == KeyEvent.ACTION_DOWN)) return true;
        if (active
                && surface.getVisibility() == View.VISIBLE
                && event.isFromSource(InputDevice.SOURCE_KEYBOARD)
                && event.getDeviceId() != KeyCharacterMap.VIRTUAL_KEYBOARD
                && event.getAction() != KeyEvent.ACTION_MULTIPLE) {
            boolean live = surface.liveKeyboard();
            String code = live ? null : ExternalKeys.code(event.getKeyCode(), event.getScanCode());
            if (live || code != null) {
                // After a cold start or a DeX display move the activity can
                // own window focus before the user has touched the WebView.
                // Route physical input to that view before the client checks
                // document focus for a clipboard action.
                if (event.getAction() == KeyEvent.ACTION_DOWN && !web.hasFocus()) web.requestFocus();
                // Let the WebView handle local layout, repeats and IME
                // composition. Never also send the key as a USB position.
                if (live) return super.dispatchKeyEvent(event);
                if (event.getRepeatCount() == 0)
                    emit("physical", code, event.getAction() == KeyEvent.ACTION_DOWN);
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public void onBackPressed() {
        emit("back");
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) {
            scheduleDisplayCheck();
            grantCaptureWhenFocused();
        } else releaseControls();
    }

    @Override
    protected void onStop() {
        visible = false;
        passwords.cancel();
        if (capture != null) capture.deny();
        capture = null;
        suspendInput();
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        visible = false;
        passwords.cancel();
        destroyed = true;
        unregisterReceiver(screenOff);
        updates.onDestroy();
        jsonPicker = null;
        if (webPicker != null && !rendererLost) webPicker.onReceiveValue(null);
        webPicker = null;
        webPickerLink = null;
        root.removeCallbacks(recheck);
        deactivate();
        if (!rendererLost) {
            web.removeJavascriptInterface("CieloNative");
            web.destroy();
        }
        worker.execute(
                () -> {
                    if (link != null) link.close();
                });
        routes.shutdownNow();
        worker.shutdown();
        super.onDestroy();
    }
}
