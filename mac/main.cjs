"use strict";
const {app, BrowserWindow, Menu, ipcMain, dialog, shell, session, systemPreferences, powerMonitor, powerSaveBlocker} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const {randomUUID} = require("node:crypto");
const {Link, Pins, address, filename, validateEdid, Failure, reason} = require("./net.cjs");
const ORIGIN = "https://cielo.invalid";
const START = ORIGIN + "/index.html";
const assets = fs.existsSync(path.join(__dirname, "assets"))
  ? path.join(__dirname, "assets") : path.resolve(__dirname, "../app/src/main/assets");
const messages = require(path.join(assets, "messages-native.js"));
let language = "en";
function tr(text, ...args) {
  const translated = messages[text]?.[["en", "de", "fr"].indexOf(language)] ?? text;
  return translated.replace(/\{(\d+)\}/g, (_, index) => args[index]);
}
const desktopLabel = require("./agent-labels.js");
const {openAgent} = require("./agents.cjs");
let pins;
const sessions = new Map();
function trusted(wc) {
  return sessions.has(wc) && !wc.isDestroyed() && wc.getURL() === START;
}
function valid(event) {
  return trusted(event.sender) && event.senderFrame === event.sender.mainFrame;
}
function localAssets() {
  const ses = session.defaultSession;
  const types = {html: "text/html; charset=utf-8", css: "text/css", js: "text/javascript",
    woff2: "font/woff2", png: "image/png", svg: "image/svg+xml"};
  ses.protocol.handle("https", async req => {
    const url = new URL(req.url);
    const name = url.pathname.slice(1);
    const type = types[path.extname(name).slice(1)];
    if (url.origin !== ORIGIN || req.method !== "GET" || !/^[a-zA-Z0-9_.-]+$/.test(name) || !type)
      return new Response(null, {status: 403});
    try {
      const dir = ["desktop.css", "desktop.js", "agents.js", "agent-labels.js"].includes(name) ? __dirname : assets;
      let data = await fs.promises.readFile(path.join(dir, name));
      if (name === "index.html") data = data.toString("utf8")
        .replace("</head>", '<link rel="stylesheet" href="desktop.css"></head>')
        .replace("</body>", '<script src="desktop.js"></script><script src="agent-labels.js"></script><script src="agents.js"></script></body>');
      return new Response(data, {headers: {
        "Content-Type": type, "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
        "Permissions-Policy": "camera=(self), microphone=(self), geolocation=(), display-capture=()",
      }});
    } catch { return new Response(null, {status: 404}); }
  });
  ses.setPermissionCheckHandler((wc, permission, origin) =>
    trusted(wc) && origin === ORIGIN && permission === "media");
  ses.setPermissionRequestHandler(async (wc, permission, callback, details) => {
    const kinds = details.mediaTypes || [];
    if (!trusted(wc) || permission !== "media" || !details.isMainFrame ||
      !kinds.length || !kinds.every(k => ["audio", "video"].includes(k))) return callback(false);
    try {
      if (process.platform === "darwin") for (const kind of kinds) {
        const granted = await systemPreferences.askForMediaAccess(kind === "audio" ? "microphone" : "camera");
        if (!granted) return callback(false);
      }
      const win = BrowserWindow.fromWebContents(wc);
      callback(trusted(wc) && win && win.isVisible() && !win.isMinimized());
    } catch { callback(false); }
  });
  ses.on("will-download", event => event.preventDefault());
}
const MAX_EXPORT = 12 * 1024 * 1024;
const MAX_ENCODED = 4 * Math.ceil(MAX_EXPORT / 3);
const MAX_MESSAGE = 128 * 1024;
const MAX_JSON = 256*1024;
function validateJSON(text) {
  const invalid = "El archivo no tiene un formato válido.";
  if (typeof text !== "string" || Buffer.byteLength(text) > MAX_JSON) throw new Failure(invalid);
  try { JSON.parse(text); } catch { throw new Failure(invalid); }
}
function exportBytes(type, data) {
  const bad = "El archivo no tiene un formato válido.";
  if (!["png", "webm", "bin"].includes(type) || typeof data !== "string" ||
      !data || data.length % 4) throw new Failure(bad);
  if (data.length > MAX_ENCODED) throw new Failure("El archivo supera 12 MiB.");
  const bytes = Buffer.from(data, "base64");
  // Buffer accepts whitespace and malformed padding. Accept only canonical base64.
  if (!bytes.length || bytes.length > MAX_EXPORT || bytes.toString("base64") !== data) throw new Failure(bad);
  if (type === "png" && (bytes.length < 45 || bytes.subarray(0, 16).toString("hex") !==
      "89504e470d0a1a0a0000000d49484452" || bytes.subarray(-8).toString("hex") !== "49454e44ae426082"))
    throw new Failure(bad);
  if (type === "webm" && (bytes.subarray(0, 4).toString("hex") !== "1a45dfa3" ||
      !bytes.subarray(4, 256).includes("webm"))) throw new Failure(bad);
  if (type === "bin") {
    if (![128, 256].includes(bytes.length)) throw new Failure(bad);
    validateEdid(bytes.toString("hex"));
  }
  return bytes;
}

