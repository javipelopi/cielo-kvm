"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {fitPointer,mappedPointer,hidPosition}=require("../app/src/main/assets/extras.js");
const {readEDID,edidHex,edidPresets,parseEDIDFile}=require("../app/src/main/assets/edid.js");

test("per-axis inversion at all four corners, center, inset and offset",()=>{
  for (const [sx,sy,ox,oy] of [[1,1,0,0],[1,1,-.05,.01],[.8,.9,.1,.05],[1.15,1.07,-.1,-.04]]) {
    const remote=(x,y)=>[ox+x*sx,oy+y*sy];
    const fit=fitPointer(remote(.2,.2),remote(.8,.8));
    for (const x of [0,.2,.5,.8,1]) for (const y of [0,.2,.5,.8,1]) {
      const observed=remote(x,y);
      if(observed.some(n=>n<0 || n>1)) continue;
      const [u,v]=mappedPointer(fit,...observed.map(hidPosition));
      assert.ok(Math.abs(u-hidPosition(x))<=1 && Math.abs(v-hidPosition(y))<=1);
    }
    assert.deepEqual(mappedPointer(null,-32768,32767),[-32768,32767]);
  }
  assert.throws(()=>fitPointer([.4,.5],[.4,.5]));
  assert.throws(()=>fitPointer([.8,.2],[.2,.9]));
  assert.throws(()=>fitPointer([.2,NaN],[.8,.8]));
  assert.deepEqual(mappedPointer(fitPointer([.35,.35],[.65,.65]),-32768,32767),[-32768,32767]);
});
test("EDID binary and text import require header, extensions and all checksums",()=>{
  const bytes=new Uint8Array(256);
  bytes.fill(255,1,7); bytes[126]=1; bytes[127]=5;
  bytes[128]=2;bytes[255]=254;
  const hex=edidHex(bytes);
  assert.equal(parseEDIDFile(bytes.buffer).hex,hex);
  assert.deepEqual(readEDID(hex.toLowerCase().match(/../g).join(" ")).bytes,bytes);
  assert.equal(edidPresets([{name:"one",edid:hex},{name:"two",data:hex}]).length,1);
  for (const i of [0,12,126,127,180,255]) {
    const invalid=bytes.slice();
    invalid[i]^=1;
    assert.throws(()=>parseEDIDFile(invalid.buffer));
  }
  assert.throws(()=>readEDID(hex.slice(0,256)));
  assert.throws(()=>readEDID(hex+"00"));
  assert.throws(()=>readEDID(""));
});
