"use strict";
// Offline regression tests for the compiled desktop entry points.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {EventEmitter} = require("node:events");
const {createRequire} = require("node:module");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {Readable} = require("node:stream");
const vm = require("node:vm");
const {Link, Pins} = require("../net.cjs");
const base = path.resolve(__dirname, "..");

function loadScript(name, electron, context = {}) {
  const file = path.join(base, name);
  const load = createRequire(file);
  const scope = vm.createContext({
    __dirname: base, process, Buffer, URL, Request, Response,
    require: name => name === "electron" ? electron : load(name),
    ...context,
  });
  vm.runInContext(fs.readFileSync(file, "utf8"), scope, {filename: file});
  return scope;
}

test("The preload exposes exactly the declared methods and removes IPC event objects", () => {
  const page = {}, calls = [];
  const ipc = new EventEmitter();
  ipc.send = (...args) => calls.push(args);
  loadScript("preload.cjs", {
    contextBridge: {exposeInMainWorld: (name, value) => {page[name] = value;}},
    ipcRenderer: ipc,
  });
  assert.deepEqual(Object.keys(page).sort(), ["CieloDesktop", "CieloNative", "CieloPlatform"]);
  const bridge = page.CieloNative;
  assert.deepEqual(Object.keys(bridge).sort(),
    ["agentReply", "drop", "firstId", "onEvent", "post", "send", "setLanguage", "socket"]);
  bridge.setLanguage("de");
  bridge.post('{"id":2,"op":"otg"}');
  bridge.socket(3, "/pion/ws");
  bridge.send(3, "AQ==", true);
  bridge.drop(3);
  bridge.agentReply("ticket", false);
  assert.deepEqual(calls, [
    ["app:language","de"], ["app:request",'{"id":2,"op":"otg"}'], ["app:socket",3,"/pion/ws"],
    ["app:send",3,"AQ==",true], ["app:drop",3], ["app:agentReply","ticket",false],
  ]);
  const seen = [];
  bridge.onEvent(() => assert.fail("obsolete handler"));
  bridge.onEvent((...args) => seen.push(args));
  ipc.emit("app:event", {sender: ipc}, "socket", 3, "close", 1000);
  assert.deepEqual(seen, [["socket",3,"close",1000]]);
});

function mainFixture(link, readClipboard = () => assert.fail("unexpected clipboard read")) {
  const handlers = new Map(), replies = [];
  let assets, check, grant;
  const sender = {
    mainFrame: {}, isDestroyed: () => false, getURL: () => "https://cielo.invalid/index.html",
    // Electron serializes replies. An unresolved Promise cannot cross IPC.
    send: (_channel, ...args) => { structuredClone(args); replies.push(args); },
  };
  const electron = {
    app: {commandLine: {appendSwitch() {}}, setName() {}, setAppUserModelId() {}, whenReady: () => new Promise(() => {})},
    clipboard: {readText:readClipboard},
    ipcMain: {on: (name, fn) => handlers.set(name, fn)},
    BrowserWindow: {fromWebContents: () => win},
    systemPreferences: {askForMediaAccess: async () => true},
    session: {defaultSession: {
      protocol: {handle: (_, fn) => {assets = fn;}},
      on() {}, setPermissionCheckHandler(fn) {check = fn;}, setPermissionRequestHandler(fn) {grant = fn;},
    }},
  };
  const win = {
    webContents: sender, isDestroyed: () => false,
    isVisible: () => true, isMinimized: () => false, isFocused: () => true,
  };
  const scope = loadScript("main.cjs", electron, {win, activeLink: link});
  vm.runInContext("sessions.set(win.webContents,createSession(win,activeLink));installBridge();localAssets()", scope);
  async function request(value, frame = sender.mainFrame) {
    await handlers.get("app:request")({sender, senderFrame: frame}, JSON.stringify(value));
  }
  return {sender, request, replies, assets, handlers, check, grant, win};
}

