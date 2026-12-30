"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const displays = require("../app/src/main/assets/display-profiles.js");
const {parseEDIDFile, readEDID} = require("../app/src/main/assets/edid.js");
const gl = displays.profiles("gl"), jet = displays.profiles("jet");

test("every profile has a progressive preferred timing, consistent syncs and two checked blocks", () => {
  const products = new Set();
  for (const m of gl) {
    const bytes = displays.encode(m);
    assert.equal(bytes.length,256);
    const parsed = parseEDIDFile(bytes.buffer);
    assert.ok(parsed.summary.includes(m.width + " × " + m.height));
    assert.deepEqual(parsed.bytes,bytes);
    assert.equal(bytes[126],1);
    products.add(bytes[10] + 256*bytes[11]);
    for (const start of [0,128]) {
      const part = bytes.slice(start,start+128);
      assert.equal(part.reduce((a,b)=>a+b,0)%256,0);
    }
    const t = bytes.slice(54,72);
    assert.equal(t[17] & 0x80,0);
    const clock = (t[0]+256*t[1])*10000;
    const hBlank = t[3]+(t[4]&15)*256, vBlank = t[6]+(t[7]&15)*256;
    const refresh = clock / ((m.width+hBlank)*(m.height+vBlank));
    assert.ok(Math.abs(refresh - m.hz) < 0.25,m.id + " " + refresh);
    const front = t[8]+(t[11]>>6)*256, sync = t[9]+((t[11]>>4)&3)*256;
    const vFront = (t[10]>>4)+((t[11]>>2)&3)*16, vSync = (t[10]&15)+(t[11]&3)*16;
    assert.ok(front && sync && front + sync < hBlank);
    assert.ok(vFront && vSync && vFront + vSync < vBlank);
    assert.ok(clock <= 297000000);
    assert.equal(t[17],m.vic ? 0x1e : 0x1a);
    assert.equal(readEDID(parsed.hex.toLowerCase()).hex,parsed.hex);
  }
  assert.equal(products.size,gl.length);
});

test("CTA data advertise LPCM stereo, HDMI, fallback video and the correct UHD timing", () => {
  for (const m of gl) {
    const data = displays.encode(m), cta = data.slice(128);
    assert.deepEqual([...cta.slice(0,2)],[2,3]);
    assert.equal(cta[3],0xc1, "underscan, basic audio and one native DTD");
    const blocks = {};
    let i = 4;
    while (i < cta[2]) {
      const tag = cta[i]>>5, n = cta[i]&31;
      blocks[tag] = [...cta.slice(i+1,i+1+n)];
      i += 1+n;
    }
    assert.equal(i,cta[2]);
    assert.deepEqual(blocks[1],[9,7,1]);
    assert.deepEqual(blocks[4],[1,0,0]);
    assert.deepEqual(blocks[3].slice(0,3),[3,12,0]);
    assert.ok(blocks[3][6]*500 >= m.clock);
    assert.ok(blocks[2].includes(1) && blocks[2].every(v => v < 128));
    assert.equal(blocks[2].includes(4),m.height>=720);
    if (m.id === "3840x2160") {
      assert.deepEqual(blocks[2],[95,4,1]);
      assert.deepEqual(blocks[3].slice(7),[32,0,32,1]);
      assert.deepEqual([...data.slice(62,65)],[176,88,0x8a]);
    }
    if (m.id === "2560x1080") assert.deepEqual(blocks[2],[90,4,1]);
  }
});

test("client size uses landscape pixels, pixel density, and whole number matches without forcing HiDPI", () => {
  const size = displays.dimensions;
  assert.deepEqual(size(900,1440,2),{width:2880,height:1800});
  assert.equal(size(0,100),null);
  assert.equal(size(100,NaN),null);
  assert.equal(displays.best(gl,null).id,"1920x1080");
  for (const list of [jet,gl]) {
    for (const [width,height,id,scale] of [
      [2880,1800,"1440x900",2],[2560,1600,"1280x800",2],
      [3360,2100,"1680x1050",2],[1920,1080,"1920x1080",1],
      [2879,1801,"1440x900",2]
    ]) {
      const display = size(width,height);
      const mode = displays.best(list,display);
      assert.equal(mode.id,id);
      assert.equal(displays.fit(mode,display).integer,scale);
    }
  }
  assert.equal(displays.best(gl,size(3840,2160)).id,"3840x2160");
  assert.equal(displays.best(jet,size(3840,2160)).id,"1920x1080");
  assert.equal(displays.best(gl,size(1920,1200)).id,"1920x1200");
});

test("experimental modes stay opt-in and within each provider's timing limits", () => {
  for (const m of jet) {
    assert.ok(m.width<=1920 && m.height<=1080 && m.clock<=14850);
    assert.deepEqual(displays.encode(m),displays.encode(gl.find(x=>x.id===m.id)));
  }
  for (const m of gl) {
    assert.ok(m.width<=3840 && m.height<=2160 && m.hz<=60);
    for (const list of [gl,jet]) assert.equal(displays.best(list,m).experimental,false);
  }
  for (const [list,w,h,id,integer] of [
    [jet,3440,1440,"1720x720",2], [gl,3440,1440,"3440x1440",1],
    [jet,2560,1080,"1920x810",0], [gl,2560,1080,"2560x1080",1],
    [jet,3840,1600,"1920x800",2], [gl,5120,1440,"2560x720",2],
    [jet,3024,1964,"1512x982",2], [gl,2560,1664,"1280x832",2]
  ]) {
    const size = displays.dimensions(w,h);
    const m = displays.best(list,size,true);
    assert.equal(m.id,id);
    assert.equal(displays.fit(m,size).integer,integer);
    assert.equal(displays.fit(m,size).fill,1);
  }
  assert.throws(()=>displays.profiles("unknown"));
});

test("0.8.3 product IDs, clocks, audio and descriptors survive the Rust migration byte for byte", () => {
  const hash = require("node:crypto").createHash("sha256");
  for (const m of gl) hash.update(displays.encode(m));
  assert.equal(hash.digest("hex"), "073832c5149c7492e33abe9e62dd68a05fb9b7574dc034cc256d069632f6efd1");
});

test("the shared display buffer cannot mutate exported bytes or accept wrapped dimensions", () => {
  const first = displays.encode(gl[0]);
  const snapshot = first.slice();
  const decoded = parseEDIDFile(first.buffer);
  displays.profiles("jet");
  for (const m of gl) displays.encode(m);
  assert.deepEqual(first,snapshot);
  assert.deepEqual(decoded.bytes,snapshot);
  assert.deepEqual(displays.encode({...gl[0],clock:1,blank:0}),snapshot);
  for (const width of [NaN, Infinity, gl[0].width+0.5, gl[0].width+2**32, -1, 1])
    assert.throws(()=>displays.encode({...gl[0],width}),RangeError);
  // A non-ASCII code point with the same low byte as "0" is still invalid.
  assert.throws(()=>readEDID("\u0130"+decoded.hex.slice(1)));
});