// Each webContents owns its own active link, transfer locks, wake lock,
// IPC replies, socket IDs and agent grant. Only public settings and trust
// decisions are shared across windows.
function createSession(win, link = null) {
  let transfer = false, exporting = false, exiting = false;
  let wakeLock;
  function keepAwake(value) {
    if (value && wakeLock == null) wakeLock = powerSaveBlocker.start("prevent-display-sleep");
    if (!value && wakeLock != null) {
      powerSaveBlocker.stop(wakeLock);
      wakeLock = null;
    }
  }
  function emit(...args) {
    if (win && !win.isDestroyed() && trusted(win.webContents)) win.webContents.send("app:event", ...args);
  }
  async function disconnect() {
    stopAgent();
    keepAwake(false);
    if (!win.isDestroyed()) win.setTitle?.("Cielo KVM");
    if (win && !win.isDestroyed()) win.webContents.setIgnoreMenuShortcuts?.(false);
    const old = link;
    link = null;
    await old?.close();
  }
  let grant = null, pendingInput = null, starting = false;
  let permit = 0;
  const local = key => desktopLabel(key,language);
  const connected = target => !exiting && link === target && target?.secure && target.verified &&
    !target.closed && target.token != null && !win.isDestroyed() && win.isVisible() && !win.isMinimized();
  function stopAgent() {
    ++permit;
    grant?.close();
  }
  function agentReply(ticket, result) {
    if (pendingInput?.ticket === ticket && typeof ticket === "string") {
      pendingInput.finish(result === true || (typeof result === "string" && result.length <= 4 * 1024 * 1024) ? result : false);
    }
  }
  async function startAgent(control) {
    const target = link;
    if (!connected(target) || grant || starting) return {unavailable:true};
    starting = true;
    const id = ++permit;
    try {
      const {response} = await dialog.showMessageBox(win, {
        type:"warning", defaultId:0, cancelId:0, buttons:[tr("Cancelar"), local("allow")],
        message:local(control ? "askControl" : "askView"),
        detail:[target.origin, local("risk"), ...(control ? [local("consent")] : [])].join("\n\n"),
      });
      if (response !== 1 || !connected(target) || id !== permit) return {cancelled:true};
      const expiry = new AbortController();
      const agent = await openAgent({
        control,
        stop() {
          if (grant === agent) {
            grant = null;
            pendingInput?.finish(false);
            expiry.abort();
            emit("agentStopped");
          }
        },
        async invoke(task, signal) {
          if (!connected(target) || id !== permit || grant !== agent || signal.aborted) return false;
          if (task.name !== "screen") {
            if (!control) return false;
            const description = task.name === "press" ? task.codes.join(" + ") :
              local(task.button) + " · X " + (100*task.x).toFixed(2) + "% · Y " + (100*task.y).toFixed(2) + "%";
            const approval = AbortSignal.any([signal,expiry.signal,AbortSignal.timeout(30000)]);
            const answer = await dialog.showMessageBox(win, {
              type:"warning", defaultId:0, cancelId:0, buttons:[tr("Cancelar"),local("allow"),local("stop")],
              message:local("input"), detail:target.origin + "\n\n" + description,
              signal:approval,
            });
            if (answer.response === 2 && grant === agent) stopAgent();
            if (answer.response !== 1 || approval.aborted) return false;
          }
          if (!connected(target) || id !== permit || grant !== agent || signal.aborted || Date.now() >= agent.expires) return false;
          return new Promise(resolve => {
            const ticket = randomUUID();
            const finish = value => {
              clearTimeout(timer);
              signal.removeEventListener("abort", cancel);
              pendingInput = null;
              resolve(value);
            };
            const cancel = () => finish(false);
            const timer = setTimeout(cancel,3000);
            pendingInput = {ticket,finish};
            signal.addEventListener("abort",cancel,{once:true});
            emit("agentTool",ticket,task,Math.min(Date.now()+2500,agent.expires),id);
          });
        },
      });
      if (!connected(target) || id !== permit) {
        agent.close();
        return {cancelled:true};
      }
      grant = agent;
      return {url:agent.url, token:agent.token, control, expires:agent.expires, permit:id};
    } finally { starting = false; }
  }
  async function loadJSON() {
    if (exporting) throw new Failure("Hay un archivo pendiente de guardar.");
    exporting = true;
    try {
      const {filePaths,canceled} = await dialog.showOpenDialog(win,{
        title:local("backup"), properties:["openFile"], filters:[{name:"JSON",extensions:["json"]}],
      });
      if (canceled || !filePaths[0] || exiting) return {cancelled:true};
      const file = filePaths[0], bad = "El archivo no tiene un formato válido.";
      const stat = await fs.promises.lstat(file);
      if (!stat.isFile() || stat.size > MAX_JSON || path.extname(file).toLowerCase() !== ".json") throw new Failure(bad);
      const stream = await fs.promises.open(file,"r");
      try {
        const bytes = Buffer.alloc(MAX_JSON+1);
        let total = 0;
        while (total < bytes.length) {
          const {bytesRead} = await stream.read(bytes,total,bytes.length-total);
          if (!bytesRead) break;
          total += bytesRead;
        }
        if (total > MAX_JSON) throw new Failure(bad);
        const text = bytes.toString("utf8",0,total);
        if (!Buffer.from(text).equals(bytes.subarray(0,total))) throw new Failure(bad);
        validateJSON(text);
        return {text};
      } finally { await stream.close(); }
    } finally { exporting = false; }
  }
  async function exportFile(current, {type, data}, settings = null) {
    if (exporting) throw new Failure("Hay un archivo pendiente de guardar.");
    if (!settings && (!current.verified || current.token === null)) throw new Failure("Inicia sesión en el KVM.");
    const bytes = settings ? Buffer.from(data,"utf8") : exportBytes(type, data);
    const cancelled = {cancelled: true};
    exporting = true;
    try {
      const label = settings || {png: tr("Captura PNG"), webm: tr("Grabación WebM"), bin: tr("Perfil EDID")}[type];
      const title = settings || {
        png: tr("Guardar captura PNG"), webm: tr("Guardar grabación WebM"), bin: tr("Guardar perfil EDID"),
      }[type];
      const stamp = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
      // The renderer supplies content only. All file paths come from the native picker.
      const {filePath, canceled} = await dialog.showSaveDialog(win, {
        title, defaultPath: "Cielo-" + stamp + "." + type,
        filters: [{name: label, extensions: [type]}],
      });
      if (canceled || !filePath || current !== link || exiting) return cancelled;
      const target = path.extname(filePath) ? filePath : filePath + "." + type;
      if (path.extname(target).toLowerCase() !== "." + type)
        throw new Failure("Elige un archivo con extensión ." + type + ".");
      try {
        await fs.promises.writeFile(target, bytes, {flag: "wx", mode: 0o600});
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
        const previous = await fs.promises.lstat(target);
        if (!previous.isFile()) throw new Failure("Selecciona un archivo normal.");
        const {response} = await dialog.showMessageBox(win, {
          type: "warning", buttons: [tr("Cancelar"), tr("Reemplazar")], defaultId: 0, cancelId: 0,
          message: tr("¿Reemplazar {0}?", path.basename(target)),
          detail: tr("Se perderá la versión anterior de este archivo."),
        });
        if (response !== 1 || current !== link || exiting) return cancelled;
        const tmp = path.join(path.dirname(target), ".cielo-" + randomUUID() + ".part");
        const file = await fs.promises.open(tmp, "wx", 0o600);
        try {
          try { await file.writeFile(bytes); } finally { await file.close(); }
          const now = await fs.promises.lstat(target);
          if (!now.isFile() || now.dev !== previous.dev || now.ino !== previous.ino ||
              now.mtimeMs !== previous.mtimeMs) throw new Failure("El archivo de destino ha cambiado.");
          if (current !== link || exiting) return cancelled;
          await fs.promises.rename(tmp, target);
        } finally { await fs.promises.rm(tmp, {force: true}); }
      }
      return {ok: true};
    } finally { exporting = false; }
  }

  async function transferFile(current, a) {
    if (transfer || current.jet) throw new Failure("No hay una transferencia disponible.");
    transfer = true;
    try {
      if (a.op === "remote") return await current.command(a);
      if (a.op === "upload") {
        const {filePaths, canceled} = await dialog.showOpenDialog(win, {
          title: tr("Subir al USB virtual"), properties: ["openFile"],
        });
        if (canceled || !filePaths[0] || current !== link) throw new Failure("Transferencia cancelada.");
        return await current.upload(filePaths[0]);
      }
      const {filePath, canceled} = await dialog.showSaveDialog(win, {
        title: tr("Guardar desde el USB virtual"), defaultPath: filename(a.name),
      });
      if (canceled || !filePath || current !== link) throw new Failure("Transferencia cancelada.");
      return await current.download(filePath, a.name);
    } finally { transfer = false; }
  }
  let generation = 0;
  async function handle(a) {
    switch (a.op) {
      case "cameraSensor": case "vibrate": return;
      case "layout": win.webContents.setIgnoreMenuShortcuts?.(a.show === true); return;
      case "quit": win.close(); return;
      case "saveJSON": {
        validateJSON(a.text);
        return exportFile(link,{type:"json",data:a.text},local(a.report === true ? "report" : "backup"));
      }
      case "loadJSON": return loadJSON();
      case "newSession": await createWindow(); return true;
      case "agentStart": return startAgent(a.control === true);
      case "agentStop": stopAgent(); return true;
      case "active":
        if (link?.verified && link.token != null) win.setTitle(link.url.host + " · Cielo KVM");
        keepAwake(!!link && !win.isMinimized()); emit("desktopReset"); return;
      case "refreshDisplay": emit("refit"); return;
      case "resetZoom": emit("desktopReset"); return;
      case "fullscreen": win.setFullScreen(a.value === true); return;
      case "disconnect": ++generation; await disconnect(); return true;
      case "forget": pins.update(address(a.host).origin, null); return true;
      case "probe": {
        const id = ++generation;
        await disconnect();
        if (id !== generation || exiting) throw new Failure("Conexión cancelada.");
        const current = new Link(a, pins, (...args) => { if (current === link) emit(...args); });
        link = current;
        return current.probe();
      }
    }
    const current = link;
    if (!current || current.closed) throw new Failure("Sesión cerrada.");
    if (a.op === "export") return exportFile(current, a);
    if (a.op === "console") {
      if (!current.verified || current.token === null) throw new Failure("Inicia sesión en el KVM.");
      await shell.openExternal(current.origin + "/");
      return true;
    }
    if (["upload", "download", "remote"].includes(a.op)) return transferFile(current, a);
    if (["mount", "disc", "eject", "ejectDisc", "enable", "remove"].includes(a.op) ||
        (a.op === "gl" && a.action === "resetUSB")) {
      if (transfer) throw new Failure("Hay una operación USB en curso.");
      transfer = true;
      try { return await current.command(a); }
      finally { transfer = false; }
    }
    return current.command(a);
  }
  async function request(message) {
    if (typeof message !== "string") return;
    if (message.length > MAX_ENCODED + 512) {
      const id = Number(/^\{"id":(\d+),/.exec(message.slice(0, 64))?.[1]);
      if (Number.isSafeInteger(id)) emit("reply", id, null, "El archivo supera 12 MiB.");
      return;
    }
    let a;
    try {
      a = JSON.parse(message);
      if (message.length > MAX_MESSAGE && !["export","saveJSON"].includes(a.op))
        throw new Failure("La petición supera el límite de tamaño.");
      const data = await handle(a);
      if (Number.isSafeInteger(a.id)) emit("reply", a.id, data, "");
    } catch (err) {
      if (Number.isSafeInteger(a?.id)) emit("reply", a.id, null, reason(err));
    }
  }
  const background = () => { stopAgent(); keepAwake(false); emit("background"); };
  const foreground = () => keepAwake(!!link?.verified && link.token !== null && win.isVisible() && !win.isMinimized());
  return {
    request, emit, agentReply, background, foreground,
    socket(id,route) {
      if (!Number.isSafeInteger(id)) return;
      try {
        if (!link) throw new Failure("Sesión cerrada.");
        link.open(id,route);
      } catch (err) { emit("socket",id,"error",reason(err)); }
    },
    send(id,value,binary) {
      if (Number.isSafeInteger(id) && typeof value === "string" && value.length <= 8 * 1024 * 1024)
        link?.send(id,value,binary === true);
    },
    drop(id) { if (Number.isSafeInteger(id)) link?.drop(id); },
    async close() {
      if (exiting) return;
      exiting = true;
      background();
      await disconnect();
    },
  };
}
function installBridge() {
  ipcMain.on("app:language", (event, value) => {
    if (!valid(event) || !["en", "es", "de", "fr"].includes(value) || value === language) return;
    language = value;
    menu();
  });
  for (const method of ["request","socket","send","drop","agentReply"]) {
    ipcMain.on("app:"+method, (event,...args) => {
      if (valid(event)) return sessions.get(event.sender)[method](...args);
    });
  }
}
function menu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label: "Cielo KVM", submenu: [
      {label: tr("Acerca de Cielo KVM"), role: "about"}, {type: "separator"},
      {label: tr("Ocultar Cielo KVM"), role: "hide"}, {label: tr("Mostrar todo"), role: "unhide"},
      {type: "separator"}, {label: tr("Salir de Cielo KVM"), role: "quit"},
    ]},
    {label: tr("Edición"), submenu: [
      {label: tr("Deshacer"), role: "undo"}, {label: tr("Rehacer"), role: "redo"}, {type: "separator"},
      {label: tr("Cortar"), role: "cut"}, {label: tr("Copiar"), role: "copy"},
      {label: tr("Pegar"), role: "paste"}, {label: tr("Seleccionar todo"), role: "selectAll"},
    ]},
    {label: tr("Ventana"), submenu: [
      {label: desktopLabel("newSession", language), click: createWindow},
      {label: tr("Minimizar"), role: "minimize"}, {label: tr("Ampliar"), role: "zoom"},
      {label: tr("Ajustar imagen"), click: (_item, focused) => sessions.get(focused?.webContents)?.emit("refit")},
      {label: tr("Cerrar"), role: "close"},
    ]},
  ]));
}
app.setName("Cielo KVM");
if (process.platform === "win32") app.setAppUserModelId("dev.cielo.kvm.next");
app.commandLine.appendSwitch("disable-background-networking");
app.whenReady().then(() => {
  // The OS locale is available before the page has read the user's preference.
  const locale = app.getLocale().split("-")[0];
  language = ["es", "de", "fr"].includes(locale) ? locale : "en";
  pins = new Pins(path.join(app.getPath("userData"), "huellas.json"));
  localAssets();
  installBridge();
  menu();
  const pause = () => { for (const instance of sessions.values()) instance.background(); };
  const resume = () => { for (const instance of sessions.values()) instance.foreground(); };
  app.on("hide", pause);
  app.on("unhide", resume);
  powerMonitor.on("suspend", pause);
  powerMonitor.on("resume", resume);
  powerMonitor.on("lock-screen", pause);
  powerMonitor.on("unlock-screen", resume);
  app.on("window-all-closed", () => app.quit());
  return createWindow();
}).catch(() => {
  dialog.showErrorBox("Cielo KVM", tr("No se pudieron cargar la aplicación o las huellas guardadas en este equipo."));
  app.quit();
});