test("Main validates the sender and every command before dispatch", async () => {
  const delivered = [];
  const {request, replies, sender} = mainFixture({
    command: a => { delivered.push(a.op); return "ok"; },
    close: () => assert.fail("malformed probe replaced the connection"),
  });
  await request({op:"state",id:1}, {});
  await request({op:"state",id:"1"});
  await request(null);
  assert.equal(replies.length, 0);
  for (const entry of [
    {op:"gl", action:"print", text:42}, {op:"gl", action:"power", button:[]},
    {op:"probe", host:{}, provider:"auto"}, {op:"probe", host:"my-kvm", allowHttp:"true"},
    {op:"login", pass:[]}, {op:"enable", key:"enable_camera", value:1},
    {op:"remote", url:"http://my-kvm", name:["not a filename"]}, {op:"other"},
  ]) {
    await request({...entry,id:2});
    const [event,id,value,error] = replies.pop();
    assert.equal(event,"reply");
    assert.equal(id,2);
    assert.equal(value,null);
    assert.match(error,/Operación/);
  }
  assert.equal(delivered.length,0);
  await request({op:"state",id:3});
  assert.deepEqual(replies.pop(),["reply",3,"ok",""]);
  sender.getURL = () => "https://example.invalid/index.html";
  await request({op:"state",id:4});
  assert.deepEqual(delivered,["state"]);
});

test("Updates work without a KVM and the renderer cannot supply a URL or a destination", async t => {
  const {request, replies} = mainFixture(null);
  const network = t.mock.method(globalThis, "fetch", () => assert.fail("unexpected network request"));
  await request({op:"updateInfo",id:1});
  const [, , info, error] = replies.pop();
  assert.equal(error, "");
  assert.equal(info.channel, "desktop");
  assert.equal(info.installed.replace(/-final$/, ""), require("../package.json").version);
  assert.match(info.target, /^(macOS (arm64|x64)|Windows x64|Linux x64)$/);
  for (const op of ["updateInfo", "checkUpdate", "downloadUpdate"]) {
    await request({op,id:2,url:"https://example.invalid",filePath:"other.zip"});
    assert.match(replies.pop()[3], /Operación/);
  }
  assert.equal(network.mock.callCount(), 0);
});

test("Rejected updates report verification failure without exposing internal details or quitting", async t => {
  const {DesktopUpdates, UpdateVerificationError} = require("../updates.cjs");
  const {request, replies} = mainFixture(null);
  t.mock.method(DesktopUpdates.prototype, "install", async () => {
    throw new UpdateVerificationError("internal details");
  });
  await request({op:"downloadUpdate",id:1});
  const [, id, result, error] = replies.pop();
  assert.equal(id, 1);
  assert.equal(error, "");
  assert.deepEqual({...result}, {cancelled:true, verificationFailed:true});
});

test("The asset handler serves the local page only and blocks unknown extensions", async () => {
  const {assets} = mainFixture(null);
  for (const url of ["https://example.invalid/index.html", "https://cielo.invalid/main.cjs",
    "https://cielo.invalid/sub/index.html", "https://cielo.invalid/page.constructor"]) {
    assert.equal((await assets(new Request(url))).status, 403);
  }
  const res = await assets(new Request("https://cielo.invalid/index.html"));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.match(await res.text(), /<script src="desktop\.js"><\/script>/);
});

test("A pending media transfer serializes competing USB changes in its own session", async () => {
  let complete;
  const calls = [];
  const {request,replies} = mainFixture({
    command: a => {
      calls.push(a.op);
      if (a.op === "remote") return new Promise(resolve => {complete=resolve;});
      return "done";
    },
  });
  const first = request({id:1,op:"remote",name:"image.iso",url:"https://images.invalid/image.iso"});
  await request({id:2,op:"mount"});
  assert.match(replies.pop()[3], /USB/);
  assert.deepEqual(calls,["remote"]);
  complete("saved");
  await first;
  await request({id:3,op:"mount"});
  assert.deepEqual(calls,["remote","mount"]);
  assert.deepEqual(replies,[["reply",1,"saved",""],["reply",3,"done",""]]);
});

test("Existing desktop trust files survive migration and ambiguous records fail closed", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"cielo-pins-"));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  const file = path.join(dir,"huellas.json");
  const item = ["https://lab.local:7443", "ab".repeat(32)];
  fs.writeFileSync(file, JSON.stringify([item]));
  const pins = new Pins(file);
  assert.equal(pins.expected(new URL(item[0]),{provider:"auto"}), item[1]);
  assert.throws(() => pins.expected(new URL("http://lab.local"),{provider:"jet",allowHttp:true}));
  for (const records of [[item,item], [[item[0],"broken"]], [["http://lab.local",item[1]]], [{}]]) {
    const text = JSON.stringify(records);
    fs.writeFileSync(file,text);
    assert.throws(() => new Pins(file));
    assert.equal(fs.readFileSync(file,"utf8"),text);
  }
});

