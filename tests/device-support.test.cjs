"use strict";
// Exercise the same scripts as the WebView without needing the camera,
// WebRTC, a live network or a browser for these session-state tests.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

function rig(provider = "gl") {
  const actions=[], responses = {
    identity:{model:"GL-RM10",version:"1.10.2",revision:"2.0"},
    params:{privacy_enable:false},
    getLocalVersion:{appVersion:"0.5.12",systemVersion:"1.2.3"},
    getActiveExtension:"atx-power",updateInfo:{installed:"0.10.0",channel:"apk"},
  };
  async function dispatch(k) {
    actions.push(k);
    if (responses[k] instanceof Error) throw responses[k];
    return responses[k];
  }
  const sandbox = vm.createContext({
    provider, online:true, demo:false, desktopClient:false, epoch:1, window:{},
    deviceFeatures:()=>({}), renderTools(){}, tr:v=>v, Journey:{version:"0.10.0"}, want:{}, otg:{}, isJetCall:c=>!!c?.rpc,
    call:{rpc:dispatch}, request:(op,args)=>dispatch(op==="gl"?args.action:op),
    jet:()=>sandbox.provider==="jet",
  });
  const run = script=>vm.runInContext(script,sandbox);
  for(const file of ["capabilities","device-support","tools"])
    run(fs.readFileSync(path.resolve(__dirname,"../app/src/main/assets",file+".js"),"utf8"));
  return {run,actions,responses,sandbox,support:run("DeviceSupport")};
}

test("Comet uses only read-only probes and distinguishes off, absent and timeout",async()=>{
  const {run,support,actions,responses}=rig();
  assert.equal(support.privacyControl(),false);
  await support.refresh(false);
  assert.deepEqual(actions.sort(),["identity","params","updateInfo"]);
  assert.equal(support.context().model,"gl-rm10");
  assert.equal(support.context().firmware,"1.10.2");
  assert.equal(support.details().revision,"2.0");
  assert.equal(support.privacyControl(),true);
  responses.params={privacy_enable:true};
  await support.privacy();
  assert.equal(support.privacyControl(),true);
  responses.params={};
  await support.privacy();
  assert.equal(support.context().facts["video.privacy"],false);
  await assert.rejects(run('gl("privacy",{value:true})'));
  assert(!actions.includes("privacy"));
  responses.params=Error("timeout");
  await support.privacy();
  assert.equal(support.privacyControl(),false);
  assert.equal(run('CieloCapabilities.resolve("video.privacy",DeviceSupport.context()).readiness'),"unknown");
  responses.params={privacy_enable:false};
  await support.privacy();
  assert.equal(support.privacyControl(),true);
});

test("Known old firmware blocks camera but an unknown identity does not suppress existing controls",async()=>{
  const {support,responses,sandbox}=rig();
  responses.identity={model:"rm10",version:"v1.9.9"};
  sandbox.otg={enable_camera:true};
  await support.refresh(false);
  assert.equal(support.media("camera"),false);
  assert.equal(support.usb("enable_camera"),false);
  assert.equal(support.check("display.ocr"),true);
  assert.equal(support.check("media.direct"),false);
  support.reset();
  responses.identity={model:"device-123",version:"private-123",revision:"secret"};
  await support.refresh(false);
  assert.equal(support.context().firmware,"");
  assert.equal(support.context().model,"");
  assert.equal(support.details().revision,"");
  assert.equal(support.media("camera"),true);
});

test("Jet USB setup, absent peripheral and active capture use different decisions",async()=>{
  const {support,actions,run,sandbox,responses}=rig("jet");
  await support.refresh(false);
  assert(!actions.includes("identity"));
  assert.equal(support.context().model,"");
  assert.equal(support.context().firmware,"0.5.12");
  assert.equal(support.details().systemVersion,"1.2.3");
  assert.equal(support.details().extension,"atx-power");
  assert.equal(support.check("power.dc"),false);
  assert.equal(support.check("power.atx"),true);
  assert.equal(support.check("display.ocr"),false);
  assert.equal(support.media("camera"),false);
  run("jetUSB={camera:false,audio:true}");
  assert.equal(support.media("camera"),true);
  assert.equal(run('CieloCapabilities.resolve("video.camera",DeviceSupport.context()).readiness'),"setup");
  assert.equal(support.media("mic"),false);
  sandbox.want.mic=true;
  assert.equal(support.media("mic"),true);
  responses.getActiveExtension="dc-power";
  await support.activeExtension();
  assert.equal(support.check("power.atx"),false);
  await assert.rejects(run('rpc("setATXPowerAction",{action:"reset"})'));
  assert(!actions.includes("setATXPowerAction"));
});

