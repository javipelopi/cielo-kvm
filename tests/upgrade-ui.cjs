"use strict";
// From the built 0.9.0 repository, with jsdom 27 installed:
// node tests/upgrade-ui.cjs /path/to/0.8.3
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");
if (!process.argv[2]) throw Error("Usage: node tests/upgrade-ui.cjs ORIGINAL_CHECKOUT");
const baseline = path.resolve(process.argv[2]);
const candidate = process.cwd();
const assets = "app/src/main/assets/";
const read = (root, file) => fs.readFileSync(path.join(root, file), "utf8");
const version = root => read(root, "release/version.txt").trim();
assert.equal(version(baseline), "0.8.3");

function catalog(root) {
  const rows = {};
  for (const file of fs.readdirSync(path.join(root, assets)).filter(name => /^messages-.*\.js$/.test(name)))
    vm.runInNewContext(read(root, assets + file), { CieloI18n: { add(data) { Object.assign(rows, data); } } });
  return JSON.parse(JSON.stringify(rows));
}
const messages = catalog(baseline);
assert.deepEqual(catalog(candidate), messages);
for (const file of fs.readdirSync(path.join(baseline, assets)).filter(name => /\.(css|woff2)$/.test(name)).map(file => assets + file).concat("mac/desktop.css"))
  assert(fs.readFileSync(path.join(baseline, file)).equals(fs.readFileSync(path.join(candidate, file))), file);
console.log(Object.keys(messages).length, "message rows, shared styles, desktop styles and font match");

