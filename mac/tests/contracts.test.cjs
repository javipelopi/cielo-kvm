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

function mainFixture(link) {
  const handlers = new Map(), replies = [];
  let assets;
  const sender = {
    mainFrame: {}, isDestroyed: () => false, getURL: () => "https://cielo.invalid/index.html",
    send: (_channel, ...args) => replies.push(args),
  };
  const electron = {
    app: {commandLine: {appendSwitch() {}}, setName() {}, setAppUserModelId() {}, whenReady: () => new Promise(() => {})},
    ipcMain: {on: (name, fn) => handlers.set(name, fn)},
    session: {defaultSession: {
      protocol: {handle: (_, fn) => {assets = fn;}},
      on() {}, setPermissionCheckHandler() {}, setPermissionRequestHandler() {},
    }},
  };
  const scope = loadScript("main.cjs", electron, {
    win: {webContents: sender, isDestroyed: () => false},
    activeLink: link,
  });
  vm.runInContext("sessions.set(win.webContents,createSession(win,activeLink));installBridge();localAssets()", scope);
  async function request(value, frame = sender.mainFrame) {
    await handlers.get("app:request")({sender, senderFrame: frame}, JSON.stringify(value));
  }
  return {sender, request, replies, assets};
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
function jetFixture(responses) {
  const sent = [];
  class OfflineJet extends Link {
    async resolve() { return "192.168.0.2"; }
  }
  const link = new OfflineJet({provider:"auto",host:"http://lab.local",allowHttp:true},new Pins(),()=>{});
  link.transport = {
    request(url, options) {
      const req = new EventEmitter();
      req.setTimeout = () => {};
      req.end = body => {
        sent.push({path:new URL(url).pathname,method:options.method,body,headers:options.headers});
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
  const {link,sent} = jetFixture([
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