// Exercise the real HTTP state machine with in-memory response streams. This
// runs without opening a listening port, independently of the TLS fixture tests.
function transportFixture(responses, params = {provider:"auto",host:"http://lab.local",allowHttp:true}) {
  const sent = [];
  class OfflineLink extends Link {
    async resolve() { return "192.168.0.2"; }
  }
  const link = new OfflineLink(params,new Pins(),()=>{});
  link.transport = {
    request(url, options, callback) {
      const req = new EventEmitter();
      if (callback) req.once("response",callback);
      req.setTimeout = () => {};
      req.end = body => {
        const target = new URL(url);
        sent.push({path:target.pathname + target.search,method:options.method,body,headers:options.headers});
        const [status,payload,headers] = responses.shift();
        const res = Readable.from([Buffer.from(JSON.stringify(payload))]);
        res.statusCode=status;
        res.headers={"content-type":"application/json",...headers};
        req.emit("response",res);
        req.emit("close");
      };
      return req;
    },
  };
  return {link,sent};
}

test("JetKVM login is scoped to a verified device and closes its local session", async () => {
  const {link,sent} = transportFixture([
    [200,{isSetup:true,sku:"JetKVM-v1"}], [401,{}],
    [200,{},{"set-cookie":["authToken=offline-fixture; HttpOnly"]}],
    [200,{authMode:"password",deviceId:"office"}], [200,{}],
  ]);
  await assert.rejects(link.login({pass:"fixture"}));
  assert.deepEqual(await link.probe(), {provider:"jet",ok:true});
  assert.equal((await link.login({pass:"fixture"})).deviceId,"office");
  await link.close();
  assert.deepEqual(sent.map(r=>[r.method,r.path]),[
    ["GET","/device/status"], ["GET","/device"], ["POST","/auth/login-local"],
    ["GET","/device"], ["POST","/auth/logout"],
  ]);
  for (const req of sent.slice(0,3)) assert.equal(req.headers.Cookie,undefined);
  for (const req of sent.slice(3)) assert.equal(req.headers.Cookie,"authToken=offline-fixture");
  assert.equal(link.token,null);
  assert.equal(link.verified,false);
  await assert.rejects(link.login({pass:"fixture"}));
  assert.equal(sent.length,5);
});

test("A JSON acknowledgement with a cookie still requires JetKVM to confirm the session", async () => {
  for (const authMode of ["password", "noPassword"]) {
    const {link,sent} = transportFixture([
      [200,{isSetup:true,sku:"JetKVM-v1"}], [401,{}],
      [200,"OK",{"set-cookie":["authToken=offline-fixture; HttpOnly"]}],
      [200,{authMode,deviceId:"office"}], [200,{}],
    ]);
    await link.probe();
    if (authMode === "password") assert.equal((await link.login({pass:"fixture"})).deviceId,"office");
    else await assert.rejects(link.login({pass:"fixture"}));
    assert.equal(sent.at(-1).path,"/device");
    assert.equal(sent.at(-1).headers.Cookie,"authToken=offline-fixture");
    await link.close();
  }
});