function open(root, platform, storage) {
  const desktop = platform !== "android";
  const html = read(root, assets + "index.html");
  const dom = new JSDOM(html, { url: "https://cielo.invalid/index.html", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window, context = dom.getInternalVMContext(), errors = [], calls = [];
  const evaluate = source => vm.runInContext(source, context);
  w.addEventListener("error", event => errors.push(event.error?.stack || event.message));
  Object.assign(w, { TextEncoder, TextDecoder, ResizeObserver: class { observe() {} disconnect() {} } });
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.HTMLMediaElement.prototype.play = async () => {};
  w.HTMLMediaElement.prototype.pause = () => {};
  // Prevent animations and background polling from racing the action under test.
  w.requestAnimationFrame = w.setInterval = () => 1;
  for (const [key, value] of Object.entries(storage)) w.localStorage.setItem(key, value);
  let saved, send = (...args) => w.receive(...args);
  function post(raw) {
    const req = JSON.parse(raw);
    calls.push(Object.fromEntries(Object.entries(req).sort(([a],[b])=>a.localeCompare(b))));
    if (!req.id) return;
    const {op,id} = req;
    if (op === "saveJSON") saved = req.text;
    let reply = {ok:true};
    if (op === "loadJSON") reply = {text:saved};
    if (op === "probe") reply.provider = req.host.startsWith("jet.") ? "jet" : "gl";
    if (op === "gl" && req.action === "stream")
      reply.params = {desired_fps:30,h264_bitrate:4275};
    if (op === "gl" && req.action === "edid") reply.edid = edid;
    if (op === "gl" && req.action === "setEdid") edid = req.edid;
    queueMicrotask(() => send("reply", id, reply, op === "login" && req.pass === "fixture-value" ? "Fixture rejected password" : ""));
  }
  if (desktop) {
    const electron = {
      contextBridge: {exposeInMainWorld(name, value) { w[name] = value; }},
      ipcRenderer: {
        send(channel, value) {
          if (channel === "app:request") post(value);
          else calls.push({channel, value});
        },
        removeAllListeners() {},
        on(channel, handler) { send = (...args) => handler({}, ...args); }
      }
    };
    vm.runInNewContext(read(root,"mac/preload.cjs"), {
      process:{platform}, require(name) { assert.equal(name,"electron"); return electron; }
    });
  } else {
    w.CieloNative = {
      post, takeShortcut:() => null, setLanguage: value => calls.push({language:value}),
      deviceFeatures:() => JSON.stringify({apiLevel:36,samsung:true,spen:true,multiSession:true,
        httpsOnly:true,pinShortcut:true,biometric:true,shareTest:true}),
    };
  }
  const scripts = Array.from(w.document.querySelectorAll("script[src]"), el => assets + el.getAttribute("src"));
  if (desktop) scripts.push("mac/desktop.js", "mac/agent-labels.js", "mac/agents.js");
  for (const file of scripts) vm.runInContext(read(root,file), context, {filename:file});
  if (!desktop) w.restoreAndroidDisplay(0);
  // Only replace the transport and media endpoints. Exercise actual settings,
  // confirmation, session setup, persisted values and protocol arguments.
  Object.defineProperties(w.document.querySelector("#remote"),{videoWidth:{value:1920},videoHeight:{value:1080}});
  Object.defineProperty(w.navigator,"mediaDevices",{value:{enumerateDevices:async()=>[]}});
  let edid = evaluate('edidHex(CieloDisplays.encode(CieloDisplays.profiles("gl")[0]))');
  w.startHID = () => evaluate("testHID()");
  w.Conference = class {
    constructor({onState}) { this.onState = onState; this.peers = {}; }
    async configure(settings) {
      this.settings = settings;
      calls.push({media:settings});
      this.onState({video:true, ready:true});
    }
    stop() {}
  };
  w.JetSession = class extends w.Conference {
    constructor(opts) { super(opts); Object.assign(this,w.startHID()); this.link={}; }
    async rpc(method, params) {
      calls.push({method,params});
      if (method === "getUsbDevices") return {microphone:true,camera:true,audio:true,mass_storage:true};
      if (method === "getSupportedVideoCodecs") return ["h264","h265"];
      if (method === "getVideoCodecPreference") return "h264";
      if (method === "getStreamQualityFactor") return 1;
      if (method === "getEDID") return edid;
      if (method === "setEDID") edid=params.edid;
    }
  };
  const build = evaluate("Journey.version");
  assert.equal(build, version(root));
  const get = selector => {
    const el = w.document.querySelector(selector);
    assert(el, selector+" missing in "+evaluate("activeView")+" on "+platform+" "+build);
    return el;
  };
  function snapshot() {
    assert.deepEqual(errors, []);
    const root = w.document.body;
    const form = [...root.querySelectorAll("input,textarea,select")].map(el => [el.id,el.value,el.checked]);
    const html = [...root.children].filter(e => e.tagName !== "SCRIPT").map(e => e.outerHTML);
    return {html, form, storage:{...w.localStorage}, calls, active:w.document.activeElement.id};
  }
  return {
    w, calls, evaluate, get, snapshot, send:(...args) => send(...args), build,
    backup: () => saved, load: text => { saved = text; },
    click(selector) {
      const el = get(selector);
      assert(!el.disabled && !el.closest("[hidden]"), selector+" hidden or disabled in "+evaluate("activeView"));
      el.click();
    },
    edit(selector, value) {
      const el = get(selector);
      el.value = value;
      assert.equal(el.value, value);
      el.dispatchEvent(new w.Event("input", {bubbles:true}));
      el.dispatchEvent(new w.Event("change", {bubbles:true}));
    }
  };
}
function seed(lang) {
  const devices = [
    {network:"lan",provider:"gl",host:"desk.local",user:"fixture-user",name:"Office",unlock:true,mode:"auto",os:"mac"},
    {network:"tail",provider:"jet",host:"jet.example.ts.net",user:"",name:"Lab",unlock:false,mode:"jet",os:"linux"}
  ];
  const shortcut = ["Test","Ctrl K","ControlLeft KeyK"];
  const data = {
    profiles:{lan:{host:"desk.local",user:"fixture-user"},"jet.tail":{host:"jet.example.ts.net"}},
    os:"mac", "os.lan":"mac", "os.jet.tail":"linux", network:"lan", provider:"gl", library:devices,
    opts:{pad:false,reverse:false,ctrl:true,noPreview:true,layout:"ES",linuxLayout:"US-INTL",winLayout:"DE",device:"fixture-camera"},
    "pointer.gl.desk.local@mac.1920x1080":{active:"Work",items:[{name:"Work",fit:[{scale:1,offset:.01},{scale:.9,offset:.1}]}]},
    "custom.shortcuts":[shortcut], "sequences.mac":[{name:"Sample", delay:500, steps:[shortcut]}],
    "tuning.lan.gl.desk.local":{rate:10,armed:true,schedule:{start:"20:00",end:"04:30",days:[6]}},
  };
  return {uiLanguage:lang, ...Object.fromEntries(Object.entries(data).map(([k,v]) => [k,JSON.stringify(v)]))};
}

async function run(platform, lang) {
  let pair = [], count = 0;
  const close = () => { for (const x of pair) x.w.close(); pair=[]; };
  const start = (storage) => {
    close();
    for (const root of [baseline,candidate]) pair.push(open(root,platform,storage));
  };
  const check = async label => {
    await new Promise(resolve => setImmediate(resolve));
    const [old, next] = pair.map(x => JSON.stringify(x.snapshot()).replaceAll(x.build, "<release>"));
    if (old !== next) {
      let pos=0;
      while (pos < old.length && old[pos] === next[pos]) pos++;
      const sample = s => s.slice(Math.max(0,pos-110),pos+180);
      assert.equal(sample(next),sample(old), platform+" "+lang+" after "+label+" offset "+pos);
      assert.fail(label);
    }
    count++;
  };
  const step = async (label, fn) => { for (const x of pair) fn(x); await check(label); };
  const click = async (...buttons) => { for (const selector of buttons) await step(selector,x=>x.click(selector)); };
  const edit = (selector, value) => step(selector,x=>x.edit(selector,value));
  const send = (...args) => step(args.join(" "), x=>x.send(...args));
  const ensure = fn => pair.forEach(x => assert(fn(x),String(fn)));
  try {
    start({});
    await check("first launch");
    await click("#language",'[data-language="'+lang+'"]');
    ensure(x=>x.w.localStorage.uiLanguage===lang && x.w.document.documentElement.lang===lang);
    await click("#help","#close","#firstRun");
    await edit("#contents select","tail");
    await click("#guideNext");
    await edit("#contents input","bad@address");
    await click("#guideNext");
    await edit("#contents input","example.ts.net");
    await click("#guideNext");
    await edit("#contents select","win");
    await click("#targetLayout");
    await edit("#layoutSearch","US");
    await click('[data-layout="US"]',"#guideNext");
    ensure(x=>x.evaluate('net==="tail" && targetOS==="win" && opts.winLayout==="US" && !!verified'));
    await edit("#pass","fixture-value");
    await click("#showPass","#join","#troubleshoot","#report","#contents .primary");
    ensure(x=>!x.backup().includes("fixture-") && JSON.parse(x.backup()).state==="login");
    await click("#editConnection","#hub","#newSession");
    start(seed(lang));
    await check("saved settings");
    await click("#library",".savedRow .round");
    await edit("#contents input","Office Updated");
    await click("#contents .primary","#close","#hub","#privacy","#backup");
    const backup = pair[0].backup();
    assert(!backup.includes("fixture-") && !backup.includes("unlock") && !backup.includes("armed"));
    assert.equal(JSON.parse(backup).devices[0].name, "Office Updated");
    await step("clear and load 0.8.3 backup",x=>{x.w.localStorage.clear(); x.load(backup);});
    await click("#restore","#contents .primary");
    ensure(x=>x.evaluate('savedList().length===2 && opts.winLayout==="DE" && get("custom.shortcuts")[0][2]==="ControlLeft KeyK" && get("sequences.mac")[0].delay===500 && get("pointer.gl.desk.local@mac.1920x1080").active==="Work" && get("tuning.lan.gl.desk.local").rate===10'));
    await click("#hub","#testAssistant",'[data-check="pointer"]',"#testTry");
    ensure(x=>x.evaluate("online && demo"));
    const practice = pair[0].calls.length;
    for (const [x,y] of [[18,21],[82,21],[82,78],[18,78]]) {
      await send("input","move",Math.round(x*655.35)-32768,Math.round(y*655.35)-32768);
      await send("input","button","left",true);
      await send("input","button","left",false);
    }
    ensure(x=>x.get(".practiceMarker").hidden);
    await click("#testResume","#testPass","#testFail");
    await edit("#testIssue","stuck");
    await click("#testRecord","#testSkip","#testBack","#testReview","#testMetrics","#testSave","#close");
    ensure(x=>JSON.parse(x.backup()).results.some(r=>r.issue==="stuck"));
    await click("#t-usb","#contents button","#demoEject","#close","#t-extra","#videoTool");
    await edit("#demoRate","8");
    await click("#demoApply");
    ensure(x=>x.get(".practiceBadge").textContent.includes("8 Mb/s"));
    await click("#t-extra","#powerTool","#contents button","#t-extra","#powerTool","#contents button");
    await click("#t-sliders","#tuningTool","#localCursor","#primaryClick","#fastKeys");
    await edit("#scrollDirection","y");
    await edit("#scrollSpeed","12");
    await click("#jiggleTool");
    await edit("#jiggleFrom","22:00");
    await edit("#jiggleTo","04:00");
    await edit("#jiggleInterval","30");
    await click("#jiggleApply");
    await send("input","wheel",0,2);
    await send("physical","ControlLeft",true);
    await send("physical","KeyC",true);
    await send("physical","KeyC",false);
    await send("physical","ControlLeft",false);
    await click("#jiggleStatus","#jiggleStop","#close","#t-extra");
    await edit("#menuSearch", {en:"scroll direction",es:"direccion de desplazamiento",de:"Bildlaufrichtung",fr:"sens de defilement"}[lang]);
    await click("#menuMatch0","#close");
    for (const os of ["win","linux","ipad","android","bios","mac"]) {
      await click("#target",'[data-os="'+os+'"]',"#doneTarget","#t-keyboard",'[data-code="KeyA"]',"#symbolKeys","#dismissKeys");
    }
    await click("#quick button:last-child","#newShortcut");
    await edit("#shortcutName","Example");
    await click('[data-modifier="ControlLeft"]');
    await edit("#shortcutKey","KeyK");
    await click("#shortcutSave","#quickLaunch","#close","#expand","#handle","#exit");
    ensure(x=>!x.evaluate("online") && !x.calls.slice(practice).some(r=>["probe","login","upload","mount","export","gl","socket"].includes(r.op)));
    const upgraded = {...pair[0].w.localStorage,uiLanguage:lang};
    // Test reports are scoped to the client version. Preserve the old report
    // on disk but expect it to be excluded from the new release's counter.
    const oldLog = upgraded["tests.1.practice"];
    delete upgraded["tests.1.practice"];
    start(upgraded);
    await check("restart from 0.8.3 storage");
    await click("#library","#close","#hub","#privacy","#backup");
    ensure(x=>JSON.parse(x.backup()).keyboard["custom.shortcuts"].at(-1)[0]==="Example");
    await click("#close");
    const next = pair[1];
    next.w.localStorage.setItem("tests.1.practice",oldLog);
    next.click("#hub"); next.click("#testAssistant");
    assert(next.get("#testReview").disabled && next.w.localStorage.getItem("tests.1.practice")===oldLog);
    for (const jet of [false,true]) {
      start(seed(lang));
      await click(jet?"#recentList button:last-child":"#recentList button:first-child");
      await edit("#pass","approved-fixture");
      await click("#join");
      ensure(x=>x.evaluate("online && !demo && actual.video") && x.evaluate("jet()")===jet);
      await click("#t-sliders","#testAssistant","#close","#t-sliders","#cameraSettings",'[data-quality="eco"]','[data-side="user"]',"#close");
      await click("#t-sliders","#tuningTool","#primaryClick","#fastKeys");
      await edit("#scrollSpeed","8");
      await edit("#scrollDirection","x");
      await click("#jiggleTool");
      await edit("#jiggleFrom","23:15");
      await edit("#jiggleTo","03:30");
      await click("#jiggleApply","#jiggleStatus","#jiggleStop","#close");
      await click("#t-extra","#videoTool","#localRotation button:nth-child(2)");
      if (!jet) {
        await edit("#glKbps","3350");
        await edit("#glFPS","24");
        await click("#contents button.secondary:last-of-type, #contents label:has(#glKbps) + button","#contents .primary");
        ensure(x=>x.calls.some(r=>r.action==="video" && r.kbps===3350 && r.fps===24));
        await click("#t-extra","#videoTool");
        await edit("#fecLevel","5");
        await click("#contents button.secondary","#contents .primary");
        ensure(x=>x.calls.some(r=>r.media?.fec===5));
      } else {
        await edit("#contents select","0.5");
        await click("#contents button.secondary","#contents .primary");
        ensure(x=>x.calls.some(r=>r.method==="setStreamQualityFactor" && r.params.factor===0.5));
      }
      await click("#t-extra","#videoTool","#edidTool");
      await edit("#edidChoices",pair[0].get("#edidChoices").options[2].value);
      await click("#edidLoad","#contents .primary","#contents .primary");
      ensure(x=>x.calls.some(r=>r.action==="setEdid" || r.method==="setEDID"));
      await click("#t-sliders","#health","#report","#contents .primary");
      ensure(x=>JSON.parse(x.backup()).state==="ready");
      await click("#exit","#contents .primary");
      const name = jet?"tuning.tail.jet.jet.example.ts.net":"tuning.lan.gl.desk.local";
      ensure(x=>JSON.parse(x.w.localStorage[name]).angle===90 && JSON.parse(x.w.localStorage[name]).schedule.start==="23:15");
      start({...pair[0].w.localStorage});
      await check("restart with device settings");
      await click("#hub","#privacy","#backup");
      ensure(x=>JSON.parse(x.backup()).tuning[name].rate===8);
    }
    console.log(platform,lang,count,"matching UI, storage and host-message checkpoints");
  } finally { close(); }
}
(async () => {
  for (const platform of ["android","darwin","linux","win32"]) for (const lang of ["en","es","de","fr"]) await run(platform, lang);
})().catch(error => { console.error(error); process.exitCode=1; });