test("Late reads never replace a newer session or a more recent check",async()=>{
  const {support,responses,sandbox,actions}=rig();
  let finish;
  responses.params=new Promise(resolve=>finish=resolve);
  const first=support.privacy();
  responses.params={};
  await support.privacy();
  finish({privacy_enable:false});
  await first;
  assert.equal(support.privacyControl(),false);
  responses.identity=new Promise(resolve=>finish=resolve);
  const earlier=support.refresh(false);
  support.reset();
  sandbox.provider="jet";
  await support.refresh(false);
  finish({model:"GL-RM10",version:"1.10.5"});
  await earlier;
  assert.equal(support.context().model,"");
  assert.equal(support.context().firmware,"0.5.12");
  const before=actions.length;
  sandbox.demo=true;
  support.reset();
  await support.refresh(false);
  assert.equal(actions.length,before);
});

test("Jet method-not-found is distinct from a transient error",async()=>{
  const {support}=rig("jet");
  const feature="display.sleep";
  await support.probe(feature, Promise.reject({code:-32601}),Boolean);
  assert.equal(support.check(feature),false);
  await support.probe(feature, Promise.reject(Error("timeout")),Boolean);
  assert.equal(support.check(feature),true);
  assert.equal(support.context().facts[feature],undefined);
  await support.probe(feature, Promise.resolve({supported:true}),v=>v.supported);
  assert.equal(support.context().facts[feature],true);
});

test("A full compatibility refresh updates controls without OCR, power, storage or media writes",async()=>{
  const {support,actions,responses,sandbox}=rig("gl");
  Object.assign(responses,{finger:{exist:false},atx:{enabled:true},otg:{enable_camera:false}});
  sandbox.deviceFeatures=()=>({httpsOnly:true,biometric:false,samsung:true,spen:true});
  await support.refresh();
  assert.deepEqual(actions.sort(),["atx","finger","identity","otg","params","stream","updateInfo"]);
  assert.equal(support.context().facts["client.pen"],true);
  assert.equal(support.context().revision,"2.0");
  assert.equal(support.context().configured["video.camera"],false);
  assert.equal(support.check("power.atx"),true);
  assert.equal(support.check("power.fingerbot"),false);
  support.reset();
  sandbox.provider="jet";
  actions.length=0;
  Object.assign(responses,{getUsbDevices:{audio:true,microphone:false},
    getVideoSleepMode:{supported:false},getSupportedVideoCodecs:["h264","h265"]});
  await support.refresh();
  assert(actions.every(k=>k.startsWith("get") || k==="updateInfo"));
  assert.equal(support.context().revision,"");
  assert.equal(support.context().configured["audio.microphone"],false);
  assert.equal(support.check("display.sleep"),false);
  assert.equal(support.check("video.codec"),true);
  assert.equal(support.check("video.privacy"),false);
});

test("Play transport is HTTPS-only even before the first sign-in",()=>{
  const {sandbox,support}=rig("jet");
  sandbox.online=false;
  sandbox.deviceFeatures=()=>({httpsOnly:true});
  assert.equal(support.context().client,"play");
  assert.equal(support.check("connection.http"),false);
});

test("the selected driver routes every shared panel without touching the other KVM",()=>{
  const {sandbox,support}=rig();
  const opened=[];
  for (const name of ["drive","glDevices","diagnostics","jetStorage","jetDevices","jetDiagnostics"])
    sandbox[name]=()=>opened.push(name);
  for (const provider of ["gl","jet","gl"]) {
    sandbox.provider=provider;
    const selected=support.driver();
    selected.storage();
    selected.peripherals();
    selected.diagnostics();
  }
  assert.deepEqual(opened,["drive","glDevices","diagnostics","jetStorage","jetDevices","jetDiagnostics","drive","glDevices","diagnostics"]);
});
