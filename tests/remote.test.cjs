// node --test tests/remote.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const plain = value => JSON.parse(JSON.stringify(value));

function rig(isJet = true) {
  const timers = [], requests = [], prompts = [], notifications = [], window = {};
  function element(tag, text = "") {
    return {
      tag, textContent: text, children: [], value: "",
      append(...children) { this.children.push(...children); },
      remove() { this.hidden = true; },
      setAttribute(name, value) { this[name] = value; },
      removeAttribute(name) { delete this[name]; },
    };
  }
  const section = element("div");
  function field(type, value = "") {
    const node = element(type);
    node.value = value;
    section.append(node);
    return node;
  }
  const btn = (text, click) => Object.assign(element("button", text), { click });
  const model = { job: { status: "idle" }, files: [], media: null, accept: true };
  let panel = 0;
  const call = {
    async rpc(method, params) {
      requests.push({ method, params });
      if (model.fail === method) throw Object.assign(Error("Server error"), {code:-32601});
      switch (method) {
        case "getStorageDownloadState": return model.job;
        case "getVirtualMediaState": return model.media;
        case "listStorageFiles": return { files: model.files };
        case "startStorageDownload":
          return model.job = { status: "downloading", filename: params.filename, received: 0, size: 0 };
        case "cancelStorageDownload": model.job = { status: "cancelled" }; break;
        case "mountWithHTTP": model.media = { source: "HTTP", mode: params.mode }; break;
        case "deleteStorageFile": model.files = model.files.filter(f => f.filename !== params.filename); break;
        default: throw Error("Unexpected RPC: " + method);
      }
    },
  };
  const context = vm.createContext({
    Journey:{version:"0.10.0"}, desktopClient:true, jetUSB:null, otg:{}, provider:isJet?"jet":"gl",
    window, URL, TextEncoder, document: {}, call, section, demo: false, online: true, epoch: 1,
    activeView: "remote", usbBusy: false, jet: () => isJet, family: () => isJet ? "JetKVM" : "GLKVM",
    el: element, btn, previewOnly: () => false, inputBox: () => field("input"),
    choices: (options, value) => field("select", value),
    p: text => section.append(element("p", text)), size: value => value + " B", exclusive() {},
    toast: text => notifications.push(text), row: (_, label, hint, click) => btn(label, click),
    request: async (method, params) => { requests.push({ method, params }); return { ok: true }; },
    async ask(...args) {
      prompts.push(args);
      panel++;
      context.activeView = "";
      model.beforeConfirm?.();
      return model.accept;
    },
    sheet(_, view) { section.children = []; context.activeView = view; panel++; },
    currentPanel() {
      const current = panel;
      return () => current === panel && !!context.activeView;
    },
    jetStorage() { context.sheet("", "jet-storage"); },
    drive() { context.sheet("", "drive"); },
    setTimeout: fn => { timers.push(fn); return timers.length; }, clearTimeout() {},
  });
  for (const file of ["core.js", "input.js", "jet.js", "capabilities.js", "device-support.js", "remote.js"]) {
    const filename = path.resolve(__dirname, "../app/src/main/assets", file);
    vm.runInContext(fs.readFileSync(filename, "utf-8"), context, { filename });
  }
  const get = id => section.children.find(node => node.id === id);
  async function enter(url, type) {
    await window.remoteMedia();
    const input = get("remoteUrl");
    input.value = url;
    input.oninput();
    if (type) {
      const select = get("remoteMode");
      select.value = type;
      select.onchange();
    }
  }
  return { ...window, context, model, requests, prompts, timers, notifications, section, enter, get };
}

test("URLs are HTTP(S) only, without embedded credentials, fragments or control bytes", () => {
  const { JetSession: api } = rig();
  for (const value of ["ftp://host/img.iso", "https://a:b@host/x", "http://@host/x", "https://host/f#",
    "https://host/a%0a", "https://host/test%1f", "https://a\\b/", "https://host/a b", "//host/image",
    "http://localhost/", "http://127.0.0.1/", "http://[::1]/", "https://10.0.0.2:0/a", ""]) {
    assert.throws(() => api.imageUrl(value), undefined, value);
  }
  for (const value of ["https://host/img.iso?version=2", "http://192.168.1.2:8080/disk.img",
    "https://[fd12::aaa]/abc", "https://machine.example.ts.net/ISO/a%20b.iso"]) {
    assert.equal(api.imageUrl(value).href, value);
  }
  for (const file of ["../a.iso", ".temp.iso", "foo.txt", "A\n.img", "a".repeat(241)+".iso"])
    assert.throws(() => api.imageName(file));
  assert.equal(api.imageName("Install.IMG"), "Install.IMG");
  assert.equal(api.imageName("rescue.raw", false), "rescue.raw");
});

test("the RPC layer checks URL and image parameters independently of form validation", async () => {
  const { JetSession } = rig();
  const s = new JetSession({});
  s.state = "ready";
  s.transmit = (_, raw) => {
    const req = JSON.parse(raw);
    s.pending.get(req.id).resolve(req.params);
  };
  s.link = { rpc: {} };
  const url = "https://nas.lan/image.iso";
  await assert.rejects(s.rpc("mountWithHTTP", {url:"file:///x",mode:"CDROM"}));
  await assert.rejects(s.rpc("mountWithHTTP", {url,mode:"raw"}));
  await assert.rejects(s.rpc("mountWithHTTP", {url,mode:"Disk",insecure:true}), /TLS/);
  await assert.rejects(s.rpc("startStorageDownload", {url,filename:"x.img",insecure:true}), /TLS/);
  await assert.rejects(s.rpc("startStorageDownload", {url,filename:"../x.iso"}));
  await assert.rejects(s.rpc("deleteStorageFile", {filename:"../x.incomplete"}));
  assert.deepEqual(await s.rpc("mountWithHTTP", {url,mode:"CDROM"}), {url,mode:"CDROM"});
  assert.deepEqual(await s.rpc("startStorageDownload", {url,filename:"x.iso"}), {url,filename:"x.iso"});
  assert.deepEqual(await s.rpc("deleteStorageFile", {filename:"x.iso.incomplete"}), {filename:"x.iso.incomplete"});
  assert.deepEqual(await s.rpc("setEDID", {edid:""}), {edid:""});
});

