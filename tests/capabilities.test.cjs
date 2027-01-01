"use strict";
const test=require("node:test"), assert=require("node:assert/strict");
const {catalog:c,validate,validateObservation,intake}=require("../tools/compatibility.cjs");
const gl={model:"gl-rm10",firmware:"1.10.2",release:"0.10.0",client:"apk"};
const jet={...gl,model:"jet-original",firmware:"0.5.12"};
const status=(id,setup)=>c.resolve(id,setup).status;

test("all profiles, releases and channels produce complete decisions with translated labels",()=>{
  validate();
  assert(c.features.length>=100);
  for(const profile of c.profiles)for(const release of c.releases)for(const client in c.clients)for(const f of c.features){
    const ctx={model:profile.id,firmware:profile.baseline,release,client};
    const d=c.resolve(f.id,ctx);
    assert(["conditional","supported","console","unavailable","unknown"].includes(d.status));
    assert.equal(d.enabled,["conditional","supported"].includes(d.status));
    if(d.status==="conditional")assert(d.reason.length>0);
    for(const locale of ["es","en","de","fr"]) assert(c.text(f.labels,locale).trim());
    assert.deepEqual(c.resolve(f.id,ctx),d);
  }
});
test("documented profile behavior and distinct granular virtual media actions",()=>{
  for(const id of ["video.privacy","video.fps","usb.resetHid","power.fingerbot","media.read","media.writable","input.keymap"]){
    assert(c.resolve(id,gl).enabled,id);
    assert(!c.resolve(id,jet).enabled,id);
  }
  for(const id of ["media.direct","media.resume","edid.factory","power.dc","power.usbWake","video.codec","display.sleep"]){
    assert(c.resolve(id,jet).enabled,id);
    assert(!c.resolve(id,gl).enabled,id);
  }
  for(const s of [gl,jet])for(const id of ["media.download","media.upload","media.mount","power.wol","input.keyboard","audio.listen","video.camera","audio.microphone"])
    assert(c.resolve(id,s).enabled,id);
  assert.equal(status("display.ocr",jet),"console");
});
test("firmware boundaries and unknown identities preserve the protocol without declaring support",()=>{
  for(const [firmware,expected] of [["1.9.99","unavailable"],["1.10.0","conditional"],["1.10.10","conditional"],["1.10.x","conditional"],["1.11.0","unknown"],["1.10.0-rc1","unknown"],["1.10.1.2","unknown"],["","unknown"]])
    assert.equal(status("video.camera",{...gl,firmware}),expected,firmware);
  assert.equal(status("media.direct",{...jet,firmware:"0.5.13"}),"unknown");
  assert.equal(status("media.direct",{...jet,model:"jet-mini"}),"unknown");
  assert.equal(status("media.direct",{...jet,model:"jet-future"}),"unknown");
  assert.equal(c.resolve("video.camera",{...jet,provider:"gl"}).enabled,false);
  assert.equal(c.resolve("power.dc",{...gl,provider:"gl",facts:{"power.dc":true}}).enabled,false);
  assert.equal(c.resolve("media.mount",{...gl,model:"",provider:"gl"}).enabled,true);
  assert.equal(c.resolve("video.camera",{...gl,firmware:"1.9.9",provider:"gl",facts:{"video.camera":true}}).enabled,false);
});
test("build boundaries, OS limits and Play restrictions are independent of KVM firmware",()=>{
  assert.equal(status("connection.http",jet),"conditional");
  assert.equal(status("connection.http",{...jet,client:"play"}),"unavailable");
  assert.equal(status("client.search",{...gl,release:"0.8.3"}),"unavailable");
  assert.equal(status("client.search",{...gl,release:"0.8.3-final"}),"supported");
  assert.equal(status("client.update",{...gl,release:"0.9.0"}),"unavailable");
  assert.equal(status("client.update",{...gl,firmware:""}),"supported");
  assert.equal(status("client.vault",{...jet,client:"windows"}),"unavailable");
  assert.equal(status("client.mcp",{...jet,client:"macos"}),"conditional");
  assert.equal(status("client.mcp",jet),"unavailable");
});
test("only exact, reviewed hardware results may be projected onto public records",()=>{
  const setup={...gl,revision:"1.2",target:"bios",extension:"",systemVersion:"",host:"private"};
  const check={outcome:"pass",id:"camera",capability:"video.camera",setup,date:"2026-12-31"};
  const report={mode:"hardware",schema:"cielo-tests-v2",model:"gl",client:"android",version:gl.release,
    results:[check,{...check,outcome:"skip"},{...check,outcome:"pending"},{...check,setup:{...setup,model:""}}]};
  const records=intake(report,123);
  assert.equal(records.length,1);
  assert(!JSON.stringify(records).includes("private"));
  assert.throws(()=>intake({...report,mode:"practice"},123));
  assert.throws(()=>intake({...report,version:"0.9.0"},123));
  assert.throws(()=>validateObservation({...records[0],host:"private"}));
  assert.throws(()=>validateObservation({...records[0],firmware:"host.example.com"}));
  const before=c.resolve(check.capability,gl);
  c.evidence.push(records[0]);
  try{
    const current=c.resolve(check.capability,gl);
    assert.equal(current.status,before.status);
    assert.equal(current.evidence.length,before.evidence.length+1);
    for(const other of [{revision:"2"},{client:"play"},{firmware:"1.10.3"},{firmware:"1.10.x"},{release:"0.9.0"}])
      assert(!c.resolve(check.capability,{...gl,...other}).evidence.includes(records[0]));
  }finally{c.evidence.pop();}
});

