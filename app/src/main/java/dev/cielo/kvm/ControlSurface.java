package dev.cielo.kvm;

import static android.view.MotionEvent.*;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.os.Build;
import android.view.HapticFeedbackConstants;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.PointerIcon;
import android.view.View;
import android.view.ViewConfiguration;

import java.util.Locale;

/**
 * Transparent overlay for a centered, object-fit:contain video. Only the video beneath is
 * transformed. Event coordinates remain in unscaled view pixels. Input type is determined per
 * event, including when a mouse is attached in DeX.
 */
public final class ControlSurface extends View {
    // Only expose these two capabilities, never device IDs, names or serials.
    // The page can query them on its bridge thread without inspecting the View.
    static final class DeviceFeatures {
        final boolean samsung = "samsung".equalsIgnoreCase(Build.MANUFACTURER);
        private final boolean declaredSPen;
        private volatile boolean observedStylus;

        DeviceFeatures(Context context) {
            declaredSPen = samsung
                    && context.getPackageManager().hasSystemFeature("com.sec.feature.spen_usp");
        }

        boolean hasSPen() {
            if (!samsung) return false;
            if (declaredSPen || observedStylus) return true;
            // Some One UI versions report only a stylus-capable input source.
            // Recheck for a pen attached after startup when settings reopen.
            for (int id : InputDevice.getDeviceIds()) {
                InputDevice input = InputDevice.getDevice(id);
                if (input != null && !input.isVirtual()
                        && input.supportsSource(InputDevice.SOURCE_STYLUS)) return true;
            }
            return false;
        }

        String json() {
            return "{\"samsung\":" + samsung + ",\"spen\":" + hasSPen() + "}";
        }
    }

    final DeviceFeatures features;

    public interface Sink {
        void move(int x, int y);

        void button(String name, boolean down);

        void wheel(int x, int y);

        void transform(float zoom, float offsetXPx, float offsetYPx);
    }

    private static final int BUTTONS = BUTTON_PRIMARY | BUTTON_SECONDARY | BUTTON_TERTIARY;
    private static final String[] NAMES = {"left", "right", "middle"};
    private static final int IDLE = 0, ONE = 1, TWO = 2, SCROLL = 3, PINCH = 4, PAN = 5, WAIT = 6;
    private final Sink sink;
    private final float dp, slop, doubleSlop;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private boolean trackpad, natural, penDown, penSide, mouseOutside;
    private float flipX, flipY, flipSize;
    private final PointerIcon hiddenCursor;
    private boolean liveKeyboard;
    private float liveX, liveY, liveWidth, liveHeight;

    public void setCameraControl(float x, float y, float size) {
        flipX = x;
        flipY = y;
        flipSize = size;
    }

    // The bar can collapse while its editor is still receiving DeX keystrokes.
    // Its bounds and the camera controls are in unzoomed surface pixels.
    void setLiveKeyboard(boolean enabled, float x, float y, float width, float height) {
        liveKeyboard = enabled;
        liveX = x;
        liveY = y;
        liveWidth = width;
        liveHeight = height;
    }

    boolean liveKeyboard() {
        return liveKeyboard;
    }

    private boolean inPageControl(MotionEvent e) {
        float x = e.getX(), y = e.getY();
        return (flipSize > 0 && x >= flipX && x < flipX + flipSize && y >= flipY && y < flipY + flipSize)
                || (liveKeyboard && x >= liveX && x < liveX + liveWidth && y >= liveY && y < liveY + liveHeight);
    }

    @Override
    public PointerIcon onResolvePointerIcon(MotionEvent e, int pointerIndex) {
        if (inPageControl(e)) return PointerIcon.getSystemIcon(getContext(), PointerIcon.TYPE_DEFAULT);
        return super.onResolvePointerIcon(e, pointerIndex);
    }

    private boolean penPending, penHover, penConsumed, penKeyDown, longPen = true;
    private float hoverX, hoverY;

    public void setLongPen(boolean enabled) {
        longPen = enabled;
    }

    private int videoW = 16, videoH = 9, buttons, gesture;
    private float zoom = 1, dx, dy, cursorX = .5f, cursorY = .5f;
    private float startX, startY, prevX, prevY, tapX, tapY, span, oldZoom, oldX, oldY;
    private float wheelX, wheelY;
    private long previousTap = -1, multiTime;
    private boolean moved, held, doubleTap, multiTap;
    private boolean queued;
    private final Runnable frame = this::flush;
    private final Runnable hold = this::longPress;