test("Main forwards all Comet tools and fields to the expected HTTP routes", async () => {
  const responses = [];
  const {link,sent} = transportFixture(responses, {provider:"gl",host:"lab.local"});
  link.verified = true;
  const {request,replies} = mainFixture(link);
  let id = 0;
  async function invoke(command, expected) {
    const offset = sent.length;
    for (const [,,payload = {}] of expected) responses.push([200,{ok:true,result:payload}]);
    await request({...command, id:++id});
    const [event,ticket,result,error] = replies.pop();
    assert.equal(event,"reply");
    assert.equal(ticket,id);
    assert.equal(error,"",JSON.stringify(command));
    assert.equal(sent.length - offset,expected.length);
    for (const [i,[route,body]] of expected.entries()) {
      const req = sent[offset+i];
      assert.equal(req.path,"/api/"+route);
      assert.equal(req.method,body === undefined ? "GET" : "POST");
      assert.equal(req.body,body);
      if (body !== undefined) {
        assert.equal(req.headers.Origin,"https://lab.local");
        assert.equal(req.headers["Content-Length"],Buffer.byteLength(body));
      }
      assert.equal(req.headers.Cookie,route.startsWith("auth/") ? undefined : "auth_token=fixture");
    }
    return result;
  }

  const first = await invoke({op:"login",user:"lab admin",pass:"p+ss"},[
    ["auth/login","user=lab+admin&passwd=p%2Bss",{two_step_required:true,two_step_token:"approval"}],
  ]);
  assert.equal(first.pending,true);
  const final = await invoke({op:"complete"},[["auth/two_step_complete","two_step_token=approval",{token:"fixture"}]]);
  assert.equal(final.ok,true);

  const edidBytes = Buffer.alloc(128);
  Buffer.from("00ffffffffffff00","hex").copy(edidBytes);
  edidBytes[18] = 1;
  edidBytes[19] = 4;
  edidBytes[127] = -edidBytes.reduce((sum,n) => sum+n,0) & 255;
  const edid = edidBytes.toString("hex");
  const gl = (action, routes, fields = {}) => invoke({op:"gl",action,...fields},routes);
  for (const [action,route] of Object.entries({
    identity:"upgrade/version", info:"info?fields=system", stream:"streamer", params:"system/get_param",
    capability:"system/capability", atx:"atx", finger:"fingerbot/exist", wol:"wol/list",
    keymaps:"hid/keymaps", fingerClick:"fingerbot/click?press_time=500&angle_enum=1",
  })) await gl(action, [[route]]);
  assert.equal((await gl("ocr",[["streamer/snapshot?ocr=true",undefined,"readable"]])).text,"readable");
  assert.equal((await gl("edid",[["upgrade/get_edid",undefined,{edid}]])).edid,edid);
  assert.equal((await gl("edidList",[["upgrade/edid_list",undefined,[{edid}]]])).entries[0].edid,edid);
  await gl("setEdid",[["upgrade/edid",JSON.stringify({edid})]],{edid});
  await gl("resetUSB",[["msd"],["system/reinit_udc",""]]);
  await gl("resetVideo",[["streamer/reset",""]]);
  await gl("resetHid",[["hid/reset",""]]);
  await gl("wake",[["wol/wake?mac=00%3A11%3A22%3A33%3A44%3A55",""]],{mac:"00:11:22:33:44:55"});
  await gl("power",[["atx/click?button=power_long",""]],{button:"power_long"});
  await gl("video",[["streamer/set_params?desired_fps=60&h264_bitrate=7500",""]],{fps:60,kbps:7500});
  await gl("privacy",[["system/set_param?privacy_enable=false",""]],{value:false});
  await gl("print",[["hid/print?limit=4096&slow=true&keymap=es","niño"]],{text:"niño",keymap:"es"});

  await invoke({op:"otg"},[["system/otg_functions?wait_ready=false"]]);
  await invoke({op:"fec"},[["streamer/set_params?gl_webrtc=false",""]]);
  await invoke({op:"state"},[["msd"]]);
  for (const key of ["enable_mic","enable_camera","start_flash","start_cdrom"])
    await invoke({op:"enable",key,value:false},[["msd"],["system/otg_functions?"+key+"=false",""]]);
  const media = {storage:{images:{"boot disk.iso":{complete:true}}},online:true,drive_partition:{connected:false}};
  const msd = ["msd",undefined,media];
  await invoke({op:"mount"},[msd,["msd/partition_connect?path=%2Fdev%2Fblock%2Fby-name%2Fmedia",""]]);
  await invoke({op:"eject"},[["msd",undefined,{drive_partition:{connected:true}}],["msd/partition_disconnect",""]]);
  for (const disk of [true,false]) {
    await invoke({op:"disc",name:"boot disk.iso",disk},[
      msd,["msd/set_params?image=boot%20disk.iso&cdrom="+(disk ? 0 : 1)+"&rw=0",""],["msd/set_connected?connected=1",""],
    ]);
    await invoke({op:"ejectDisc"},[["msd",undefined,{drive:{connected:true}}],["msd/set_connected?connected=0",""]]);
  }
  await invoke({op:"remove",name:"boot disk.iso"},[msd,["msd/remove?image=boot%20disk.iso",""]]);
  responses.push([200,{}]);
  await link.close();
  assert.equal(sent.at(-1).path,"/api/auth/logout");
});

