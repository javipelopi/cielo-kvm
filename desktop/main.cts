"use strict";
const {app, clipboard, BrowserWindow, Menu, ipcMain, dialog, shell, session, systemPreferences, powerMonitor, powerSaveBlocker}: ElectronMain = require("electron");
const fs: typeof import("node:fs") = require("node:fs");
const path: typeof import("node:path") = require("node:path");
const {randomUUID}: typeof import("node:crypto") = require("node:crypto");
const {Link, Pins, address, filename, validateEdid, Failure, reason}: typeof import("./net.cjs") = require("./net.cjs");
const ORIGIN = "https://cielo.invalid";
const START = ORIGIN + "/index.html";
const assets = fs.existsSync(path.join(__dirname, "assets"))
  ? path.join(__dirname, "assets") : path.resolve(__dirname, "../app/src/main/assets");
const messages: Record<string, [string, string, string]> = require(path.join(assets, "messages-native.js"));
let language: DesktopLanguage = "en";
function isLanguage(language: unknown): language is DesktopLanguage {
  return language === "en" || language === "es" || language === "de" || language === "fr";
}
function tr(text: string, ...args: string[]) {
  const translated = messages[text]?.[["en", "de", "fr"].indexOf(language)] ?? text;
  return translated.replace(/\{(\d+)\}/g, (_, index: string) => args[Number(index)]);
}
const translateDesktop: (key: LabelKey, language: DesktopLanguage) => string = require("./agent-labels.js");
const {openAgent}: typeof import("./agents.cjs") = require("./agents.cjs");
const {DesktopUpdates, UpdateVerificationError}: typeof import("./updates.cjs") = require("./updates.cjs");
type Connection = InstanceType<typeof Link>;
type LocalAgent = Awaited<ReturnType<typeof openAgent>>;
let pins: InstanceType<typeof Pins>;
const sessions = new Map<DesktopContents, ReturnType<typeof createSession>>();
function trusted(wc: DesktopContents | null): wc is DesktopContents {
  return !!wc && sessions.has(wc) && !wc.isDestroyed() && wc.getURL() === START;
}
function valid(event: SenderEvent) {
  return trusted(event.sender) && event.senderFrame === event.sender.mainFrame;
}
function localAssets() {
  const ses = session.defaultSession;
  const types: Record<string, string> = {html: "text/html; charset=utf-8", css: "text/css", js: "text/javascript",
    woff2: "font/woff2", png: "image/png", svg: "image/svg+xml"};
  ses.protocol.handle("https", async req => {
    const url = new URL(req.url);
    const name = url.pathname.slice(1);
    const type = types[path.extname(name).slice(1)];
    if (url.origin !== ORIGIN || url.username || url.password || req.method !== "GET" || !/^[a-zA-Z0-9_.-]+$/.test(name) || typeof type !== "string")
      return new Response(null, {status: 403});
    try {
      const dir = ["desktop.css", "desktop.js", "agents.js", "agent-labels.js"].includes(name) ? __dirname : assets;
      let data: string | Buffer<ArrayBuffer> = await fs.promises.readFile(path.join(dir, name));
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
  // Chromium can serialize an HTTPS origin with a trailing slash.
  ses.setPermissionCheckHandler((wc, permission, origin, details) =>
    trusted(wc) && details.isMainFrame && (origin === ORIGIN || origin === ORIGIN + "/") &&
    (permission === "media" || permission === "speaker-selection"));
  ses.setPermissionRequestHandler(async (wc, permission, callback, details) => {
    if (!trusted(wc) || !details.isMainFrame) return callback(false);
    const kinds = details.mediaTypes || [];
    if (permission === "media") {
      if (!kinds.length || !kinds.every(k => ["audio", "video"].includes(k))) return callback(false);
    } else if (permission !== "speaker-selection") return callback(false);
    try {
      if (permission === "media" && process.platform === "darwin") for (const kind of kinds) {
        const granted = await systemPreferences.askForMediaAccess(kind === "audio" ? "microphone" : "camera");
        if (!granted) return callback(false);
      }
      const win = BrowserWindow.fromWebContents(wc);
      callback(trusted(wc) && !!win && win.isVisible() && !win.isMinimized());
    } catch { callback(false); }
  });
  ses.on("will-download", event => event.preventDefault());
}
const MAX_EXPORT = 12 * 1024 * 1024;
const MAX_ENCODED = 4 * Math.ceil(MAX_EXPORT / 3);
const MAX_MESSAGE = 128 * 1024;
const MAX_JSON = 256*1024;
function validateJSON(text: unknown): asserts text is string {
  const invalid = "El archivo no tiene un formato válido.";
  if (typeof text !== "string" || Buffer.byteLength(text) > MAX_JSON) throw new Failure(invalid);
  try { JSON.parse(text); } catch { throw new Failure(invalid); }
}
function exportBytes(type: string, data: string) {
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

// Parse the envelope once, then validate operation-specific arguments before
// calling any native API. Link validates protocol constraints and ranges too.
function objectValue(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function optionalString(value: unknown) {
  return value === undefined || typeof value === "string";
}
function optionalBoolean(value: unknown) {
  return value === undefined || typeof value === "boolean";
}
function validCommand(cmd: Record<string, unknown>): cmd is DesktopCommand & Record<string, unknown> {
  if (cmd.id !== undefined && !Number.isSafeInteger(cmd.id)) return false;
  switch (cmd.op) {
    case "updateReady": return Object.keys(cmd).length === 1;
    case "clipboardText": case "updateInfo": case "checkUpdate": case "downloadUpdate":
      return cmd.id !== undefined && Object.keys(cmd).length === 2;
    case "cameraSensor": case "vibrate": case "quit": case "loadJSON": case "newSession":
    case "agentStop": case "active": case "refreshDisplay": case "resetZoom": case "disconnect":
    case "console": case "upload": case "otg": case "fec": case "state": case "mount": case "eject":
    case "ejectDisc": return true;
    case "agentStart": return optionalBoolean(cmd.control);
    case "fullscreen": return typeof cmd.value === "boolean";
    case "layout": return typeof cmd.show === "boolean";
    case "route": return typeof cmd.host === "string" && (cmd.provider==="jet" || cmd.provider==="gl");
    case "probe": return typeof cmd.host === "string" && optionalString(cmd.pin) &&
      optionalBoolean(cmd.allowHttp) && (cmd.provider === undefined || cmd.provider === "auto" ||
      cmd.provider === "gl" || cmd.provider === "jet");
    case "forget": return typeof cmd.host === "string";
    case "login": case "complete": return optionalString(cmd.user) && optionalString(cmd.pass);
    case "saveJSON": return typeof cmd.text === "string" && optionalBoolean(cmd.report);
    case "export": return typeof cmd.data === "string" &&
      (cmd.type === "png" || cmd.type === "webm" || cmd.type === "bin");
    case "download": case "remove": return typeof cmd.name === "string";
    case "disc": return typeof cmd.name === "string" && optionalBoolean(cmd.disk);
    case "enable": return typeof cmd.key === "string" && optionalBoolean(cmd.value);
    case "remote": return typeof cmd.name === "string" && typeof cmd.url === "string" &&
      optionalBoolean(cmd.insecure);
    case "gl":
      switch (cmd.action) {
        case "identity": case "info": case "stream": case "params": case "capability": case "atx": case "finger":
        case "wol": case "keymaps": case "fingerClick": case "edid": case "edidList": case "resetUSB":
        case "ocr": case "resetVideo": case "resetHid": return true;
        case "setEdid": return typeof cmd.edid === "string";
        case "wake": return typeof cmd.mac === "string";
        case "power": return typeof cmd.button === "string";
        case "video": return typeof cmd.fps === "number" && typeof cmd.kbps === "number";
        case "privacy": return typeof cmd.value === "boolean";
        case "print": return typeof cmd.text === "string" && optionalString(cmd.keymap);
      }
  }
  return false;
}

// Each webContents owns its own active link, transfer locks, wake lock,
// IPC replies, socket IDs and agent grant. Only public settings and trust
// decisions are shared across windows.
function createSession(win: DesktopWindow, link: Connection | null = null) {
  const updates = new DesktopUpdates(assets);
  let transfer = false, exporting = false, exiting = false;
  let wakeLock: number | null = null;
  function keepAwake(value: boolean) {
    if (value && wakeLock == null) wakeLock = powerSaveBlocker.start("prevent-display-sleep");
    if (!value && wakeLock != null) {
      powerSaveBlocker.stop(wakeLock);
      wakeLock = null;
    }
  }
  function emit(...args: MainEvent) {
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
  let grant: LocalAgent | null = null;
  let pendingInput: {ticket: string; finish(value: AgentResult): void} | null = null;
  let starting = false;
  let permit = 0;
  const local = (key: LabelKey) => translateDesktop(key,language);
  const connected = (target: Connection | null): target is Connection => !exiting && !!target && link === target && target.secure && target.verified &&
    !target.closed && target.token != null && !win.isDestroyed() && win.isVisible() && !win.isMinimized();
  function stopAgent() {
    ++permit;
    grant?.close();
  }
  function agentReply(ticket: string, result: unknown) {
    if (pendingInput?.ticket === ticket && typeof ticket === "string") {
      pendingInput.finish(result === true || (typeof result === "string" && result.length <= 4 * 1024 * 1024) ? result : false);
    }
  }
  async function startAgent(control: boolean): Promise<AgentResponse> {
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
      const agent: LocalAgent = await openAgent({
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
          return new Promise<AgentResult>(resolve => {
            const ticket = randomUUID();
            const finish = (value: AgentResult) => {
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
    if (exporting) throw new Failure("Termina de guardar el otro archivo primero.");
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
  async function exportFile(current: Connection | null, payload: ExportPayload | {type: "json"; data: string; title: string}) {
    const {type, data} = payload;
    if (exporting) throw new Failure("Termina de guardar el otro archivo primero.");
    if (type !== "json" && (!current?.verified || current.token === null)) throw new Failure("Inicia sesión en el KVM.");
    const bytes = type === "json" ? Buffer.from(data,"utf8") : exportBytes(type, data);
    const cancelled = {cancelled: true};
    exporting = true;
    try {
      const label = type === "json" ? payload.title : {png: tr("Captura PNG"), webm: tr("Grabación WebM"), bin: tr("Perfil EDID")}[type];
      const title = type === "json" ? payload.title : {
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
        if (!objectValue(error) || error.code !== "EEXIST") throw error;
        const previous = await fs.promises.lstat(target);
        if (!previous.isFile()) throw new Failure("Selecciona un archivo normal.");
        const {response} = await dialog.showMessageBox(win, {
          type: "warning", buttons: [tr("Cancelar"), tr("Reemplazar")], defaultId: 0, cancelId: 0,
          message: tr("¿Reemplazar {0}?", path.basename(target)),
          detail: tr("Si lo reemplazas, perderás la versión anterior."),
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

  async function transferFile(current: Connection, a: Transfer) {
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
  async function handle(a: DesktopCommand) {
    switch (a.op) {
      case "updateReady":
        if (process.argv.includes("--cielo-rollback")) emit("updateRollback");
        return updates.confirmStartup(process.argv);
      case "updateInfo": return updates.info();
      case "checkUpdate": return updates.check();
      case "downloadUpdate": {
        try {
          await updates.install((written, total) => emit("updateProgress", written, total),
            () => !exiting && !Array.from(sessions.values()).some(s => s.transferring()));
        } catch (err) {
          if (err instanceof UpdateVerificationError) return {cancelled:true, verificationFailed:true};
          throw err;
        }
        // All windows use this installation. Stop their devices and sessions
        // before leaving the actual swap and relaunch to the waiting helper.
        setImmediate(async () => {
          await Promise.allSettled(Array.from(sessions.values(), s => s.close()));
          app.exit(0);
        });
        return {};
      }
      case "cameraSensor": case "vibrate": return;
      case "layout": win.webContents.setIgnoreMenuShortcuts?.(a.show === true); return;
      case "quit": win.close(); return;
      case "saveJSON": {
        validateJSON(a.text);
        return exportFile(link,{type:"json", data:a.text, title:local(a.report === true ? "report" : "backup")});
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
      case "route": {
        const check = new Link({host:a.host,provider:a.provider}, pins, () => {});
        try { return await check.reachable(); }
        finally { await check.close(); }
      }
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
    if (a.op === "clipboardText") {
      const canPaste = () => current === link && !current.closed && current.verified &&
        current.token != null && !exiting && !win.isDestroyed() && win.isVisible() &&
        win.isFocused() && !win.isMinimized();
      if (!canPaste()) throw new Failure("Operación no disponible.");
      const text = await clipboard.readText();
      if (!canPaste()) throw new Failure("Operación no disponible.");
      return text.length > 4096 ? {tooLong: true} : {text};
    }
    if (a.op === "console") {
      if (!current.verified || current.token === null) throw new Failure("Inicia sesión en el KVM.");
      await shell.openExternal(current.origin + "/");
      return true;
    }
    if (a.op === "upload" || a.op === "download" || a.op === "remote") return transferFile(current, a);
    if (["mount", "disc", "eject", "ejectDisc", "enable", "remove"].includes(a.op) ||
        (a.op === "gl" && a.action === "resetUSB")) {
      if (transfer) throw new Failure("Hay una operación USB en curso.");
      transfer = true;
      try { return await current.command(a); }
      finally { transfer = false; }
    }
    return current.command(a);
  }
  async function request(message: unknown) {
    if (typeof message !== "string" || exiting) return;
    if (message.length > MAX_ENCODED + 512) {
      const id = Number(/^\{"id":(\d+),/.exec(message.slice(0, 64))?.[1]);
      if (Number.isSafeInteger(id)) emit("reply", id, null, "El archivo supera 12 MiB.");
      return;
    }
    let id: number | undefined;
    try {
      const input: unknown = JSON.parse(message);
      if (!objectValue(input)) return;
      if (typeof input.id === "number" && Number.isSafeInteger(input.id)) id = input.id;
      if (message.length > MAX_MESSAGE && input.op !== "export" && input.op !== "saveJSON")
        throw new Failure("La petición supera el límite de tamaño.");
      if (!validCommand(input)) throw new Failure("Operación no disponible.");
      const data = await handle(input);
      if (id !== undefined) emit("reply", id, data, "");
    } catch (err) {
      if (id !== undefined) emit("reply", id, null, reason(err));
    }
  }
  const background = () => { stopAgent(); keepAwake(false); emit("background"); };
  const foreground = () => keepAwake(!!link?.verified && link.token !== null && win.isVisible() && !win.isMinimized());
  return {
    request, emit, agentReply, background, foreground,
    transferring: () => transfer || exporting,
    socket(id: number, route: string) {
      if (!Number.isSafeInteger(id)) return;
      try {
        if (!link) throw new Failure("Sesión cerrada.");
        link.open(id,route);
      } catch (err) { emit("socket",id,"error",reason(err)); }
    },
    send(id: number, value: string, binary: boolean) {
      if (Number.isSafeInteger(id) && typeof value === "string" && value.length <= 8 * 1024 * 1024)
        link?.send(id,value,binary === true);
    },
    drop(id: number) { if (Number.isSafeInteger(id)) link?.drop(id); },
    async close() {
      if (exiting) return;
      exiting = true;
      background();
      await Promise.all([disconnect(), updates.close()]);
    },
  };
}
function installBridge() {
  ipcMain.on("app:language", (event, value) => {
    if (!valid(event) || !isLanguage(value) || value === language) return;
    language = value;
    menu();
  });
  function bind<K extends Exclude<keyof ToMain, "app:language">>(channel: K,
    invoke: (instance: ReturnType<typeof createSession>, ...args: ToMain[K]) => void) {
    ipcMain.on(channel, (event, ...args) => {
      if (!valid(event)) return;
      const instance = sessions.get(event.sender);
      if (instance) return invoke(instance, ...args);
    });
  }
  bind("app:request", (session, message) => session.request(message));
  bind("app:socket", (session, id, route) => session.socket(id, route));
  bind("app:send", (session, id, data, binary) => session.send(id, data, binary));
  bind("app:drop", (session, id) => session.drop(id));
  bind("app:agentReply", (session, ticket, reply) => session.agentReply(ticket, reply));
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
      {label: translateDesktop("newSession", language), click: createWindow},
      {label: tr("Minimizar"), role: "minimize"}, {label: tr("Ampliar"), role: "zoom"},
      {label: tr("Ajustar imagen"), click: (_item, focused) => focused && sessions.get(focused.webContents)?.emit("refit")},
      {label: tr("Cerrar"), role: "close"},
    ]},
  ]));
}
function installLifecycle() {
  const pause = () => { for (const instance of sessions.values()) instance.background(); };
  const resume = () => { for (const instance of sessions.values()) instance.foreground(); };
  if (process.platform === "darwin") {
    // A window can be covered during a call. Only hiding the app should
    // stop sharing in all windows.
    systemPreferences.subscribeLocalNotification("NSApplicationDidHideNotification", pause);
    systemPreferences.subscribeLocalNotification("NSApplicationDidUnhideNotification", resume);
  }
  powerMonitor.on("suspend", pause);
  powerMonitor.on("resume", resume);
  powerMonitor.on("lock-screen", pause);
  powerMonitor.on("unlock-screen", resume);
}
app.setName("Cielo KVM");
if (process.platform === "win32") app.setAppUserModelId("dev.cielo.kvm.next");
app.commandLine.appendSwitch("disable-background-networking");
app.whenReady().then(() => {
  // The OS locale is available before the page has read the user's preference.
  const locale = app.getLocale().split("-")[0];
  language = isLanguage(locale) ? locale : "en";
  pins = new Pins(path.join(app.getPath("userData"), "huellas.json"));
  localAssets();
  installBridge();
  menu();
  installLifecycle();
  app.on("window-all-closed", () => app.quit());
  return createWindow();
}).catch(() => {
  dialog.showErrorBox("Cielo KVM", tr("Cielo no ha podido cargar la aplicación o las huellas de los certificados guardadas en este equipo."));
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
