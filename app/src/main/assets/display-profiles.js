"use strict";
// Only generate timings in this table. The client display is a hint, never a modeline.
const CieloDisplays = (() => {
  // Pixel clock in 10 kHz units, blanking, front porch and sync width for each axis.
  // CTA timings use positive sync on both axes. Reduced blanking uses +H/-V.
  function cta(width, height, hz, vic, clock, blank, front, sync, vBlank, vFront, vSync, experimental = false) {
    return {width, height, hz, vic, clock, blank, front, sync, vBlank, vFront, vSync, experimental};
  }
  function rb(width, height, hz, clock, vBlank, vSync, experimental = false) {
    return {width, height, hz, clock, blank:160, front:48, sync:32,
            vBlank, vFront:3, vSync, experimental};
  }
  // Fixed experimental sizes with CVT reduced blanking (v1). Allow at least
  // 460 microseconds of vertical blanking and round the clock down to 250 kHz.
  function custom(width, height, hz = 60, vSync = 10) {
    const vBlank = Math.floor(height * 460 * hz / (1e6 - 460 * hz)) + 1;
    const clock = 25 * Math.floor((width + 160) * height * hz / (250000 * (1 - 460 * hz / 1e6)));
    return rb(width, height, hz, clock, vBlank, vSync, true);
  }
  const shared = [
    rb(1280,800,60,7100,23,6),
    rb(1440,900,60,8875,26,6),
    rb(1680,1050,60,11900,30,6),
    cta(1280,720,60,4,7425,370,110,40,30,5,5),
    cta(1920,1080,60,16,14850,280,88,44,45,4,5),
    // Half-size matches for several MacBook panels, including the camera housing.
    custom(1280,832), custom(1440,932), custom(1512,982), custom(1728,1080,60,6),
    custom(1720,720), custom(1920,800), custom(1920,810), custom(1920,540),
  ];
  const comet = [
    rb(1920,1200,60,15400,35,6),
    rb(2560,1440,60,24150,41,5),
    cta(3840,2160,30,95,29700,560,176,88,90,8,10),
    custom(2560,1600,30,6), custom(2880,1800,40,6),
    cta(2560,1080,60,90,19800,440,248,44,20,4,5,true),
    custom(3440,1440,30), custom(2560,720),
  ];
  function profiles(provider) {
    if (provider !== "jet" && provider !== "gl") throw new RangeError("Unknown KVM");
    const modes = provider === "gl" ? shared.concat(comet) : shared;
    return modes.map(m => ({...m, id:m.width + "x" + m.height}));
  }
  function dimensions(width, height, scale = 1) {
    if (![width,height,scale].every(n => Number.isFinite(n) && n > 0)) return null;
    const w = Math.round(Math.max(width,height) * scale);
    const h = Math.round(Math.min(width,height) * scale);
    return w && h ? {width:w, height:h} : null;
  }
  function fit(mode, display) {
    const x = display.width / mode.width, y = display.height / mode.height;
    const scale = Math.min(x, y);
    const fill = scale / Math.max(x, y);
    const integer = Math.round(scale);
    // A CSS pixel rounded at fractional display density can be off by one pixel.
    const whole = integer >= 1 && Math.abs(display.width - integer * mode.width) <= 1 &&
                  Math.abs(display.height - integer * mode.height) <= 1;
    return {scale, fill, integer:whole ? integer : 0};
  }
  function best(modes, display, experimental = false) {
    const options = modes.filter(m => m.experimental === experimental);
    if (!display) return experimental ? null : options.find(m => m.id === "1920x1080");
    // Prefer native, then whole-number scaling, then shape and closest dimensions.
    function score(mode) {
      const {scale, fill, integer} = fit(mode, display);
      if (integer) return 10 + 1 / integer;
      return fill - 0.04 * Math.abs(Math.log(scale)) - (scale < 1 ? 0.01 : 0);
    }
    const choice = options.sort((a,b) => score(b) - score(a))[0];
    if (experimental && (!choice || fit(choice,display).fill < 0.98)) return null;
    return choice;
  }

  function encode(mode) {
    const catalog = shared.concat(comet);
    const product = catalog.findIndex(m => m.width === mode.width && m.height === mode.height);
    if (product < 0) throw new RangeError("Unknown timing");
    const {width:w, height:h, clock, blank, front, sync, vBlank, vFront, vSync, vic} = catalog[product];
    const data = new Uint8Array(256);
    const physicalWidth = 520, physicalHeight = Math.round(physicalWidth * h / w);
    const high = (a,b) => ((a >> 8) << 4) | (b >> 8);
    // EDID 1.3, CKV, stable product ID per mode, digital RGB, gamma 2.2, sRGB.
    data.set([0,255,255,255,255,255,255,0, 0x0d,0x76,product+1,0xc1,0,0,0,0,
              1,36,1,3,0x80,52,Math.round(physicalHeight/10),120,0x0e,
              0xee,0x91,0xa3,0x54,0x4c,0x99,0x26,0x0f,0x50,0x54,0x20]);
    data.fill(1,38,54); // Unused standard timings
    data.set([clock,clock>>8,w,blank,high(w,blank),h,vBlank,high(h,vBlank),
              front,sync,(vFront<<4)|vSync, ((front>>8)<<6)|((sync>>8)<<4)|((vFront>>4)<<2)|(vSync>>4),
              physicalWidth,physicalHeight,high(physicalWidth,physicalHeight),0,0,vic ? 0x1e : 0x1a],54);
    // Monitor name, range limits and unused descriptor.
    data.set([0,0,0,0xfc,0],72);
    const name = "CKV " + w + "x" + h;
    data.set(Array.from((name + "\n").slice(0,13).padEnd(13), c=>c.charCodeAt(0)),77);
    const maxH = Math.ceil(Math.max(45, clock * 10 / (w+blank)));
    const maxClock = Math.ceil(Math.max(7425,clock)/1000);
    data.set([0,0,0,0xfd,0,catalog[product].hz-1,61,30,maxH,maxClock,0,10,32,32,32,32,32,32],90);
    data[111] = 0x10;
    data[126] = 1;
    // CTA-861. Keep 720p and VGA available for recovery. Only flag a native
    // CTA mode if it is also the preferred timing. Include stereo LPCM over HDMI.
    const svd = vic ? [vic <= 64 ? vic|128 : vic] : [];
    if (vic !== 4) svd.push(4);
    svd.push(1);
    const hdmi = [3,12,0,0x10,0,0,Math.max(33,Math.ceil(clock/500))];
    if (vic === 95) hdmi.push(0x20,0,0x20,1); // HDMI VIC 1, 3840x2160p30
    const blocks = [0x40|svd.length,...svd, 0x23,0x09,0x07,0x01, 0x83,1,0,0,
                    0x60|hdmi.length,...hdmi, 0xe2,0,0x4a];
    // Underscan for desktop content, basic audio and one native DTD (in block 0).
    // Otherwise the first fallback VIC can supersede the requested desktop mode.
    data.set([2,3,4+blocks.length,0xc1,...blocks],128);
    for (const start of [0,128]) data[start+127] = -data.slice(start,start+127).reduce((a,b)=>a+b,0);
    return data;
  }
  return {profiles, dimensions, best, fit, encode};
})();
if (typeof module !== "undefined") module.exports = CieloDisplays;
