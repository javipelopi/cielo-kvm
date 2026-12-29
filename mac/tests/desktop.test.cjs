"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const os = require("node:os");
const path = require("node:path");
const {createRequire} = require("node:module");
const base = path.resolve(__dirname, "..");

function pointerView(bounds, dimensions) {
  const listeners = new Map(), events = [];
  const container = {left: 0, top: 0, width: 1200, height: 820};
  const area = {
    getBoundingClientRect: () => container,
    addEventListener: (name, fn) => listeners.set(name, fn),
    setPointerCapture() {}, closest: () => false,
    classList: {add() {}, remove() {}},
  };
  const video = {
    videoWidth: dimensions[0], videoHeight: dimensions[1],
    getBoundingClientRect: () => bounds,
  };
  const elem = {addEventListener() {}, getAttribute() { return ""; }};
  const nodes = {screen: area, remote: video, plane: area};
  const observer = class {observe() {}};
  const scope = {
    ResizeObserver: observer, MutationObserver: observer,
    document: {getElementById: id => nodes[id] || elem}, addEventListener() {},
    CieloNative: {onEvent() {}}, CieloPlatform: "darwin",
    CieloTuning: {turned: () => false, button: b => b},
    online: true, activeView: "", demo: false, actual: {video: true}, hid: {status: () => "ready"},
    receive: (...args) => events.push(args),
  };
  vm.runInNewContext(fs.readFileSync(path.join(base, "desktop.js"), "utf8"), scope);
  return (clientX, clientY) => {
    events.length = 0;
    listeners.get("pointermove")({target: area, clientX, clientY});
    return events[0];
  };
}

test("Ratón en el centro y cuatro esquinas del vídeo, con bandas verticales y horizontales", () => {
  for (const [bounds, image] of [
    [{left: 38, top: 65, width: 1080, height: 540}, [98,65,960,540]],
    [{left: 38, top: 65, width: 960, height: 700}, [38,145,960,540]],
    [{left: 0, top: 65, width: 965, height: 650}, [0,118.59375,965,542.8125]],
  ]) {
    const move = pointerView(bounds, [1920,1080]);
    const [left, top, width, height] = image;
    assert.deepEqual(move(left + width/2, top + height/2), ["input","move",0,0]);
    for (const col of [0,1]) for (const row of [0,1]) {
      assert.deepEqual(move(left + col*width, top + row*height),
        ["input","move", col ? 32767 : -32768, row ? 32767 : -32768]);
    }
    assert.equal(move(left - 3, top + height/2), undefined);
    assert.equal(move(left + width/2, top + height + 3), undefined);
  }
});

test("Ratón con zoom, desplazamiento y coordenadas CSS fraccionarias", () => {
  // The video has been scaled and panned independently of the outer area.
  const move = pointerView({left: -435.5, top: -185.25, width: 1920, height: 1200}, [1920,1080]);
  assert.deepEqual(move(524.5, 414.75), ["input","move",0,0]);
  for (const x of [0.25, 0.75]) for (const y of [0.25, 0.75]) {
    assert.deepEqual(move(-435.5 + x*1920, -125.25 + y*1080),
      ["input","move",Math.round(x*65535)-32768,Math.round(y*65535)-32768]);
  }
  assert.equal(pointerView({left: 0, top: 0, width: 960, height: 540}, [0,0])(100,100), undefined);
});

// Load only the main process bridge and provide a native dialog test double.
// The request is serialized exactly as the shared JavaScript interface sends it.
function saveFixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cielo-export-"));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  let reply, callback;
  const picker = {path: "", confirm: false, dialogs: 0};
  const session = {verified: true, token: "", closed: false};
  const sender = {
    mainFrame: {}, isDestroyed: () => false, getURL: () => "https://cielo.invalid/index.html",
    send: (_channel, _op, _id, data, error) => { reply = {data, error}; },
  };
  const electron = {
    app: {commandLine: {appendSwitch() {}}, setName() {}, setAppUserModelId() {}, whenReady: () => new Promise(() => {})},
    ipcMain: {on: (name, fn) => { if (name === "app:request") callback = fn; }},
    dialog: {
      async showOpenDialog() { return {canceled:!picker.path,filePaths:[picker.path]}; },
      async showSaveDialog(_window, {defaultPath}) {
        assert.match(defaultPath, /^Cielo-\d{4}-\d{2}-\d{2}T[\d-]+\.(png|webm|bin|json)$/);
        picker.dialogs++;
        return {canceled: !picker.path, filePath: picker.path};
      },
      async showMessageBox() { return {response: picker.confirm ? 1 : 0}; },
    },
  };
  const file = path.join(base, "main.cjs");
  const load = createRequire(file);
  const context = vm.createContext({
    __dirname: base, process, Buffer,
    require: name => name === "electron" ? electron : load(name),
    activeSession: session, windowStub: {isDestroyed: () => false, webContents: sender},
  });
  vm.runInContext(fs.readFileSync(file, "utf8"), context);
  vm.runInContext("sessions.set(windowStub.webContents,createSession(windowStub,activeSession)); installBridge();", context);
  async function save(type, data, extra = {}) {
    reply = null;
    await callback({sender, senderFrame: sender.mainFrame},
      JSON.stringify({id: 1, type, data, ...extra, op: extra.op || "export"}));
    assert.ok(reply);
    return reply;
  }
  return {dir, picker, session, save};
}

