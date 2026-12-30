"use strict";
interface CieloExports {
  display_profiles(jet: number): number;
  display_encode(width: number, height: number): number;
  display_decode(length: number): number;
}
interface DisplaySize {
  width: number;
  height: number;
}
interface DisplayMode extends DisplaySize {
  id: string;
  hz: number;
  vic?: number;
  clock: number;
  blank: number;
  front: number;
  sync: number;
  vBlank: number;
  vFront: number;
  vSync: number;
  experimental: boolean;
}
interface DisplayFit {
  scale: number;
  fill: number;
  integer: number;
}

// The client display is a hint, never a modeline. Only the Rust catalog can
// produce an EDID. This adapter also serves the offline Node export tool.
const CieloDisplays = (() => {
  const core: CieloExports = typeof module === "undefined" ? CieloCore : require("./core.js");

  function profiles(provider: string): DisplayMode[] {
    if (provider !== "jet" && provider !== "gl") throw new RangeError("Unknown KVM");
    const count = core.display_profiles(Number(provider === "jet"));
    const bytes = core.buffer();
    const table = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return Array.from({length:count}, (_,i) => {
      // Keep the little-endian wire layout in sync with Timing::words.
      const [width,height,hz,vic,clock,blank,front,sync,vBlank,vFront,vSync,risk] =
        Array.from({length:12}, (_,j) => table.getUint16(i * 24 + j * 2, true));
      return {width, height, hz, ...(vic ? {vic} : {}), clock, blank, front, sync,
              vBlank, vFront, vSync, experimental:!!risk, id:width + "x" + height};
    });
  }

  function dimensions(width: number, height: number, scale=1): DisplaySize | null {
    if (![width,height,scale].every(n => Number.isFinite(n) && n>0)) return null;
    const w = Math.round(Math.max(width,height) * scale);
    const h = Math.round(Math.min(width,height) * scale);
    return w && h && Number.isSafeInteger(w) && Number.isSafeInteger(h) ? {width:w, height:h} : null;
  }

  function fit(mode: DisplaySize, display: DisplaySize): DisplayFit {
    const x = display.width / mode.width, y = display.height / mode.height;
    const scale = Math.min(x, y);
    const fill = scale / Math.max(x, y);
    const integer = Math.round(scale);
    // A CSS pixel rounded at fractional display density can be off by one pixel.
    const whole = integer >= 1 && Math.abs(display.width - integer * mode.width) <= 1 &&
                  Math.abs(display.height - integer * mode.height) <= 1;
    return {scale, fill, integer:whole ? integer : 0};
  }

  function best(modes: readonly DisplayMode[], display: DisplaySize | null, experimental=false): DisplayMode | null {
    const options = modes.filter(m => m.experimental === experimental);
    if (!display) return experimental ? null : options.find(m => m.id === "1920x1080") ?? null;
    // Prefer native, then whole-number scaling, then shape and closest dimensions.
    const score = (mode: DisplayMode): number => {
      const {scale,fill,integer} = fit(mode,display);
      if (integer) return 10 + 1 / integer;
      return fill - 0.04 * Math.abs(Math.log(scale)) - (scale < 1 ? 0.01 : 0);
    };
    const choice = options.sort((a,b) => score(b) - score(a))[0];
    if (!choice || (experimental && fit(choice,display).fill < 0.98)) return null;
    return choice;
  }

  function encode({width,height}: DisplaySize): Uint8Array<ArrayBuffer> {
    // Prevent WebAssembly's implicit i32 conversion wrapping an unknown size
    // into a valid timing. Ignore any caller-supplied clock or sync fields.
    if (![width,height].every(n => Number.isInteger(n) && n>0 && n<4096) ||
        core.display_encode(width,height) !== 256) throw new RangeError("Unknown timing");
    return core.buffer().slice(0,256);
  }
  return {profiles, dimensions, best, fit, encode};
})();
if (typeof module !== "undefined") module.exports = CieloDisplays;