    public ControlSurface(Context context, Sink sink) {
        super(context);
        this.sink = sink;
        features = new DeviceFeatures(context);
        dp = getResources().getDisplayMetrics().density;
        ViewConfiguration config = ViewConfiguration.get(context);
        slop = config.getScaledTouchSlop();
        doubleSlop = config.getScaledDoubleTapSlop();
        setWillNotDraw(false);
        hiddenCursor = PointerIcon.getSystemIcon(context, PointerIcon.TYPE_NULL);
        setShowCursor(false);
    }

    public void setShowCursor(boolean enabled) {
        setPointerIcon(enabled ? null : hiddenCursor);
    }

    public void setVideoSize(int w, int h) {
        if (w > 0 && h > 0 && (w != videoW || h != videoH)) {
            releaseAll();
            videoW = w;
            videoH = h;
            resetZoom();
        }
    }

    public void setTrackpad(boolean enabled) {
        if (enabled != trackpad) {
            releaseAll();
            trackpad = enabled;
        }
    }

    public void setNaturalScroll(boolean enabled) {
        natural = enabled;
        wheelX = wheelY = 0;
    }

    public void resetZoom() {
        setTransform(1, 0, 0);
    }

    public void releaseAll() {
        removeCallbacks(hold);
        removeCallbacks(frame);
        queued = false;
        buttons(0);
        penDown = penSide = mouseOutside = false;
        penPending = penHover = penConsumed = penKeyDown = false;
        gesture = IDLE;
        previousTap = -1;
        wheelX = wheelY = 0;
        invalidate();
    }

    @Override
    protected void onDetachedFromWindow() {
        releaseAll();
        super.onDetachedFromWindow();
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (!focused) releaseAll();
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        super.onSizeChanged(w, h, oldW, oldH);
        if (oldW > 0 && oldH > 0) {
            releaseAll();
            resetZoom();
        }
    }

    private static float clamp(float n, float low, float high) {
        return Math.max(low, Math.min(n, high));
    }

    private float scale() {
        return zoom * Math.min((float) getWidth() / videoW, (float) getHeight() / videoH);
    }

    private float widthPx() {
        return videoW * scale();
    }

    private float heightPx() {
        return videoH * scale();
    }

    private float localX() {
        return getWidth() * .5f + dx + (cursorX - .5f) * widthPx();
    }

    private float localY() {
        return getHeight() * .5f + dy + (cursorY - .5f) * heightPx();
    }

    private void setTransform(float z, float x, float y) {
        zoom = z;
        float maxX = Math.max(0, (widthPx() - getWidth()) * .5f);
        float maxY = Math.max(0, (heightPx() - getHeight()) * .5f);
        dx = clamp(x, -maxX, maxX);
        dy = clamp(y, -maxY, maxY);
        sink.transform(zoom, dx, dy);
        invalidate();
    }

    // Ignore the matte for new clicks. An active drag can always reach the edge.
    private boolean absolute(float x, float y, boolean drag) {
        float w = widthPx(), h = heightPx();
        if (w < 1 || h < 1) return false;
        float a = x - (getWidth() - w) * .5f - dx, b = y - (getHeight() - h) * .5f - dy;
        if (!drag && (a < 0 || a >= w || b < 0 || b >= h)) return false;
        point(a / Math.max(w - 1, 1), b / Math.max(h - 1, 1));
        return true;
    }

    private void relative(float x, float y) {
        point(
                cursorX + x * 1.25f / Math.max(widthPx(), 1),
                cursorY + y * 1.25f / Math.max(heightPx(), 1));
        if (zoom > 1) {
            float px = localX(), py = localY();
            float sx = clamp(px, 0, getWidth()) - px, sy = clamp(py, 0, getHeight()) - py;
            if (sx != 0 || sy != 0) setTransform(zoom, dx + sx, dy + sy);
        }
    }

    private void point(float x, float y) {
        cursorX = clamp(x, 0, 1);
        cursorY = clamp(y, 0, 1);
        if (!queued) {
            queued = true;
            postOnAnimation(frame);
        }
        if (gesture == ONE && trackpad) invalidate();
    }

    private void flush() {
        if (!queued) return;
        queued = false;
        removeCallbacks(frame);
        sink.move(Math.round(cursorX * 65535) - 32768, Math.round(cursorY * 65535) - 32768);
    }

    private void buttons(int next) {
        next &= BUTTONS;
        if (buttons == next) return;
        flush(); // HID button events must follow the correct pointer position.
        int old = buttons;
        buttons = next;
        for (int i = 0; i < NAMES.length; i++)
            if (((old & ~next) & (1 << i)) != 0) sink.button(NAMES[i], false);
        for (int i = 0; i < NAMES.length; i++)
            if (((next & ~old) & (1 << i)) != 0) sink.button(NAMES[i], true);
    }