async function createWindow() {
  const win = new BrowserWindow({
    width: 1216, height: 816, minWidth: 670, minHeight: 480, title: "Cielo KVM",
    icon: path.join(__dirname, "icon.png"),
    show: false, backgroundColor: "#080d17", autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true,
      webviewTag: false, devTools: false, backgroundThrottling: false, spellcheck: false,
    },
  });
  const wc = win.webContents;
  wc.setWindowOpenHandler(() => ({action: "deny"}));
  wc.on("will-navigate", event => event.preventDefault());
  wc.on("will-attach-webview", event => event.preventDefault());
  wc.on("render-process-gone", () => win.close());
  win.once("ready-to-show", () => win.show());
  const instance = createSession(win);
  sessions.set(wc, instance);
  wc.on("page-title-updated", event => event.preventDefault());
  win.on("blur", () => instance.emit("release"));
  win.on("minimize", instance.background);
  win.on("restore", instance.foreground);
  win.on("leave-full-screen", () => instance.emit("desktopExitFull"));
  let closing = false;
  win.on("close", event => {
    event.preventDefault();
    if (closing) return;
    closing = true;
    instance.close().finally(() => { if (!win.isDestroyed()) win.destroy(); });
    sessions.delete(wc);
  });
  win.on("closed", () => {
    sessions.delete(wc);
    instance.close();
  });
  try { await win.loadURL(START); }
  catch (err) {
    if (!win.isDestroyed()) win.close();
    if (!closing) throw err;
  }
}