const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

test("Exportar solo guarda en la ruta elegida y respeta cancelación y reemplazo", async t => {
  const {dir, picker, session, save} = saveFixture(t);
  const other = path.join(dir, "otro.png");
  assert.equal((await save("png", png)).data.cancelled, true);
  picker.path = path.join(dir, "foto.png");
  assert.equal((await save("png", png, {path: other})).data.ok, true);
  assert.equal(fs.existsSync(other), false);
  assert.equal(fs.readFileSync(picker.path).toString("base64"), png);
  fs.writeFileSync(picker.path, "original");
  assert.equal((await save("png", png)).data.cancelled, true);
  assert.equal(fs.readFileSync(picker.path, "utf8"), "original");
  picker.confirm = true;
  assert.equal((await save("png", png)).data.ok, true);
  assert.equal(fs.readFileSync(picker.path).toString("base64"), png);
  picker.path = other;
  session.token = null;
  assert.match((await save("png", png)).error, /sesión/);
  assert.equal(fs.existsSync(other), false);
});

test("Exportar comprueba formato, extensión, tamaño y el límite del resto del puente", async t => {
  const {dir, picker, save} = saveFixture(t);
  const header = Buffer.from("1a45dfa39f4282847765626d", "hex");
  const video = Buffer.alloc(12 * 1024 * 1024);
  header.copy(video);
  picker.path = path.join(dir, "grabacion.webm");
  assert.equal((await save("webm", video.toString("base64"))).data.ok, true);
  assert.equal(fs.statSync(picker.path).size, video.length);
  const edid = Buffer.alloc(128);
  Buffer.from("00ffffffffffff00", "hex").copy(edid);
  edid[127] = 6;
  picker.path = path.join(dir, "perfil.bin");
  assert.equal((await save("bin", edid.toString("base64"))).data.ok, true);
  const before = picker.dialogs;
  assert.match((await save("webm", video.toString("base64") + "AAAA")).error, /12 MiB/);
  assert.match((await save("webm", "a".repeat(200000), {op: "gl"})).error, /tamaño/);
  for (const [type, data] of [["png","ab%="], ["webm",png], ["jpg",png], ["bin",png], ["png",png + "\n"]])
    assert.ok((await save(type, data)).error);
  assert.equal(picker.dialogs, before);
  picker.path = path.join(dir, "foto.exe");
  assert.match((await save("png", png)).error, /extensión/);
  assert.equal(fs.existsSync(picker.path), false);
});

test("The settings picker accepts bounded UTF-8 JSON on the launch screen", async t => {
  const {dir, picker, session, save} = saveFixture(t);
  session.token = null;
  const text = JSON.stringify({label:"München",settings:"x".repeat(140000)});
  picker.path = path.join(dir,"settings.json");
  assert.equal((await save(null,null,{op:"saveJSON",text})).data.ok,true);
  assert.equal((await save(null,null,{op:"loadJSON"})).data.text,text);
  assert.ok((await save(null,null,{op:"saveJSON",text:"bad"})).error);
  assert.ok((await save(null,null,{op:"saveJSON",text:JSON.stringify("x".repeat(262144))})).error);
  fs.writeFileSync(picker.path," ".repeat(262145));
  assert.ok((await save(null,null,{op:"loadJSON"})).error);
  picker.path = "";
  assert.equal((await save(null,null,{op:"loadJSON"})).data.cancelled,true);
});