    private void click(int button) {
        buttons(button);
        buttons(0);
    }

    private void scroll(float x, float y) {
        wheelX += x;
        wheelY += y;
        int a = (int) wheelX, b = (int) wheelY;
        wheelX -= a;
        wheelY -= b;
        if (a != 0 || b != 0) {
            flush();
            sink.wheel(Math.max(-127, Math.min(127, a)), Math.max(-127, Math.min(127, b)));
        }
    }

    @Override
    public boolean onTouchEvent(MotionEvent e) {
        // Let Android dispatch this entire tap to the WebView below the HID overlay.
        int action = e.getActionMasked();
        if ((action == ACTION_DOWN || (features.samsung && action == 211)) && inPageControl(e)) {
            releaseAll();
            return false;
        }
        return route(e, true);
    }

    @Override
    public boolean onHoverEvent(MotionEvent e) {
        return route(e, false) || super.onHoverEvent(e);
    }

    @Override
    public boolean onGenericMotionEvent(MotionEvent e) {
        return route(e, false) || super.onGenericMotionEvent(e);
    }

    private boolean route(MotionEvent e, boolean touch) {
        int action = e.getActionMasked();
        if (action == ACTION_CANCEL) {
            releaseAll();
            return true;
        }
        if (!touch && buttons == 0 && !penDown && gesture == IDLE && inPageControl(e)) {
            penHover = penSide = penKeyDown = false;
            return action != ACTION_SCROLL; // A short viewport may need to scroll the bar.
        }
        for (int i = 0; i < e.getPointerCount(); i++) {
            int type = e.getToolType(i);
            if (type == TOOL_TYPE_STYLUS || type == TOOL_TYPE_ERASER) {
                features.observedStylus = true;
                pen(e, i, action);
                return true;
            }
        }
        if (e.isFromSource(InputDevice.SOURCE_MOUSE) || e.getToolType(0) == TOOL_TYPE_MOUSE) {
            mouse(e, action);
            return true;
        }
        if (!touch) return false;
        if (!penDown) fingers(e, action);
        return true;
    }

    private void mouse(MotionEvent e, int action) {
        // Real mice may send both DOWN/UP and BUTTON_PRESS/RELEASE. Use the
        // complete button mask, including chords, to avoid duplicate clicks.
        if (action == ACTION_HOVER_EXIT
                || action == ACTION_POINTER_UP
                || action == ACTION_POINTER_DOWN) return;
        if (gesture != IDLE || penDown) {
            if (action != ACTION_DOWN && action != ACTION_BUTTON_PRESS) return;
            releaseAll();
        }
        if (action == ACTION_DOWN || action == ACTION_BUTTON_PRESS) previousTap = -1;
        int mask = e.getButtonState() & BUTTONS;
        int change = e.getActionButton() & BUTTONS;
        if (action == ACTION_BUTTON_PRESS) mask |= change;
        if (action == ACTION_BUTTON_RELEASE) mask &= ~change;
        if (action == ACTION_UP) mask = 0;
        if (action == ACTION_DOWN && e.getButtonState() == 0) mask = BUTTON_PRIMARY;
        if (action == ACTION_MOVE && e.getButtonState() == 0) mask = buttons;
        if (mouseOutside) {
            if (mask == 0) mouseOutside = false;
            return;
        }
        if (!absolute(e.getX(), e.getY(), buttons != 0)) {
            if (mask != 0) mouseOutside = true;
            return;
        }
        if (action == ACTION_SCROLL) {
            float sign = natural ? -1 : 1;
            scroll(-sign * e.getAxisValue(AXIS_HSCROLL), sign * e.getAxisValue(AXIS_VSCROLL));
        } else if (action == ACTION_DOWN
                || action == ACTION_BUTTON_PRESS
                || action == ACTION_BUTTON_RELEASE
                || action == ACTION_UP
                || action == ACTION_MOVE) {
            // Wait for a fresh press after focus loss rather than restarting a drag.
            if (action != ACTION_MOVE || buttons != 0) buttons(mask);
        }
    }

    // Some devices deliver both a key and a motion event for one press.
    // Only accept the key while a tip is inside the remote viewport.
    public boolean stylusKey(boolean down) {
        if ((!penHover && !penDown) || !features.hasSPen()) return false;
        penKeyDown = down;
        penButton(down);
        return true;
    }