test("Comet goes through the native transfer operation only after confirmation", async () => {
  const r = rig(false);
  const url = "http://nas.local/a%20b.iso?version=2";
  await r.enter(url);
  assert.equal(r.get("remoteName").value, "a b.iso");
  assert.equal(r.requests.length, 0);
  await r.get("remoteAction").click();
  assert.match(r.prompts[0][1], /HTTP no cifra/);
  assert.doesNotMatch(r.prompts[0][3], /version=2/);
  assert.deepEqual(plain(r.requests), [{method:"remote",params:{url,name:"a b.iso"}}]);
  assert.equal(r.context.usbBusy, false);
  assert.equal(r.context.activeView, "drive");
});

test("declining confirmation or changing the active KVM prevents a transfer", async () => {
  for (const stale of [false, true]) {
    const r = rig(false);
    r.model.accept = stale;
    if (stale) r.model.beforeConfirm = () => { r.context.epoch++; };
    await r.enter("https://nas.lan/file.iso");
    await r.get("remoteAction").click();
    assert.equal(r.requests.length, 0);
  }
});

test("JetKVM reads either optical or disk media by range without a stored file", async () => {
  for (const mode of ["CDROM", "Disk"]) {
    const r = rig();
    const url = "https://nas.lan/download?id=4";
    await r.enter(url, mode);
    assert.equal(r.get("remoteName").hidden, true);
    await r.get("remoteAction").click();
    assert.deepEqual(plain(r.requests.filter(v => v.method === "mountWithHTTP")), [
      { method:"mountWithHTTP", params:{url,mode} },
    ]);
    assert.equal(r.requests.some(v => v.method === "startStorageDownload"), false);
    assert.equal(r.context.activeView, "jet-storage");
  }
});

test("a mount or partial upload appearing before submit is preserved", async () => {
  for (const mode of ["Disk", "save"]) {
    const r = rig();
    await r.enter("https://nas.lan/system.img", mode);
    r.model.files = [{filename:"system.img.incomplete",size:123}];
    r.model.media = { mode:"CDROM" };
    await r.get("remoteAction").click();
    assert.equal(r.requests.some(v => ["startStorageDownload","mountWithHTTP"].includes(v.method)), false);
    assert.equal(r.context.usbBusy, false);
    assert.equal(r.notifications.length, 1);
  }
});

test("firmware without storage downloads still offers HTTP streaming", async () => {
  const r = rig();
  r.model.fail = "getStorageDownloadState";
  await r.enter("https://nas.lan/system.iso");
  assert.equal(r.get("remoteMode").value, "CDROM");
  assert.equal(r.get("remoteName").hidden, true);
  await r.get("remoteAction").click();
  assert.equal(r.model.media.mode, "CDROM");
});

test("an old cancel button never cancels a replacement download", async () => {
  const r = rig();
  r.model.job = {status:"downloading",filename:"one.iso",received:1200,size:4200};
  await r.jetDownloadStatus();
  const cancel = r.section.children.at(-1).children.find(v => v.textContent === "Cancelar descarga");
  r.model.job = {status:"downloading",filename:"two.iso",received:1500,size:4200};
  await assert.rejects(cancel.click(), /cambiado/);
  assert.equal(r.requests.some(v => v.method === "cancelStorageDownload"), false);
  assert.equal(r.context.usbBusy, false);
});

test("JetKVM download shows progress, reconnects to the active job and can cancel", async () => {
  const r = rig();
  await r.enter("https://nas.lan/recovery.iso", "save");
  await r.get("remoteAction").click();
  assert.equal(r.context.activeView, "remote-job");
  assert.equal(r.model.job.filename, "recovery.iso");
  assert.equal(r.context.usbBusy, false);
  r.model.job = {...r.model.job,received:100,size:200};
  await r.timers.shift()();
  const text = r.section.children.at(-1).children[1].textContent;
  assert.match(text, /50 %/);
  r.context.jetStorage();
  await r.timers.shift()();
  assert.equal(r.timers.length, 0);
  await r.jetDownloadStatus();
  const cancel = r.section.children.at(-1).children.find(v=>v.textContent==="Cancelar descarga");
  await cancel.click();
  assert.equal(r.model.job.status, "cancelled");
  assert.equal(r.context.usbBusy, false);
});

test("delete requires approval, unchanged metadata, unmounted media and no active download", async () => {
  for (const variant of ["changed", "mounted", "cancel", "busy", "allow"]) {
    const r = rig();
    const item = {filename:"disk.img.incomplete",size:22,createdAt:"now"};
    r.model.files = [{...item}];
    const button = r.jetDeleteAction(item);
    if (variant === "changed") r.model.files[0].createdAt = "later";
    if (variant === "mounted") r.model.media = {mode:"Disk"};
    if (variant === "cancel") r.model.accept = false;
    if (variant === "busy") r.model.job = {status:"downloading",filename:"disk.img"};
    if (["allow","cancel"].includes(variant)) await button.click();
    else await assert.rejects(button.click());
    assert.equal(r.model.files.length, variant === "allow" ? 0 : 1);
    assert.equal(r.prompts.length, 1);
    assert.equal(r.context.usbBusy, false);
  }
});
