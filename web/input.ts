// Typed access to the shared Rust report encoder. Every frame is copied out
// before another callback can re-enter Wasm and overwrite the scratch page.
interface CieloExports {
  input_retry(device: number, failures: number): number;
  input_heartbeat(age: number, legacy: number): number;
  input_gl_switch(op: number, down: number, len: number): number;
  input_button(len: number): number;
  input_usage(len: number): number;
  input_jet_key(usage: number, down: number): number;
  input_jet_chord(len: number): number;
  input_absolute(device: number, x: number, y: number, buttons: number): number;
  input_relative(device: number, x: number, y: number, buttons: number): number;
  input_wheel(x: number, y: number): number;
}

type InputFrame = Uint8Array<ArrayBuffer>;
type InputState = "idle" | "connecting" | "ready" | "offline" | "closed";
type InputActivity = (kind?: "absolute" | "relative", x?: number, y?: number) => void;
type InputDevice = "gl" | "jet";
type InputPosition = { x: number; y: number; frame: InputFrame };

interface CieloHidSession {
  onActivity?: InputActivity;
  onReset?: () => void;
  onEvent?: (name: string, value?: unknown) => void;
  status(): InputState;
  move(x: number, y: number): boolean;
  relative(x: number, y: number): boolean;
  wheel(x: number, y: number): boolean;
  button(code: string, down: boolean): boolean;
  key(code: string, down: boolean): boolean;
  idle(): boolean;
  flush(): boolean;
  releaseAll(): void;
  stop(): void;
}

const CieloInput = (() => {
  // Copy only ASCII code units. Silently truncating Unicode into a byte
  // could turn an invalid name into a valid physical key.
  function writeName(name: string): number {
    if (typeof name !== "string" || !name.length || name.length > 32) return 0;
    const bytes = CieloCore.buffer();
    for (let i = 0; i < name.length; i++) {
      const code = name.charCodeAt(i);
      if (code > 127) {
        bytes.fill(0, 0, i);
        return 0;
      }
      bytes[i] = code;
    }
    return name.length;
  }

  function packet(size: number, written = 0): InputFrame {
    const page = CieloCore.buffer();
    const bytes = page.slice(0, size);
    page.fill(0, 0, Math.max(size, written));
    return bytes;
  }

  function lookup(name: string, read: (len: number) => number): number {
    const len = writeName(name);
    if (!len) return 0;
    const value = read(len);
    CieloCore.buffer().fill(0, 0, len);
    return value;
  }

  function glSwitch(key: boolean, name: string, down: boolean): InputFrame | null {
    const len = writeName(name);
    if (!len) return null;
    const frame = packet(CieloCore.input_gl_switch(key ? 1 : 2, Number(down), len), len);
    return frame.length ? frame : null;
  }

  function jetKey(usage: number, down: boolean): InputFrame {
    return packet(CieloCore.input_jet_key(usage, Number(down)));
  }

  function jetChord(usages: readonly number[]): InputFrame | null {
    if (usages.length > 14 || usages.some(n => !Number.isInteger(n) || n < 1 || n > 255)) return null;
    CieloCore.buffer().set(usages);
    const frame = packet(CieloCore.input_jet_chord(usages.length), usages.length);
    return frame.length ? frame : null;
  }

  function absolute(device: InputDevice, x: number, y: number, buttons = 0): InputPosition | null {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const size = CieloCore.input_absolute(Number(device === "jet"), x, y, buttons);
    if (!size) return null;
    const frame = packet(size);
    const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
    // Legacy JSON consumes the exact same axes as the binary transport.
    return device === "jet" ? { x: view.getInt32(1), y: view.getInt32(5), frame }
      : { x: view.getInt16(1), y: view.getInt16(3), frame };
  }

  type DeltaSink = (frame: InputFrame, x: number, y: number) => boolean;
  function relative(device: InputDevice, dx: number, dy: number, buttons: number,
                    emit: DeltaSink, buttonEdge = false): boolean {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return false;
    const jet = device === "jet";
    const bytes = packet(CieloCore.input_relative(Number(jet), dx, dy, buttons));
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 0; i < bytes.length; i += 4) {
      const x = view.getInt8(i + (jet ? 1 : 2)), y = view.getInt8(i + (jet ? 2 : 3));
      if ((x || y || buttonEdge) && !emit(bytes.subarray(i, i + 4), x, y)) return false;
    }
    return true;
  }

  function wheel(x: number, y: number): InputPosition | null {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const size = CieloCore.input_wheel(x, y);
    if (!size) return null;
    const frame = packet(size);
    const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
    return { x: view.getInt8(2), y: view.getInt8(3), frame };
  }

  return {
    retry: (device: InputDevice, failures: number) => CieloCore.input_retry(Number(device === "jet"), failures),
    heartbeat: (age: number, legacy: boolean) => CieloCore.input_heartbeat(age, Number(legacy)),
    usage: (name: string) => lookup(name, CieloCore.input_usage),
    button: (name: string) => lookup(name, CieloCore.input_button),
    glSwitch, jetKey, jetChord, absolute, relative, wheel,
  };
})();