    private void penButton(boolean down) {
        if (down && penDown && penPending) {
            removeCallbacks(hold);
            penPending = false;
            buttons(BUTTON_SECONDARY);
        }
        if (!down && penSide && !penConsumed && penHover && !penDown
                && buttons == 0 && gesture == IDLE && absolute(hoverX, hoverY, false)) {
            click(BUTTON_SECONDARY);
        }
        if (!down) penConsumed = false;
        penSide = down;
    }

    private void pen(MotionEvent e, int index, int action) {
        final boolean spen = features.hasSPen();
        // Keep ordinary pens immediate and absolute, even in touchpad mode.
        final int mask = spen
                ? BUTTON_STYLUS_PRIMARY | BUTTON_STYLUS_SECONDARY | BUTTON_SECONDARY
                : BUTTON_SECONDARY;
        boolean side = (e.getButtonState() & mask) != 0;
        if (spen) {
            // Legacy Samsung side-button contact codes.
            switch (action) {
                case 211: action = ACTION_DOWN; side = true; break;
                case 212: action = ACTION_UP; break;
                case 213: action = ACTION_MOVE; side = true; break;
                case 214: releaseAll(); return;
            }
        }
        if ((action == ACTION_POINTER_UP || action == ACTION_POINTER_DOWN)
                && index != e.getActionIndex()) return;
        float x = e.getX(index), y = e.getY(index);
        if (action == ACTION_HOVER_EXIT) {
            penHover = penSide = penKeyDown = false;
            return;
        }
        if (action == ACTION_BUTTON_PRESS || action == ACTION_BUTTON_RELEASE) {
            if ((e.getActionButton() & mask) == 0 && !side && !penSide) return;
            if (!penDown && gesture == IDLE && buttons == 0) {
                hoverX = x;
                hoverY = y;
                penHover = absolute(x, y, false);
            }
            if (action == ACTION_BUTTON_RELEASE) penKeyDown = false;
            penButton(action == ACTION_BUTTON_PRESS);
            return;
        }
        if (action == ACTION_DOWN || action == ACTION_POINTER_DOWN) {
            boolean secondary = side || penSide;
            releaseAll();
            penDown = true;
            startX = x;
            startY = y;
            if (!absolute(x, y, false)) return;
            if (secondary || !spen || !longPen)
                buttons(secondary ? BUTTON_SECONDARY : BUTTON_PRIMARY);
            else {
                // Delay left-down until release or drag, so a hold never sends a stray click.
                penPending = true;
                postDelayed(hold, ViewConfiguration.getLongPressTimeout());
            }
        } else if (action == ACTION_UP || action == ACTION_POINTER_UP) {
            removeCallbacks(hold);
            if (penPending) click(BUTTON_PRIMARY);
            if (penDown && buttons != 0) {
                absolute(x, y, true);
                buttons(0);
            }
            penConsumed = side || penSide;
            penPending = penDown = penSide = penKeyDown = false;
        } else if (action == ACTION_MOVE && penDown) {
            if (penPending && (side || Math.hypot(x - startX, y - startY) > slop)) {
                penPending = false;
                removeCallbacks(hold);
                buttons(side ? BUTTON_SECONDARY : BUTTON_PRIMARY);
            }
            if (buttons != 0) absolute(x, y, true);
        } else if ((action == ACTION_HOVER_MOVE || action == ACTION_HOVER_ENTER)
                && gesture == IDLE && !penDown && buttons == 0) {
            hoverX = x;
            hoverY = y;
            penHover = absolute(x, y, false);
            penButton(side || penKeyDown);
        }
    }

    private void longPress() {
        if (penDown && penPending) {
            penPending = false;
            performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
            click(BUTTON_SECONDARY);
            return;
        }
        if (gesture != ONE || moved || held) return;
        held = true;
        performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
        if (doubleTap) buttons(BUTTON_PRIMARY);
        else click(BUTTON_SECONDARY);
    }

