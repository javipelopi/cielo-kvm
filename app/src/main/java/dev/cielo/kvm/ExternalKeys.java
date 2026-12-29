package dev.cielo.kvm;

import static android.view.KeyEvent.*;

/** Convert physical keys to USB positions before the browser consumes navigation shortcuts. */
final class ExternalKeys {
    static String code(int key, int scan) {
        if (key >= KEYCODE_A && key <= KEYCODE_Z) return "Key" + (char) ('A' + key - KEYCODE_A);
        if (key >= KEYCODE_0 && key <= KEYCODE_9) return "Digit" + (key - KEYCODE_0);
        if (key >= KEYCODE_F1 && key <= KEYCODE_F12) return "F" + (key - KEYCODE_F1 + 1);
        if (key >= KEYCODE_NUMPAD_0 && key <= KEYCODE_NUMPAD_9)
            return "Numpad" + (key - KEYCODE_NUMPAD_0);
        if (scan == 86) return "IntlBackslash";
        switch (key) {
            case KEYCODE_SPACE:
                return "Space";
            case KEYCODE_CTRL_LEFT:
                return "ControlLeft";
            case KEYCODE_CTRL_RIGHT:
                return "ControlRight";
            case KEYCODE_ALT_LEFT:
                return "AltLeft";
            case KEYCODE_ALT_RIGHT:
                return "AltRight";
            case KEYCODE_SHIFT_LEFT:
                return "ShiftLeft";
            case KEYCODE_SHIFT_RIGHT:
                return "ShiftRight";
            case KEYCODE_META_LEFT:
                return "MetaLeft";
            case KEYCODE_META_RIGHT:
                return "MetaRight";
            case KEYCODE_TAB:
                return "Tab";
            case KEYCODE_ENTER:
                return "Enter";
            case KEYCODE_DEL:
                return "Backspace";
            case KEYCODE_FORWARD_DEL:
                return "Delete";
            case KEYCODE_ESCAPE:
                return "Escape";
            case KEYCODE_CAPS_LOCK:
                return "CapsLock";
            case KEYCODE_GRAVE:
                return "Backquote";
            case KEYCODE_MINUS:
                return "Minus";
            case KEYCODE_EQUALS:
                return "Equal";
            case KEYCODE_LEFT_BRACKET:
                return "BracketLeft";
            case KEYCODE_RIGHT_BRACKET:
                return "BracketRight";
            case KEYCODE_BACKSLASH:
                return "Backslash";
            case KEYCODE_SEMICOLON:
                return "Semicolon";
            case KEYCODE_APOSTROPHE:
                return "Quote";
            case KEYCODE_COMMA:
                return "Comma";
            case KEYCODE_PERIOD:
                return "Period";
            case KEYCODE_SLASH:
                return "Slash";
            case KEYCODE_DPAD_LEFT:
                return "ArrowLeft";
            case KEYCODE_DPAD_RIGHT:
                return "ArrowRight";
            case KEYCODE_DPAD_UP:
                return "ArrowUp";
            case KEYCODE_DPAD_DOWN:
                return "ArrowDown";
            case KEYCODE_PAGE_UP:
                return "PageUp";
            case KEYCODE_PAGE_DOWN:
                return "PageDown";
            case KEYCODE_MOVE_END:
                return "End";
            case KEYCODE_MOVE_HOME:
                return "Home";
            case KEYCODE_INSERT:
                return "Insert";
            case KEYCODE_NUMPAD_ENTER:
                return "NumpadEnter";
            case KEYCODE_NUMPAD_SUBTRACT:
                return "NumpadSubtract";
            case KEYCODE_NUMPAD_ADD:
                return "NumpadAdd";
            case KEYCODE_NUMPAD_MULTIPLY:
                return "NumpadMultiply";
            case KEYCODE_NUMPAD_DIVIDE:
                return "NumpadDivide";
            case KEYCODE_NUMPAD_DOT:
                return "NumpadDecimal";
            default:
                return null;
        }
    }
}