test("Desktop permission checks and IPC route actions apply only to the owning window", async () => {
  const calls = [];
  const {sender,handlers,check,grant,win,request} = mainFixture({
    open: (...args) => calls.push(["open",...args]),
    send: (...args) => calls.push(["send",...args]),
    drop: (...args) => calls.push(["drop",...args]),
    close: () => calls.push(["close"]),
  });
  sender.setIgnoreMenuShortcuts = value => calls.push(["layout",value]);
  win.setFullScreen = value => calls.push(["full",value]);
  const origin = "https://cielo.invalid", frame = {isMainFrame:true};
  for (const type of ["media","speaker-selection"]) {
    assert.equal(check(sender,type,origin,frame),true);
    assert.equal(check(sender,type,origin+"/",frame),true);
    assert.equal(check(sender,type,origin+"/",{isMainFrame:false}),false);
    assert.equal(check(null,type,origin+"/",frame),false);
    for (const other of ["https://other.invalid",origin+".other.invalid/",origin+":444/","null"])
      assert.equal(check(sender,type,other,frame),false);
  }
  for (const type of ["geolocation","display-capture","clipboard-read"])
    assert.equal(check(sender,type,origin+"/",frame),false);
  function permission(mediaTypes,isMainFrame = true,type = "media") {
    return new Promise(resolve => grant(sender,type,resolve,{mediaTypes,isMainFrame}));
  }
  assert.equal(await permission(["audio","video"]),true);
  assert.equal(await permission(["video"],false),false);
  assert.equal(await permission(["display"]),false);
  assert.equal(await permission([]),false);
  assert.equal(await permission(undefined,true,"speaker-selection"),true);
  assert.equal(await permission(undefined,false,"speaker-selection"),false);
  assert.equal(await permission(["audio"],true,"display-capture"),false);
  win.isMinimized = () => true;
  assert.equal(await permission(["audio"]),false);
  assert.equal(await permission(undefined,true,"speaker-selection"),false);

  for (const [channel,...args] of [
    ["app:socket",1,"/api/ws?stream=0"],["app:send",1,"AQ==",true],["app:send",1,"hello",false],["app:drop",1],
  ]) {
    handlers.get(channel)({sender,senderFrame:{}},...args);
    handlers.get(channel)({sender,senderFrame:sender.mainFrame},...args);
  }
  await request({op:"layout",show:true});
  await request({op:"fullscreen",value:true});
  await request({op:"disconnect"});
  assert.deepEqual(calls,[
    ["open",1,"/api/ws?stream=0"],["send",1,"AQ==",true],["send",1,"hello",false],["drop",1],
    ["layout",true],["full",true],["layout",false],["close"],
  ]);
});

test("Only macOS app hide notifications pause all windows, alongside system sleep and lock", () => {
  for (const platform of ["darwin","win32","linux"]) {
    const notifications=new Map(), powerMonitor=new EventEmitter(), calls=[];
    const app={commandLine:{appendSwitch(){}}, setName(){}, setAppUserModelId(){},
      whenReady:()=>new Promise(()=>{})};
    const systemPreferences={subscribeLocalNotification:(name,fn)=>notifications.set(name,fn)};
    const scope=loadScript("main.cjs",{app,systemPreferences,powerMonitor},{
      process:{platform}, calls,
    });
    vm.runInContext(`
      for (const id of [1,2]) sessions.set({},{
        background:()=>calls.push(-id),foreground:()=>calls.push(id)
      });
      installLifecycle();
    `,scope);
    if (platform==="darwin") {
      notifications.get("NSApplicationDidHideNotification")();
      notifications.get("NSApplicationDidUnhideNotification")();
      assert.deepEqual(calls.splice(0),[-1,-2,1,2]);
    } else assert.equal(notifications.size,0);
    powerMonitor.emit("suspend");
    powerMonitor.emit("resume");
    powerMonitor.emit("lock-screen");
    powerMonitor.emit("unlock-screen");
    assert.deepEqual(calls,[-1,-2,1,2,-1,-2,1,2]);
  }
});

test("An oversized export rejected before parsing still settles the requesting page's promise", async () => {
  const {sender,handlers,replies} = mainFixture(null);
  const event = {sender,senderFrame:sender.mainFrame};
  let delivered;
  const window = {CieloNative:{post: message => {delivered=handlers.get("app:request")(event,message);}}};
  const bundle = fs.existsSync(path.join(base,"assets")) ? path.join(base,"assets") :
    path.resolve(base,"../app/src/main/assets");
  const page = vm.createContext({window});
  vm.runInContext(fs.readFileSync(path.join(bundle,"bridge.js"),"utf8"),page);
  const result = vm.runInContext(
    'request("export",{type:"webm",data:"A".repeat(16*1024*1024+1024)}).catch(e=>e.message)', page);
  await delivered;
  assert.equal(replies.length,1,"An early size rejection must include the request ID");
  window.receive(...replies[0]);
  assert.match(await result,/12 MiB/);
});