    private void fingers(MotionEvent e, int action) {
        float x = e.getX(), y = e.getY();
        if (action == ACTION_DOWN) {
            if (gesture != IDLE || buttons != 0) releaseAll();
            startX = prevX = x;
            startY = prevY = y;
            gesture = ONE;
            if (trackpad) point(cursorX, cursorY);
            else if (!absolute(x, y, false)) gesture = WAIT;
            moved = held = false;
            doubleTap =
                    previousTap >= 0
                            && e.getEventTime() - previousTap
                                    <= ViewConfiguration.getDoubleTapTimeout()
                            && Math.hypot(x - tapX, y - tapY) < doubleSlop;
            previousTap = -1;
            if (gesture == ONE) postDelayed(hold, ViewConfiguration.getLongPressTimeout());
            invalidate();
        } else if (action == ACTION_POINTER_DOWN) {
            boolean canTap = (gesture == ONE && !moved && !held);
            removeCallbacks(hold);
            buttons(0);
            gesture = e.getPointerCount() == 2 ? TWO : PAN;
            multiTap = canTap;
            multiTime = e.getEventTime();
            startX = prevX = center(e, true);
            startY = prevY = center(e, false);
            span = distance(e);
            oldZoom = zoom;
            oldX = dx;
            oldY = dy;
            wheelX = wheelY = 0;
            invalidate();
        } else if (action == ACTION_POINTER_UP) {
            if (gesture == TWO
                    && multiTap
                    && e.getEventTime() - multiTime <= ViewConfiguration.getDoubleTapTimeout()
                    && Math.abs(distance(e) - span) < slop * 2
                    && Math.hypot(center(e, true) - startX, center(e, false) - startY) < slop
                    && (trackpad || absolute(startX, startY, false))) click(BUTTON_SECONDARY);
            gesture = WAIT; // A remaining finger cannot accidentally click or drag.
            wheelX = wheelY = 0;
            invalidate();
        } else if (action == ACTION_MOVE) {
            if (gesture == ONE && e.getPointerCount() == 1) {
                if (!moved && Math.hypot(x - startX, y - startY) > slop) {
                    moved = true;
                    removeCallbacks(hold);
                    if (doubleTap) buttons(BUTTON_PRIMARY);
                }
                if (moved) {
                    if (trackpad) relative(x - prevX, y - prevY);
                    else absolute(x, y, true);
                    prevX = x;
                    prevY = y;
                }
            } else if (gesture >= TWO && gesture <= PAN && e.getPointerCount() >= 2) {
                multiMove(e);
            }
        } else if (action == ACTION_UP) {
            removeCallbacks(hold);
            if (gesture == ONE && !moved && !held && Math.hypot(x - startX, y - startY) <= slop) {
                click(BUTTON_PRIMARY);
                previousTap = e.getEventTime();
                tapX = x;
                tapY = y;
            }
            buttons(0);
            gesture = IDLE;
            invalidate();
        }
    }

    private static float center(MotionEvent e, boolean x) {
        float sum = 0;
        for (int i = 0; i < e.getPointerCount(); i++) sum += x ? e.getX(i) : e.getY(i);
        return sum / e.getPointerCount();
    }

    private static float distance(MotionEvent e) {
        return Math.max(1f, (float) Math.hypot(e.getX(0) - e.getX(1), e.getY(0) - e.getY(1)));
    }

    private void multiMove(MotionEvent e) {
        float x = center(e, true), y = center(e, false);
        if (gesture == TWO) {
            float stretch = Math.abs(distance(e) - span);
            double travel = Math.hypot(x - startX, y - startY);
            if (stretch > slop * 1.5f && stretch > travel) gesture = PINCH;
            else if (travel > slop) {
                gesture = SCROLL;
                if (!trackpad) absolute(startX, startY, true);
            } else return;
        }
        if (gesture == PINCH || gesture == PAN) {
            // Keep the original video point under the centroid while scaling.
            float z = gesture == PAN ? oldZoom : clamp(oldZoom * distance(e) / span, 1, 5);
            float cx = getWidth() * .5f, cy = getHeight() * .5f;
            setTransform(
                    z,
                    x - cx - (startX - cx - oldX) * z / oldZoom,
                    y - cy - (startY - cy - oldY) * z / oldZoom);
        } else if (gesture == SCROLL) {
            scroll((x - prevX) / (25 * dp), (y - prevY) / (25 * dp));
        }
        prevX = x;
        prevY = y;
    }

    @Override
    protected void onDraw(Canvas c) {
        super.onDraw(c);
        if (gesture == ONE && trackpad) {
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(4 * dp);
            paint.setColor(0x82090d14);
            c.drawCircle(localX(), localY(), 11 * dp, paint);
            paint.setStrokeWidth(1.75f * dp);
            paint.setColor(0xff77e3cd);
            c.drawCircle(localX(), localY(), 11 * dp, paint);
        } else if (gesture == PAN || gesture == PINCH) {
            float x = getWidth() * .5f;
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(0xdc111722);
            c.drawRoundRect(x - 35 * dp, 16 * dp, x + 35 * dp, 48 * dp, 16 * dp, 16 * dp, paint);
            paint.setTextAlign(Paint.Align.CENTER);
            paint.setColor(0xffffffff);
            paint.setTextSize(14 * dp);
            c.drawText(String.format(Locale.ROOT, "%.1f×", zoom), x, 37 * dp, paint);
        }
    }
}
