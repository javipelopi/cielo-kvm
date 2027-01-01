"use strict";

// Both transports expose the same synchronous, press-and-release HID chord.
// Keep text and commands in one queue so a delayed character never trails Tab
// or Enter. Only the current grapheme can have a partially sent key sequence.
interface LiveQueueOptions {
  layout(): string;
  target(): string;
  emit(chord: string[]): boolean;
  changed(): void;
  delay?(): number;
  masked?(): boolean;
}

interface LiveItem {
  value: string | string[];
  batch: number;
}

class LiveQueue {
  private readonly segments = typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, {granularity:"grapheme"}) : undefined;
  private readonly items: LiveItem[] = [];
  private readonly tail: string[] = [];
  private timer?: number;
  private active?: CharacterPlan;
  private batch = 0;
  private units = 0;
  private held = false;
  private interrupted = false;
  private unsupported = "";
  private count = 0;

  constructor(private readonly options: LiveQueueOptions) {}

  get pending() { return this.items.length; }
  get busy() { return this.pending > 0; }
  get sent() { return this.count; }
  get recent() { return this.options.masked?.() ? "" : this.tail.join(""); }
  get blocked() { return this.unsupported; }
  get failed() { return this.interrupted; }
  get suspended() { return this.held; }
  get paused() { return this.held || this.failed || !!this.blocked; }
  get preview() {
    return this.items.map(({value}) => {
      if (typeof value === "string") return value;
      switch (value.at(-1)) {
        case "Enter": case "NumpadEnter": return "↵";
        case "Tab": return "⇥";
        case "Backspace": return "⌫";
        default: return "⌨";
      }
    }).join("");
  }

  forgetRecent() {
    this.tail.length = 0;
    this.count = 0;
  }

  text(value: string) { return this.insert(value, false); }
  replace(value: string) { return !!this.blocked && !!value && this.insert(value, true); }

  private insert(value: string, replace: boolean) {
    // Reject an entire oversized commit. A valid prefix could be a different
    // command or password. Newlines and tabs require explicit keyboard events.
    if (this.units + value.length - (replace ? this.blocked.length : 0) > 4096) return false;
    const batch = ++this.batch;
    // Older WebViews lack Segmenter. Keep combining accents, flags and
    // joined emoji together so Skip cannot transmit part of one symbol.
    const glyphs = this.segments ? Array.from(this.segments.segment(value), p => p.segment)
      : value.match(/\p{Regional_Indicator}{2}|.[\p{M}\p{Emoji_Modifier}]*(?:\u200d.[\p{M}\p{Emoji_Modifier}]*)*/gsu) ?? [];
    const parts = glyphs.map(value => ({value, batch}));
    if (replace) {
      this.dropFirst();
      this.items.unshift(...parts);
    } else this.items.push(...parts);
    this.units += value.length;
    this.run();
    return true;
  }

  chord(codes: string[]) {
    if (!codes.length || this.units >= 4096) return false;
    this.items.push({value:codes.slice(), batch:++this.batch});
    this.units++;
    this.run();
    return true;
  }

  backspace() { return this.edit(["Backspace"], false); }
  undo(codes: string[]) { return this.edit(codes, true); }

  private edit(codes: string[], wholeBatch: boolean) {
    // Never delete the unsent half of a dead-key sequence. If the last
    // action moved the cursor, edit at that new position in FIFO order.
    const head = this.active ? 1 : 0, last = this.items.at(-1);
    if (!last || this.pending <= head || typeof last.value !== "string") return this.chord(codes);
    do {
      this.units -= this.items.pop()!.value.length;
    } while (wholeBatch && this.pending > head && this.items.at(-1)?.batch === last.batch);
    if (!this.busy) this.unsupported = "";
    this.run();
    return true;
  }

  skip() {
    if (!this.blocked) return;
    this.dropFirst();
    this.run();
  }

  private dropFirst() {
    const {value} = this.items.shift()!;
    this.units -= typeof value === "string" ? value.length : 1;
    this.active = undefined;
    this.unsupported = "";
  }

  pause() {
    if (this.held) return;
    this.held = true;
    // The remote application may already have consumed a prefix. Neither
    // replay it nor complete an accent in a potentially different field.
    if (this.active) {
      this.dropFirst();
      this.interrupted = true;
    }
    this.options.changed();
  }

  resume() {
    this.held = this.interrupted = false;
    this.run();
  }

  cancel() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.items.length = this.units = 0;
    this.active = undefined;
    this.held = this.interrupted = false;
    this.unsupported = "";
    this.forgetRecent();
    this.options.changed();
  }

  private run() {
    if (this.busy && this.timer === undefined && !this.paused) this.send();
    this.options.changed();
  }

  private send() {
    const {value} = this.items[0];
    if (!this.active) {
      if (typeof value !== "string") this.active = [value];
      else {
        try {
          if (/\p{Cc}/u.test(value)) { this.unsupported = value; return; }
          this.active = Keys.textPlan(value, this.options.layout(), this.options.target());
        } catch {
          this.unsupported = value;
          return;
        }
      }
    }
    const plan = this.active;
    let sent = false;
    try { sent = this.options.emit(plan[0]); }
    catch { /* A lost HID channel may throw. Never log its text or replay a chord. */ }
    if (this.active !== plan) return; // emit may synchronously close the session
    if (!sent) {
      this.dropFirst();
      this.interrupted = true;
      return;
    }
    plan.shift();
    if (!plan.length) {
      this.dropFirst();
      if (typeof value === "string") {
        ++this.count;
        if (this.options.masked?.()) this.tail.length = 0;
        else {
          this.tail.push(value);
          if (this.tail.length > 32) this.tail.shift();
        }
      }
    }
    // The first key goes out immediately. Pace even separately delivered input
    // events and individual chords within one composed character.
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (this.busy && !this.paused) this.run();
    }, this.options.delay?.() ?? 24);
  }

  // null leaves typing to the local OS, including its dead keys and IME.
  // Translate only familiar editing commands. Keep other shortcuts physical.
  static shortcut(e: PhysicalKey, appleLocal: boolean, target: string, layout = "US", rightAlt = false): string[] | null {
    const {altKey:alt, ctrlKey:ctrl, shiftKey:shift, metaKey:meta, key, code} = e;
    if (e.isComposing || key === "Dead" || key === "Process" || !code ||
        /^(?:Meta|Control|Alt|Shift)(?:Left|Right)$|^(?:CapsLock|NumLock)$/.test(code)) return null;
    const apple = target === "mac" || target === "ipad";
    const nav = /^(?:Arrow(?:Left|Right|Up|Down)|Home|End|Insert|PageUp|PageDown|Delete|Backspace)$/;
    const special = /^(?:Tab|Escape|Enter|NumpadEnter|F(?:[1-9]|1\d|2[0-4])|PrintScreen|ScrollLock|Pause|ContextMenu)$/;
    const mapped = key && nav.test(key) ? key : code;
    const printable = !nav.test(mapped) && !special.test(mapped);
    // Chromium may synthesize Ctrl on Windows for Right Alt without
    // reporting AltGraph. Text still belongs to the local input method.
    if (printable && !meta && (e.getModifierState?.("AltGraph") || rightAlt ||
        (!ctrl && (!alt || appleLocal)) || (ctrl && alt && key?.length === 1 && !/^[a-z]$/i.test(key)))) return null;

    const selected = (base:string, ...mods:string[]) => [...mods, ...(shift ? ["ShiftLeft"] : []), base];
    if (target !== "bios") {
      if (appleLocal && !apple && !ctrl && !alt && meta) {
        if (mapped === "ArrowLeft" || mapped === "ArrowRight") return selected(mapped === "ArrowLeft" ? "Home" : "End");
        if (mapped === "ArrowUp" || mapped === "ArrowDown") return selected(mapped === "ArrowUp" ? "Home" : "End", "ControlLeft");
      }
      if (!appleLocal && apple && !meta && !alt && (mapped === "Home" || mapped === "End")) {
        const start = mapped === "Home";
        return selected(ctrl ? (start ? "ArrowUp" : "ArrowDown") : (start ? "ArrowLeft" : "ArrowRight"), "MetaLeft");
      }
      if (appleLocal !== apple && !meta && /^(Arrow\w+|Backspace|Delete)$/.test(mapped)) {
        if (appleLocal && alt && !ctrl) return selected(mapped, "ControlLeft");
        if (!appleLocal && ctrl && !alt) return selected(mapped, "AltLeft");
      }

      const primary = appleLocal ? meta && !ctrl : ctrl && !meta;
      if (primary && !alt) {
        const letter = key && /^[a-z]$/i.test(key) ? key.toUpperCase() : /^Key[A-Z]$/.test(code) ? code.slice(3) : "";
        const redo = (shift && letter === "Z") || (!appleLocal && !shift && letter === "Y" && (apple || target === "win"));
        if (redo || (!shift && /^[ABCFILNOPSTUVWXZ]$/.test(letter)) || (shift && letter === "S")) {
          const winRedo = redo && target === "win";
          const action = redo ? (winRedo ? "Y" : "Z") : letter;
          // Physical letter positions differ on QWERTZ, AZERTY and Dvorak.
          // Non-Latin layouts may use the underlying QWERTY shortcut positions.
          const lower = action.toLowerCase();
          const strokes = Keys.supports(lower,layout,target) ? Keys.textPlan(lower,layout,target) : [];
          const position = strokes.length === 1 && strokes[0].length === 1 ? strokes[0][0] : "Key" + action;
          return [apple ? "MetaLeft" : "ControlLeft", ...((redo ? !winRedo : shift) ? ["ShiftLeft"] : []), position];
        }
      }
    }
    const modifiers = [];
    if (ctrl) modifiers.push("ControlLeft");
    if (meta) modifiers.push("MetaLeft");
    if (alt) modifiers.push("AltLeft");
    return selected(mapped,...modifiers);
  }
}
