package dev.cielo.kvm.smoke;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Bundle;
import android.os.Handler;
import android.os.SystemClock;
import android.text.InputType;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.webkit.WebView;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;

/** Test APK only. Exercise the installed app through the real Android WebView and input bridge. */
public final class Smoke extends Instrumentation {
    private Activity activity;
    private String phase;

    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        phase = arguments == null ? "" : arguments.getString("phase", "");
        start();
    }

    private View find(View root, String type) {
        if (type.equals("WebView") && root instanceof WebView) return root;
        if (root.getClass().getSimpleName().equals(type)) return root;
        if (root instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) root;
            for (int i = 0; i < group.getChildCount(); i++) {
                View found = find(group.getChildAt(i), type);
                if (found != null) return found;
            }
        }
        return null;
    }

    private boolean check(String expression) throws InterruptedException {
        ArrayBlockingQueue<String> response = new ArrayBlockingQueue<>(1);
        runOnMainSync(() -> {
            WebView web = (WebView) find(activity.getWindow().getDecorView(), "WebView");
            if (web == null) {
                response.offer("false");
                return;
            }
            web.evaluateJavascript("(() => { try { return !!(" + expression
                    + "); } catch (error) { return false; } })()", value -> response.offer(String.valueOf(value)));
        });
        return "true".equals(response.poll(5, TimeUnit.SECONDS));
    }

    private void await(String stage, String expression) throws InterruptedException {
        long deadline = SystemClock.elapsedRealtime() + 30000;
        do {
            if (check(expression)) {
                Bundle progress = new Bundle();
                progress.putString("passed", stage);
                sendStatus(1, progress);
                return;
            }
            Thread.sleep(200);
        } while (SystemClock.elapsedRealtime() < deadline);
        throw new AssertionError("Timed out at " + stage);
    }

    private void click(String id) throws InterruptedException {
        if (!check("($('" + id + "').click(), true)")) throw new AssertionError("Cannot click " + id);
    }

    private void keyEvent(long now, int action, int key) {
        // WebView derives KeyboardEvent.code from the hardware scan code.
        int scan = key == KeyEvent.KEYCODE_Y ? 21 : 0;
        activity.dispatchKeyEvent(new KeyEvent(now, now, action, key, 0, 0, 1, scan, 0,
                InputDevice.SOURCE_KEYBOARD));
    }

    private void pressKeys(int... chord) throws InterruptedException {
        // Wait for the native input surface. A visible WebView alone does not prove
        // that the JS-to-Android layout message arrived after entering practice.
        long deadline = SystemClock.elapsedRealtime() + 15000;
        while (SystemClock.elapsedRealtime() < deadline) {
            boolean[] dispatched = {false};
            runOnMainSync(() -> {
                View surface = find(activity.getWindow().getDecorView(), "ControlSurface");
                if (!activity.hasWindowFocus() || surface == null || !surface.isShown()
                        || surface.getWidth() <= 1 || surface.getHeight() <= 1) return;
                long now = SystemClock.uptimeMillis();
                for (int key : chord) keyEvent(now, KeyEvent.ACTION_DOWN, key);
                for (int i = chord.length - 1; i >= 0; --i)
                    keyEvent(now, KeyEvent.ACTION_UP, chord[i]);
                dispatched[0] = true;
            });
            if (dispatched[0]) return;
            Thread.sleep(200);
        }
        throw new AssertionError("Native control surface did not become usable");
    }

    private InputConnection liveEditor() throws InterruptedException {
        // Chromium can report DOM focus before its native editor is ready.
        long deadline = SystemClock.elapsedRealtime() + 15000;
        InputConnection[] editor = new InputConnection[1];
        do {
            runOnMainSync(() -> {
                WebView web = (WebView) find(activity.getWindow().getDecorView(), "WebView");
                if (web != null && web.hasWindowFocus() && web.hasFocus()) {
                    EditorInfo info = new EditorInfo();
                    InputConnection input = web.onCreateInputConnection(info);
                    if ((info.inputType & InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS) != 0
                            && (info.inputType & InputType.TYPE_TEXT_FLAG_AUTO_CORRECT) == 0)
                        editor[0] = input;
                }
            });
            if (editor[0] != null) return editor[0];
            Thread.sleep(200);
        } while (SystemClock.elapsedRealtime() < deadline);
        throw new AssertionError("No live WebView input connection");
    }

    private void imeEdit(InputConnection editor, Predicate<InputConnection> action) throws Exception {
        // WebView can request a dedicated input thread. Never wait for it on the UI thread.
        FutureTask<Boolean> result = new FutureTask<>(() -> action.test(editor));
        runOnMainSync(() -> {
            Handler handler = editor.getHandler();
            if (handler == null) result.run();
            else if (!handler.post(result)) result.cancel(false);
        });
        if (!result.get(5, TimeUnit.SECONDS)) throw new AssertionError("WebView rejected IME edit");
    }

    private void liveKeyboard() throws Exception {
        // The AVD keyboard is QWERTY. A German target must receive KeyZ for
        // local 'y' only in live mode. Use the actual WebView and HID preview.
        if (!check("(window.smokeLayout=activeLayout(), setLayout('DE'), true)"))
            throw new AssertionError("Cannot select QWERTZ");
        click("liveToggle");
        await("live keyboard editor", "!$('liveBar').hidden && $('liveInput').isConnected");
        if (!check("($('liveInput').focus(), true)"))
            throw new AssertionError("Cannot focus the live keyboard");
        await("live keyboard focus", "document.activeElement===$('liveInput') && document.hasFocus()");
        pressKeys(KeyEvent.KEYCODE_Y);
        await("DeX live keyboard translates QWERTY to QWERTZ", "$('lastKey').textContent === 'Z'");

        // A blocked character keeps three graphemes pending regardless of device speed.
        // Soft keyboards can delete surrounding text without a Backspace key event.
        InputConnection editor = liveEditor();
        imeEdit(editor, ic -> ic.commitText("🎈ab", 1));
        await("three pending characters from Android IME", "!$('liveAlert').hidden"
                + " && $('livePending').textContent === '🎈ab' && $('lastKey').textContent === 'Z'");
        imeEdit(editor, ic -> ic.deleteSurroundingText(1, 0));
        await("IME delete removes exactly one pending character", "!$('liveAlert').hidden"
                + " && $('livePending').textContent === '🎈a' && $('lastKey').textContent === 'Z'");
        imeEdit(editor, ic -> ic.deleteSurroundingTextInCodePoints(1, 0));
        await("IME code point delete removes exactly one pending character", "!$('liveAlert').hidden"
                + " && $('livePending').textContent === '🎈' && $('lastKey').textContent === 'Z'");
        click("liveCancel");
        await("pending IME edits discarded locally", "!LiveKeyboard.busy"
                + " && !$('livePending').textContent && $('lastKey').textContent === 'Z'");

        click("liveDirect");
        await("live keyboard closed", "$('liveBar').hidden");
        pressKeys(KeyEvent.KEYCODE_Y);
        await("direct keyboard still sends physical positions", "$('lastKey').textContent === 'Y'");
        if (!check("(setLayout(window.smokeLayout), true)"))
            throw new AssertionError("Cannot restore keyboard layout");
    }

    private void assistant() throws InterruptedException {
        await("testing assistant entry", "$('testAssistant')?.offsetWidth > 0");
        click("testAssistant");
        await("testing assistant checklist", "activeView === 'testAssistant' && $('testList')?.childElementCount > 0"
                + " && !!$('testReview')");
        click("close");
        await("assistant dismissed", "$('shade').hidden");
    }

    private void updates() throws Exception {
        // The AVD runs a disposable, locally signed copy of the release. Exercise
        // Android's archive parser and install identity, then the real web bridge.
        PackageManager pm = activity.getPackageManager();
        String app = activity.getPackageName();
        PackageInfo apk = pm.getPackageArchiveInfo(activity.getApplicationInfo().sourceDir,
                PackageManager.GET_SIGNING_CERTIFICATES);
        if (apk == null || !app.equals(apk.packageName) || apk.signingInfo == null
                || apk.getLongVersionCode() != pm.getPackageInfo(app, 0).getLongVersionCode())
            throw new AssertionError("Android did not identify the installed APK");
        Signature[] signers = apk.signingInfo.getApkContentsSigners();
        if (signers.length != 1 || !pm.hasSigningCertificate(app, signers[0].toByteArray(),
                PackageManager.CERT_INPUT_RAW_X509))
            throw new AssertionError("Installed and archived certificates differ");
        if (!check("(request('updateInfo').then(info => window.smokeUpdates = info), true)"))
            throw new AssertionError("Cannot query update channel");
        await("local signing key keeps this install managed", "window.smokeUpdates?.channel === 'managed'"
                + " && smokeUpdates.target === 'Android' && smokeUpdates.installed.split('-')[0] === Journey.version");
        for (String op : new String[]{"checkUpdate", "downloadUpdate"}) {
            if (!check("(request('" + op + "').catch(() => window.refusedUpdate = '" + op + "'), true)"))
                throw new AssertionError("Cannot test " + op);
            await("managed copy rejects " + op, "window.refusedUpdate === '" + op + "'");
        }
    }

    // Load the packaged worker through WebView's real asset handler. Synthetic
    // pixels exercise the models without reading the screen or clipboard.
    private void offlineRecognition() throws InterruptedException {
        if (!check("(() => {"
                + "const c=document.createElement('canvas'); c.width=500; c.height=160;"
                + "const ctx=c.getContext('2d'); ctx.fillStyle='white'; ctx.fillRect(0,0,500,160);"
                + "ctx.fillStyle='black'; ctx.font='40px sans-serif';"
                + "ctx.fillText('Hello World',30,58); ctx.fillText('España mañana',30,122);"
                + "const image=recognitionImage(c,{x:0,y:0,w:c.width,h:c.height});"
                + "const worker=new Worker('ocr-worker.js');"
                + "worker.onmessage=({data})=>{worker.terminate();"
                + "window.smokeOCR=data.words?.length>=3 && data.words.every(w=>w.w>0 && w.h>0 && w.chars.length)"
                + " && data.words.some(w=>w.text.includes('ñ'));};"
                + "worker.postMessage(image,[image.pixels.buffer]); return true;})()"))
            throw new AssertionError("Cannot start offline recognition");
        await("packaged multilingual OCR and word positions", "window.smokeOCR");
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        try {
            Intent launch = new Intent(Intent.ACTION_MAIN)
                    .setClassName("dev.cielo.kvm.client", "dev.cielo.kvm.MainActivity")
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity = startActivitySync(launch);
            await("home and native features", "document.readyState === 'complete' && $('hub').offsetWidth > 0"
                    + " && !$('practice') && $('join').offsetWidth > 0 && deviceFeatures().multiSession");
            if ("seed".equals(phase)) {
                await("0.8.3 Final", "Journey.version === '0.8.3'");
                // Use the old app's real profile and settings writers on a disposable AVD.
                if (!check("(() => {"
                        + "saveItem('lab.invalid','gl','admin','Upgrade lab',false);"
                        + "save('opts',{...opts,winLayout:'CH-FR'});"
                        + "save('custom.shortcuts',[['Example','Ctrl K','ControlLeft KeyK']]);"
                        + "save('pointer.gl.lab.invalid@mac.1920x1080',{active:'Desk',"
                        + "items:[{name:'Desk',fit:[{scale:1,offset:.01},{scale:1,offset:0}]}]});"
                        + "return savedList()[0].name==='Upgrade lab'; })()"))
                    throw new AssertionError("Could not prepare upgrade fixture");
                // Give the WebView storage backend time to commit before process replacement.
                Thread.sleep(2000);
                result.putString("cielo", "PASS");
                finish(Activity.RESULT_OK, result);
                return;
            }
            await("WebAssembly core", "CieloCore.cielo_abi?.() === 1 && !document.body.inert");
            updates();
            offlineRecognition();
            if ("upgrade".equals(phase)) {
                await("0.8.3 profiles, keyboard and pointer calibration after update",
                        "Journey.version==='0.9.0' && opts.winLayout==='CH-FR'"
                        + " && savedList()[0].name==='Upgrade lab' && savedList()[0].host==='lab.invalid'"
                        + " && get('custom.shortcuts')[0][2]==='ControlLeft KeyK'"
                        + " && readAlignments('pointer.gl.lab.invalid@mac.1920x1080').items[0].fit[0].offset===.01");
            }
            await("native EDID display dimensions", "(() => {"
                    + "const {width,height}=JSON.parse(CieloNative.displayPixels()), size=clientPixels();"
                    + "return width>0 && height>0 && size.width===Math.max(width,height)"
                    + " && size.height===Math.min(width,height); })()");
            click("hub");
            assistant();
            click("hub");
            click("testAssistant");
            click("testNext");
            click("testTry");
            await("offline practice", "online && demo && $('pad').offsetHeight > 0");
            pressKeys(KeyEvent.KEYCODE_A);
            await("physical key reaches practice", "$('lastKey').textContent === 'A'");
            await("focused page after keyboard input", "document.hasFocus() && !document.hidden");
            // Use the same external keyboard dispatch path as DeX. Practice
            // opens previews without accessing the system clipboard or video.
            pressKeys(KeyEvent.KEYCODE_CTRL_LEFT, KeyEvent.KEYCODE_ALT_LEFT, KeyEvent.KEYCODE_V);
            await("external keyboard paste preview", "activeView==='text' && $('textDraft')?.value==='' && !$('pasteLocal')");
            click("close");
            pressKeys(KeyEvent.KEYCODE_CTRL_LEFT, KeyEvent.KEYCODE_ALT_LEFT, KeyEvent.KEYCODE_C);
            await("external keyboard OCR preview", "activeView==='local-ocr' && !$('ocrPreview')");
            click("close");
            await("shortcut launcher in portrait", "$('quickLaunch').dataset.i==='bolt' && $('quickLaunch').offsetWidth>=32 && $('t-keyboard').offsetWidth>0");
            click("quickLaunch");
            await("clipboard and remote shortcuts", "activeView==='quickLaunch' && $('shortcutPaste').offsetWidth>=32 && $('shortcutCopy').offsetWidth>=32 && $('remoteFavorites')?.childElementCount>0 && $('keys').hidden");
            click("close");
            click("t-keyboard");
            await("keyboard clipboard buttons", "$('keyPaste').offsetWidth>=24 && $('keyCopy').offsetWidth>=24");
            liveKeyboard();
            if (check("!$('keys').hidden")) click("dismissKeys");
            runOnMainSync(() -> activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE));
            await("landscape session", "innerWidth > innerHeight && online && demo && $('screen').offsetHeight > 0");
            runOnMainSync(() -> activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT));
            await("portrait session", "innerHeight > innerWidth && online && demo && $('screen').offsetHeight > 0");
            click("t-sliders");
            assistant();
            click("exit");
            await("disconnected", "!online && !demo && $('home').offsetWidth > 0 && $('session').hidden");
            result.putString("cielo", "PASS");
            finish(Activity.RESULT_OK, result);
        } catch (Throwable error) {
            result.putString("failure", error.toString());
            finish(Activity.RESULT_CANCELED, result);
        }
    }
}
