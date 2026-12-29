/* Cielo • Physical HID positions with legends for Mac and Windows.
 * Select the same input source on the remote machine. The KVM is a physical
 * keyboard to the host: changing legends here does not change OS settings.
 */
(function (host) {
  "use strict";
  const tr = globalThis.tr || (text => text);
  const isModifier = (key) => /^(Shift|Control|Alt|Meta)(Left|Right)$/.test(key);
  const valid = (key) => typeof key === "string" && /^[a-zA-Z][a-zA-Z0-9]{0,31}$/.test(key);

  // Keyboard positions in USB order. The ISO extra key is beside left Shift.
  const marks = [
    "Backquote",
    "Minus",
    "Equal",
    "BracketLeft",
    "BracketRight",
    "Semicolon",
    "Quote",
    "Backslash",
    "IntlBackslash",
    "Comma",
    "Period",
    "Slash",
  ];
  const digits = "1234567890";
  const layouts = {
    ES: {
      plain: ["º", "'", "¡", "\u0060", "+", "ñ", "´", "ç", "<", ",", ".", "-"],
      upper: ["ª", "?", "¿", "^", "*", "Ñ", "¨", "Ç", ">", ";", ":", "_"],
      numbers: '!"·$%&/()=',
      option: {
        Digit1: "|",
        Digit2: "@",
        Digit3: "#",
        Backquote: "\\",
        BracketLeft: "[",
        BracketRight: "]",
        Semicolon: "~",
        Quote: "{",
        Backslash: "}",
        KeyE: "€",
      },
    },
    CH: {
      plain: ["§", "'", "^", "ü", "¨", "ö", "ä", "$", "<", ",", ".", "-"],
      upper: ["°", "?", "\u0060", "è", "!", "é", "à", "£", ">", ";", ":", "_"],
      numbers: '+"*ç%&/()=',
      option: {
        Digit3: "#",
        Digit5: "[",
        Digit6: "]",
        Digit7: "|",
        Digit8: "{",
        Digit9: "}",
        KeyG: "@",
        KeyE: "€",
        KeyN: "~",
      },
    },
    US: {
      plain: ["\u0060", "-", "=", "[", "]", ";", "'", "\\", "", ",", ".", "/"],
      upper: ["~", "_", "+", "{", "}", ":", '"', "|", "", "<", ">", "?"],
      numbers: "!@#$%^&*()",
      option: { Digit3: "£", KeyE: "´", KeyN: "~", KeyU: "¨" },
    },
  };

  class Keys {
    constructor(hid) {
      this.hid = hid;
      this.held = new Set();
      this.latched = new Set();
      this.onChange = null;
      hid.onReset = () => this.reset();
    }

    active(code) {
      return this.held.has(code) || this.latched.has(code);
    }
    changed() {
      if (typeof this.onChange === "function") this.onChange();
    }

    reset() {
      const changed = this.held.size || this.latched.size;
      this.held.clear();
      this.latched.clear();
      if (changed) this.changed();
    }

    releaseAll() {
      this.hid.releaseAll();
      this.reset();
    }

    clearLatches() {
      if (!this.latched.size) return;
      const keys = Array.from(this.latched).reverse();
      this.latched.clear();
      for (const key of keys) if (!this.held.has(key)) this.hid.key(key, false);
      this.changed();
    }

    physical(code, down) {
      if (!valid(code)) return false;
      if (this.held.has(code) === !!down) return true;
      if (down) {
        if (!this.latched.has(code) && this.hid.key(code, true) === false) return false;
        this.held.add(code);
      } else {
        this.held.delete(code);
        if (!this.latched.has(code)) this.hid.key(code, false);
        if (!isModifier(code)) this.clearLatches();
      }
      if (isModifier(code)) this.changed();
      return true;
    }

    tap(code) {
      if (!valid(code)) return false;
      if (!isModifier(code)) return this.chord([code]);
      if (this.latched.has(code)) {
        this.latched.delete(code);
        if (!this.held.has(code)) this.hid.key(code, false);
      } else {
        if (!this.held.has(code) && this.hid.key(code, true) === false) return false;
        this.latched.add(code);
      }
      this.changed();
      return true;
    }

    combo(codes) {
      if (!Array.isArray(codes) || !codes.length || !codes.every(valid)) return false;
      // A preset shortcut is explicit. Remove unrelated sticky modifiers first.
      if (Array.from(this.latched).some((code) => !codes.includes(code))) this.clearLatches();
      return this.chord(codes);
    }

    chord(codes) {
      const pressed = [];
      let ok = true;
      try {
        for (const code of new Set(codes)) {
          if (this.active(code)) continue;
          if (this.hid.key(code, true) === false) {
            ok = false;
            break;
          }
          pressed.push(code);
        }
      } finally {
        for (const code of pressed.reverse()) if (this.hid.key(code, false) === false) ok = false;
        this.clearLatches();
      }
      return ok;
    }

    layout(name, windows = false) {
      const profile = name === "CH" || name === "US" ? layouts[name] : layouts.ES;
      const iso = profile !== layouts.US;
      const shift = this.active("ShiftLeft") || this.active("ShiftRight");
      const option = !shift && ((!windows && this.active("AltLeft")) || this.active("AltRight"));
      const hints = !windows ? profile.option : name === "US" ? {} : name === "CH"
        ? { Digit2:"@", Digit3:"#", Digit7:"|", KeyE:"€", BracketLeft:"[",
            BracketRight:"]", Quote:"{", Backslash:"}", Equal:"~", IntlBackslash:"\\" }
        : { ...profile.option, Digit4:"~", Semicolon:"" };
      const mark = (index) => key(marks[index], (shift ? profile.upper : profile.plain)[index]);
      function key(code, legend, width = 1) {
        return [code, (option && hints[code]) || legend, width];
      }
      const letters = (row) =>
        Array.from(row, (position) => {
          let label = position;
          if (profile === layouts.CH && (position === "Y" || position === "Z"))
            label = position === "Y" ? "Z" : "Y";
          return key("Key" + position, shift ? label : label.toLowerCase());
        });

      return [
        [
          mark(0),
          ...Array.from(digits, (n, i) => key("Digit" + n, shift ? profile.numbers[i] : n)),
          mark(1),
          mark(2),
          key("Backspace", "⌫", 1.55),
        ],
        [key("Tab", "⇥", 1.35), ...letters("QWERTYUIOP"), mark(3), mark(4), ...(!iso ? [mark(7)] : [])],
        [...letters("ASDFGHJKL"), mark(5), mark(6), ...(iso ? [mark(7)] : []), key("Enter", "↵", 1.85)],
        [
          key("ShiftLeft", "⇧", 1.6),
          ...(iso ? [mark(8)] : []),
          ...letters("ZXCVBNM"),
          mark(9),
          mark(10),
          mark(11),
          key("Delete", "⌦", 1.4),
        ],
        [
          key("Escape", "esc", 1.28),
          key("ControlLeft", windows ? "Ctrl" : "⌃", 1.35),
          ...(windows
            ? [key("MetaLeft", "Win", 1.45), key("AltLeft", "Alt", 1.2)]
            : [key("AltLeft", "⌥", 1.16), key("MetaLeft", "⌘", 1.35)]),
          key("Space", windows && iso ? "␣" : tr("espacio"), windows && iso ? 2.1 : 4.2),
          ...(windows && iso ? [key("AltRight", "AltGr", 1.65)] : []),
          key("ArrowLeft", "←"),
          key("ArrowUp", "↑"),
          key("ArrowDown", "↓"),
          key("ArrowRight", "→"),
        ],
      ];
    }
  }
  host.Keys = Keys;
})(window);