test("user-facing client features stay independent from missing KVM metadata",()=>{
  const partial={...gl,model:"",firmware:"",client:"managed"};
  assert.equal(status("client.update",partial),"unavailable");
  assert.equal(status("input.profiles",partial),"supported");
  assert.equal(status("video.screenshot",partial),"supported");
  assert.equal(status("help.cloud",partial),"unavailable");
  assert.equal(status("help.bluetooth",partial),"unavailable");
  assert.equal(status("video.camera",partial),"unknown");
  assert.equal(status("connection.http",{...jet,client:"managed"}),"unknown");
});
test("a specific revision restriction does not disable adjacent builds or devices",()=>{
  const rule={model:"jet-original",revision:"2",firmware:"0.5.12",client:"apk",
    release:"0.10.0",ids:["media.direct"],reason:"Test fixture"};
  c.restrictions.push(rule);
  try{
    assert.equal(status("media.direct",{...jet,revision:"2"}),"unavailable");
    assert.equal(status("media.direct",{...jet,revision:"3"}),"conditional");
    assert.equal(status("media.direct",{...jet,revision:"2",client:"play"}),"conditional");
    assert.equal(status("media.direct",{...jet,revision:"2",release:"0.9.0"}),"conditional");
    c.restrictions.push(rule);
    try{assert.throws(validate,/Duplicate/);}finally{c.restrictions.pop();}
  }finally{c.restrictions.pop();}
});

test("0.14.0 separates local audio devices from the KVM connection on both models",()=>{
  for (const setup of [gl,jet]) for (const client in c.clients) {
    const current={...setup,client,release:"0.14.0"};
    const android=["apk","play","managed"].includes(client);
    assert.equal(status("audio.headset",current),android?"conditional":"unavailable");
    assert.equal(status("audio.devices",current),android?"unavailable":"conditional");
    assert.equal(status("help.bluetooth",current),"unavailable");
    for (const id of ["audio.tests","audio.levels","audio.repair"])
      assert(c.resolve(id,current).enabled,id);
    for (const id of ["audio.headset","audio.devices","audio.tests","audio.levels","audio.repair"])
      assert.equal(status(id,{...current,release:"0.13.2"}),"unavailable",id);
  }
});

test("0.13.1 fixes desktop update verification without changing Android update channels",()=>{
  for (const setup of [gl,jet]) {
    for (const client of ["macos","windows","linux"]) {
      for (const release of ["0.10.0","0.11.0","0.12.0","0.13.0"]) {
        const previous=c.resolve("client.update",{...setup,client,release});
        assert.equal(previous.status,"conditional");
        assert.match(previous.reason,/0\.13\.1 or later manually/);
      }
      assert.equal(status("client.update",{...setup,client,release:"0.13.1"}),"supported");
      assert.equal(status("client.update",{...setup,client,release:"0.9.0"}),"unavailable");
    }
    for (const client of ["apk","play","managed","android"]) {
      const before=c.resolve("client.update",{...setup,client,release:"0.13.0"});
      const after=c.resolve("client.update",{...setup,client,release:"0.13.1"});
      assert.equal(after.status,before.status);
      assert.equal(after.reason,before.reason);
    }
  }
});

test("0.13.0 adds Live Keyboard Translation across clients on both KVMs",()=>{
  for (const setup of [gl,jet]) for (const client in c.clients) {
    const current={...setup,client,release:"0.13.0"};
    const d=c.resolve("input.liveKeyboard",current);
    assert.equal(d.status,"conditional");
    assert.equal(d.reason,"The selected layout must support each character.");
    assert(c.resolve("input.liveKeyboard",{...current,firmware:""}).enabled);
    for (const release of c.releases.slice(c.releases.indexOf(current.release) + 1))
      assert.equal(status("input.liveKeyboard",{...setup,client,release}),"unavailable");
  }
});

test("0.12.0 adds clipboard shortcuts and offline multilingual selection across clients",()=>{
  for(const setup of [gl,jet]) for(const client in c.clients) {
    const before={...setup,client,release:"0.11.0"}, current={...setup,client,release:"0.12.0"};
    for(const id of ["input.quickPaste","input.clipboardShortcuts","display.selectText"])
      assert.equal(status(id,before),"unavailable");
    assert.equal(status("input.quickPaste",current),"conditional");
    assert.equal(c.resolve("input.quickPaste",current).reason,"The selected layout must support each character.");
    assert.equal(status("input.clipboardShortcuts",current),"conditional");
    assert.equal(c.resolve("input.clipboardShortcuts",current).reason,"Requires a physical keyboard.");
    assert.equal(status("display.selectText",current),"supported");
    assert.equal(status("display.localOcr",current),"supported");
    assert.equal(status("help.clipboard",current),"unavailable");
    assert.equal(c.resolve("input.text",current).reason,"The selected layout must support each character.");
  }
});

test("0.11.0 adds local typing and new controls without changing the 0.10.0 requirements",()=>{
  for (const setup of [gl,jet]) {
    for (const id of ["connection.linked","input.clipboard","display.localOcr","video.adaptive","client.advanced"]) {
      assert.equal(status(id,setup),"unavailable");
      assert(c.resolve(id,{...setup,release:"0.11.0"}).enabled);
    }
  }
  assert.equal(status("display.ocr",{...jet,release:"0.11.0"}),"console");
  assert.equal(c.resolve("input.text",gl).reason,"Choose a keymap on the Comet.");
  for (const setup of [gl,jet]) {
    assert.equal(c.resolve("input.text",{...setup,release:"0.11.0"}).reason,"The selected layout must support each character.");
  }
});