test("Desktop shortcut handling releases keys on Command-up and keeps horizontal scrolling local", () => {
  const keyboard = new Map(), mouse = new Map(), quickListeners = new Map(), calls = [];
  const quick = {scrollWidth:600,clientWidth:200,scrollLeft:0,addEventListener:(k,f)=>quickListeners.set(k,f)};
  const area = {
    addEventListener:(k,f)=>mouse.set(k,f),closest:()=>false,setPointerCapture(){},
    getBoundingClientRect:()=>({left:0,top:0,width:640,height:480}),
  };
  const elements = {quick,screen:area,plane:area};
  let hostEvent;
  const page = loadScript("desktop.js",null,{
    document:{getElementById:id=>elements[id] ?? {getAttribute:()=>""}},
    addEventListener:(k,f)=>keyboard.set(k,f),
    CieloNative:{onEvent:f=>{hostEvent=f;}}, CieloPlatform:"darwin",
    CieloTuning:{button:value=>value},
    keys:{held:new Set(["KeyA","AltLeft","ShiftRight","ControlLeft","KeyB"]),physical:(...args)=>calls.push(args)},
    hid:{status:()=>"ready",button:(...args)=>calls.push(args)},
    online:true,demo:true,activeView:"shortcuts",
    receive:(...args)=>calls.push(args),
  });
  const preventDefault = () => calls.push(["preventDefault"]);
  keyboard.get("keydown")({key:"Escape",preventDefault});
  keyboard.get("keyup")({code:"MetaLeft",metaKey:true});
  keyboard.get("keyup")({code:"MetaRight",metaKey:false});
  quickListeners.get("wheel")({deltaY:2,deltaMode:1,preventDefault});
  assert.equal(quick.scrollLeft,60);
  assert.deepEqual(calls,[["preventDefault"],["back"],["KeyA",false],["KeyB",false],["preventDefault"]]);
  calls.length=0;
  page.activeView="";
  mouse.get("pointerdown")({target:area,clientX:320,clientY:240,button:0,ctrlKey:true,pointerId:1,preventDefault});
  hostEvent("release");
  assert.deepEqual(calls,[["preventDefault"],["input","move",0,0],["input","button","right",true],["right",false],["release"]]);
});

test("Clipboard reads stay local to the authenticated, focused session", async () => {
  let reads=0;
  const link={verified:true,token:null};
  const {request,replies,win}=mainFixture(link,async ()=>++reads===1 ? "data" : "x".repeat(4097));
  const input={op:"clipboardText",id:9};
  await request(input);
  assert.equal(replies.pop()[2],null);
  link.token="ready";
  await request(input,{});
  await request({...input,path:"unknown"});
  assert.equal(replies.pop()[2],null);
  win.isFocused=()=>false;
  await request(input);
  assert.equal(replies.pop()[2],null);
  assert.equal(reads,0);
  win.isFocused=()=>true;
  await request(input);
  assert.equal(replies.pop()[2].text,"data");
  await request(input);
  const tooLong=replies.pop()[2];
  assert.equal(tooLong.tooLong,true);
  assert.equal(tooLong.text,undefined);
  assert.equal(reads,2);
});

test("Desktop paste waits for Electron and discards stale or failed reads", async () => {
  for (const change of ["focus","session","reject","none"]) {
    const link={verified:true,token:"ready",close:async()=>{}};
    const read=Promise.withResolvers();
    const {request,replies,win}=mainFixture(link,()=>read.promise);
    const pending=request({op:"clipboardText",id:10});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(replies.length,0);
    if (change==="focus") win.isFocused=()=>false;
    if (change==="session") await request({op:"disconnect"});
    if (change==="reject") read.reject(new Error("private clipboard error"));
    else read.resolve("hola");
    await pending;
    assert.equal(replies.length,1);
    const [event,id,data,error]=replies[0];
    assert.equal(event,"reply");
    assert.equal(id,10);
    if (change==="none") {
      assert.equal(data.text,"hola");
      assert.equal(error,"");
    } else {
      assert.equal(data,null);
      assert.ok(error);
      assert.doesNotMatch(error,/hola|private clipboard error/);
    }
  }
});
