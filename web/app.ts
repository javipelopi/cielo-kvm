"use strict";
// Known static IDs carry their real DOM types, including video and form controls.
interface Controls {
  liveInput: HTMLInputElement; liveReplacement: HTMLInputElement; liveResume: HTMLButtonElement;
  shortcutCapture: HTMLButtonElement; quickAt: HTMLButtonElement; host: HTMLInputElement; pass: HTMLInputElement; remember: HTMLInputElement;
  options: HTMLDetailsElement; connect: HTMLFormElement; remote: HTMLVideoElement;
  self: HTMLVideoElement; sound: HTMLAudioElement; space: HTMLCanvasElement;
  testspace: HTMLCanvasElement; surface: HTMLCanvasElement;
  language: HTMLButtonElement; help: HTMLButtonElement; flipLens: HTMLButtonElement;
  join: HTMLButtonElement; delta: HTMLInputElement;
}
function $<K extends keyof Controls>(id: K): Controls[K];
function $(id: string): HTMLElement;
function $(id: string) { return document.getElementById(id); }
function q(selector: string): HTMLElement {
  const node = document.querySelector<HTMLElement>(selector);
  if (!node) throw new Error("Missing UI element " + selector);
  return node;
}
const section = $("contents"),
  sleep = (t: number) => new Promise<void>((done) => setTimeout(done, t));
const get = <T>(key: string, fallback: T): T => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  } catch (e) {
    return fallback;
  }
};
const save = (key: string, v: unknown) => localStorage.setItem(key, JSON.stringify(v));
const opts = get<ClientOptions>("opts", { layout: "ES", pad: false, reverse: false, ctrl: false });
const desktopClient = !!window.CieloDesktop;
function deviceFeatures(): DeviceFeatures {
  try { return JSON.parse(native?.deviceFeatures?.() || "{}"); } catch (_) { return {}; }
}
const samsung = !desktopClient && deviceFeatures().samsung === true;
const spen = () => samsung && deviceFeatures().spen === true;
const localDevice = () => desktopClient ? ({darwin:"Mac",win32:"PC",linux:"PC"}[window.CieloPlatform ?? ""] || tr("equipo")) : samsung ? "Galaxy" : tr("móvil");
let windows = false, android = false, targetOS = "mac";
const appleTarget = () => targetOS === "mac" || targetOS === "ipad";
const titles: Record<string, string> = {mac:"Mac",win:"Windows",android:"Android",linux:"Linux",ipad:"iPad",bios:"BIOS"};
const providers: Provider[] = ["gl", "jet"];
let provider = get<Provider>("provider", "gl");
if (!providers.includes(provider)) provider = "gl";
// Auto is a connection preference, never an active protocol.
let mode: ProviderChoice = "auto", pickedOS = false;
const auto = () => mode === "auto";
const jet = () => provider === "jet";
const family = () => jet() ? "JetKVM" : "GLKVM";
const profileKey = () => savedKey({provider, network:net});
const osName = () => targetOS === "mac" ? "macOS" : targetOS === "ipad" ? "iPadOS" : titles[targetOS];
const layoutKey = (): "layout" | `${string}Layout` => targetOS === "mac" ? "layout" : `${targetOS}Layout`;
const shortcutKey = () => targetOS === "mac" ? "shortcuts" : targetOS + "Shortcuts";
const profiles = get<Record<string, {host: string; user?: string}>>("profiles", {});
let net = get<NetworkName>("network", "lan"),
  currentUser = "admin",
  busy = false,
  online = false,
  demo = false,
  full = false;
let hid: CieloHidSession | null = null,
  keys: SessionKeys | null = null,
  call: ConferenceSession | JetSession | null = null,
  toastTimer: number,
  modalAction: ((approved: boolean) => void) | null = null,
  usbBusy = false,
  epoch = 0;
let actual: Partial<MediaState> = {},
  want: Partial<PlaybackSettings> = {},
  otg: Record<string, boolean> = {},
  videoError = "",
  activeView = "";
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: unknown, cls?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text != null) e.textContent = String(text);
  if (cls) e.className = cls;
  return e;
}
function btn(text: string, fn: (button: HTMLButtonElement) => unknown, cls = "", ic = "") {
  const e = el("button", null, cls);
  e.type = "button";
  if (ic) e.innerHTML = icon(ic);
  if (text) e.append(document.createTextNode(text));
  e.onclick = async () => {
    try {
      await fn(e);
    } catch (err) {
      toast(errorText(err));
    }
  };
  return e;
}
function p(text: string) {
  section.append(el("p", text));
}
function heading(text: string) {
  section.append(el("h3", text));
}
function row(ic: string, title: string, detail: string, fn: () => unknown, check: boolean | null = null) {
  const b = btn("", fn, "item", ic),
    text = el("div", title, "grow");
  if (detail) text.append(el("div", detail, "sub"));
  b.append(text);
  b.insertAdjacentHTML("beforeend", icon(check === true ? "check" : check === false ? "plus" : "chevron"));
  section.append(b);
  return b;
}
function toast(text: string) {
  clearTimeout(toastTimer);
  $("toast").textContent = text;
  $("toast").hidden = false;
  toastTimer = setTimeout(() => ($("toast").hidden = true), 3700);
}
function dismiss() {
  AudioDevices.closePanel();
  stopReading?.();
  ++panelNumber;
  if (writingText && jet()) hid?.releaseAll();
  const action = modalAction;
  modalAction = null;
  activeView = "";
  $("session").classList.remove("readingScreen");
  releaseCalibration();
  $("shade").hidden = true;
  section.replaceChildren();
  sync();
  if (action) action(false);
}
function sheet(title: string, view = "dialog") {
  AudioDevices.closePanel();
  stopReading?.();
  if (modalAction) dismiss();
  ++panelNumber;
  activeView = view;
  $("session").classList.toggle("readingScreen",view==="local-ocr");
  releaseCalibration();
  $("shade").hidden = false;
  q("h2").textContent = title;
  section.replaceChildren();
  $("sheet").scrollTop = 0;
  keys?.releaseAll();
  sync();
}
$("close").onclick = dismiss;
$("shade").onclick = (e) => {
  if (e.target === $("shade")) dismiss();
};
function ask(title: string, text: string, ok = tr("Continuar"), code = "") {
  return new Promise<boolean>((resolve) => {
    sheet(title);
    p(text);
    if (code) section.append(el("code", code));
    modalAction = resolve;
    section.append(
      btn(
        ok,
        () => {
          modalAction = null;
          dismiss();
          resolve(true);
        },
        "primary",
      ),
      btn(tr("Cancelar"), dismiss, "secondary"),
    );
  });
}
$("help").onclick = () => {
  const general = auto() && !verified;
  sheet(general ? tr("Conectar al KVM") : tr("Conectar a {0}", family()));
  if (!verified && !busy) row("arrow",tr("Configurar paso a paso"),"",Journey.setup);
  row("shield",tr("Privacidad y datos"),"",Journey.privacy);
  heading(tr("1 · Red local o Tailscale"));
  p(tr("En tu red local, usa la dirección del KVM. Si estás fuera, conecta este dispositivo a Tailscale y usa la IP 100.x o el nombre MagicDNS del KVM. Si usas una ruta de subred, comprueba que también recibas vídeo por WebRTC."));
  heading(tr("2 · Prepara el KVM"));
  if (general) p(tr("Selecciona un equipo en Mis KVM o escribe su dirección. Cielo identifica el modelo antes de pedir la contraseña."));
  if (deviceFeatures().httpsOnly) p(tr("Esta versión requiere HTTPS."));
  else if (general || jet()) p(tr("Termina de configurar el JetKVM en su consola local. Si el firmware solo admite HTTP, escribe http:// antes de la dirección. Evita las redes públicas."));
  if (general || !jet()) p(tr("En Comet Pro con firmware 1.10.0 o posterior, selecciona WebRTC (FEC) en Session → Video → Transfer. Cielo utiliza ese modo para vídeo y reuniones."));
  heading(tr("3 · Acceso local"));
  p(tr("La primera vez que te conectes por HTTPS, comprueba la huella del certificado. En Mis KVM se guardan las direcciones y los perfiles. Para cambiar el nombre de un KVM o quitarlo de la lista, pulsa ••• junto a él.") + (canUnlock() ? tr(" Si te conectas a un Comet o JetKVM por HTTPS, puedes guardar la contraseña con protección biométrica.") : tr(" Las contraseñas no se guardan.")));
  heading(tr("4 · {0} como destino", osName()));
  p(android ? AndroidTarget.help : tr("Conecta la salida HDMI del ordenador a la entrada HDMI del KVM. Une el puerto USB de control del KVM a un puerto USB de datos del ordenador. Elige en Cielo la misma distribución de teclado que en el ordenador."));
  if (general || !jet()) {
    heading(tr("Reuniones con Comet"));
    p(tr("En el ordenador remoto, selecciona UVC Camera, Comet Microphone y la salida de audio HDMI. En la barra de Cielo, activa solo lo que necesites."));
  }
  row("info", tr("Compatibilidad"), tr("Funciones y accesorios por modelo"), compatibility);
  section.append(btn(tr("Entendido"), dismiss, "primary"));
};

function sky(canvas: HTMLCanvasElement, practice = false) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  const d = Math.min(devicePixelRatio, 2.5),
    context = canvas.getContext("2d");
  if (!context) return;
  const ctx = context;
  canvas.width = w * d;
  canvas.height = h * d;
  ctx.scale(d, d);
  let seed = 712099;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const wide = innerWidth >= 780 || (innerWidth >= 600 && innerWidth / innerHeight > 1.2);
  const x = w * (wide ? 0.52 : 0.57),
    y = h * (wide ? 0.44 : 0.49),
    rad = Math.min(w * 0.73, h * 1.22);
  function glow(cx: number, cy: number, radius: number, color: string) {
    let g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(9,26,47,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  glow(x, y, rad * 0.9, "#194978");
  if (!practice) glow(x + w * 0.14, y - h * 0.045, rad * 0.49, "#2f938e");
  for (let i = 0; i < (w * h) / 650; i++) {
    ctx.fillStyle = "rgba(210,235,255," + r() * 0.76 + ")";
    ctx.beginPath();
    ctx.arc(w * r(), h * r(), 0.2 + r() * 0.7, 0, 7);
    ctx.fill();
  }
  if (practice) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.19);
  const R = rad * 1.52;
  function arc(R: number, col: string, width: number) {
    ctx.beginPath();
    ctx.arc(0, 0, R, Math.PI, 2 * Math.PI);
    ctx.lineWidth = width;
    ctx.strokeStyle = col;
    ctx.stroke();
  }
  ctx.translate(0, R);
  for (let i = 0; i < 3; i++) arc(R + h * (0.098 + 0.093 * i), "#a0ccff42", i === 1 ? 1 : 0.65);
  const angle = -Math.PI / 2 + 0.14,
    ox = Math.cos(angle) * (R + h * 0.191),
    oy = Math.sin(angle) * (R + h * 0.191);
  ctx.shadowColor = "#83ffef";
  ctx.shadowBlur = 17;
  ctx.beginPath();
  ctx.arc(ox, oy, 4.4, 0, 7);
  ctx.fillStyle = "#ddfff6";
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.arc(ox, oy, 10, 0, 7);
  ctx.strokeStyle = "#92f3df8a";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, 7);
  let g = ctx.createRadialGradient(0, 0, R * 0.57, 0, 0, R);
  ["#080d17", "#0c1e35", "#113863", "#2c79ac", "#7ce1e4", "#ddfff9"].forEach((c, i) =>
    g.addColorStop([0, 0.64, 0.88, 0.967, 0.994, 1][i], c),
  );
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowColor = "#7ee9f8";
  ctx.shadowBlur = 17;
  arc(R, "#dafefc", 1.3);
  ctx.shadowBlur = 0;
  ctx.clip();
  for (let i = 0; i < 4800; i++) {
    let a = r() * 1.5 - 0.75 - Math.PI / 2,
      dist = R - Math.pow(r(), 2) * rad * 0.36;
    ctx.beginPath();
    ctx.arc(0, 0, dist, a, a + 0.001 + r() * 0.027);
    ctx.lineWidth = 0.3 + r() * 0.87;
    ctx.strokeStyle = "rgba(167,225,255," + r() * 0.24 + ")";
    ctx.stroke();
  }
  ctx.restore();
  const fade = ctx.createLinearGradient(0, 0, 0, h);
  fade.addColorStop(0, "#080d17");
  fade.addColorStop(0.19, "#080d1700");
  fade.addColorStop(0.54, "#080d1700");
  fade.addColorStop(0.94, "#080d17");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, w, h);
  if (wide) {
    const sides = ctx.createLinearGradient(0, 0, w, 0);
    [0, 0.16, 0.76, 1].forEach((p, i) =>
      sides.addColorStop(p, i === 0 || i === 3 ? "#080d17" : "#080d1700"),
    );
    ctx.fillStyle = sides;
    ctx.fillRect(0, 0, w, h);
  }
}
function paint() {
  if (!online) sky($("space"));
  if (online && demo) sky($("testspace"), true);
}
new ResizeObserver(paint).observe($("space"));
paint();
function sync() {
  if (!online) return;
  const r = $("screen").getBoundingClientRect(),
    v = $("remote");
  const flip = $("flipLens").getBoundingClientRect();
  post("layout", {
    ...LiveKeyboard.layout(r),
    flipX: flip.x - r.x, flipY: flip.y - r.y, flipSize: flip.width,
    show: $("shade").hidden && (demo || !!actual.video) && hid?.status() === "ready",
    x: r.x,
    y: r.y,
    w: r.width,
    h: r.height,
    width: innerWidth,
    height: innerHeight,
    vw: demo ? Math.round(r.width) : CieloTuning.turned() ? v.videoHeight : v.videoWidth,
    vh: demo ? Math.round(r.height) : CieloTuning.turned() ? v.videoWidth : v.videoHeight,
    pad: opts.pad,
    hideCursor: CieloTuning.hideCursor,
    longPen: samsung && !opts.noPenHold,
  });
}
new ResizeObserver(() => {
  if (online) CieloTuning.orient();
  paint();
  fitPreview();
}).observe($("screen"));
$("remote").onresize = sync;
let refitFrame = 0;
function refitDisplay() {
  cancelAnimationFrame(refitFrame);
  refitFrame = requestAnimationFrame(() => {
    window.scrollTo(0,0);
    if (online) {
      $("plane").style.transform = "";
      post("resetZoom");
    }
    paint();
    fitPreview();
  });
}
window.addEventListener("resize", refitDisplay);
window.visualViewport?.addEventListener("resize", refitDisplay);

// Only a small set of UI flags crosses a display change. No passwords,
// tokens, pending key presses or capture permission decisions cross it.
window.detachDisplay = function() {
  if (busy || usbBusy || writingText || changingEDID || modalAction || LiveKeyboard.busy) return -1;
  stopExtras();
  if (!online) return 0;
  const state = (demo ? 2 : 1) | (full ? 4 : 0) | (want.speaker && !demo && AudioDevices.defaultOutput() ? 8 : 0)
    | (want.camera || want.mic ? 16 : 0);
  AudioDevices.reset();
  ++epoch;
  LiveKeyboard.stop();
  CieloTuning.stop();
  keys?.releaseAll();
  hid?.stop();
  if (call !== hid) call?.stop();
  clearTest();
  senseCamera(false);
  online = false;
  return state;
};
function resumeDisplay(flags: number) {
  flags = CieloCore.session_resume(flags);
  if (online || !(flags & 3)) return;
  start(!!(flags & 2), !!(flags & 8));
  if (flags & 4) focusMode(true);
  refitDisplay();
  if (flags & 16) toast(tr("Pantalla ajustada. Cámara y micro apagados."));
}

function systemShortcuts() {
  const macActions = [
    ["Spotlight", tr("⌘ Espacio"), "MetaLeft Space"],
    [tr("Cambiar"), "⌘ Tab", "MetaLeft Tab"],
    [tr("Copiar"), "⌘ C", "MetaLeft KeyC"],
    [tr("Pegar"), "⌘ V", "MetaLeft KeyV"],
    [tr("Deshacer"), "⌘ Z", "MetaLeft KeyZ"],
    [tr("Seleccionar"), "⌘ A", "MetaLeft KeyA"],
    [tr("Captura"), "⇧⌘ 4", "ShiftLeft MetaLeft Digit4"],
    [tr("Bloquear"), "⌃⌘ Q", "ControlLeft MetaLeft KeyQ"],
    [tr("Cerrar"), "⌘ W", "MetaLeft KeyW"],
    [tr("Buscar"), "⌘ F", "MetaLeft KeyF"],
    [tr("Cortar"), "⌘ X", "MetaLeft KeyX"],
    [tr("Rehacer"), "⇧⌘ Z", "ShiftLeft MetaLeft KeyZ"],
    [tr("Guardar"), "⌘ S", "MetaLeft KeyS"],
    [tr("Pestaña"), "⌘ T", "MetaLeft KeyT"],
    [tr("Forzar salida"), "⌥⌘ Esc", "AltLeft MetaLeft Escape"],
    [tr("Escritorios"), "⌃ ↑", "ControlLeft ArrowUp"],
    [tr("Anterior"), "⌃ ←", "ControlLeft ArrowLeft"],
    [tr("Siguiente"), "⌃ →", "ControlLeft ArrowRight"],
    ["Escape", "Esc", "Escape"],
    [tr("Intro"), "↵", "Enter"],
    [tr("Pantalla completa"), "⌃⌘ F", "ControlLeft MetaLeft KeyF"],
  ];
  const winActions = [
    [tr("Menú Inicio"), "Win", "MetaLeft"],
    [tr("Cambiar"), "Alt Tab", "AltLeft Tab"],
    [tr("Copiar"), "Ctrl C", "ControlLeft KeyC"],
    [tr("Pegar"), "Ctrl V", "ControlLeft KeyV"],
    [tr("Deshacer"), "Ctrl Z", "ControlLeft KeyZ"],
    [tr("Seleccionar"), "Ctrl A", "ControlLeft KeyA"],
    [tr("Recorte"), "Win ⇧ S", "MetaLeft ShiftLeft KeyS"],
    [tr("Bloquear"), "Win L", "MetaLeft KeyL"],
    [tr("Cerrar ventana"), "Alt F4", "AltLeft F4"],
    [tr("Buscar"), "Ctrl F", "ControlLeft KeyF"],
    [tr("Cortar"), "Ctrl X", "ControlLeft KeyX"],
    [tr("Rehacer"), "Ctrl Y", "ControlLeft KeyY"],
    [tr("Guardar"), "Ctrl S", "ControlLeft KeyS"],
    [tr("Pestaña"), "Ctrl T", "ControlLeft KeyT"],
    [tr("Administrador de tareas"), "Ctrl ⇧ Esc", "ControlLeft ShiftLeft Escape"],
    [tr("Explorador"), "Win E", "MetaLeft KeyE"],
    [tr("Escritorio"), "Win D", "MetaLeft KeyD"],
    [tr("Ejecutar"), "Win R", "MetaLeft KeyR"],
    [tr("Seguridad"), tr("Ctrl Alt Supr"), "ControlLeft AltLeft Delete"],
    [tr("Ajustar a la izquierda"), "Win ←", "MetaLeft ArrowLeft"],
    [tr("Ajustar a la derecha"), "Win →", "MetaLeft ArrowRight"],
    [tr("Vista de tareas"), "Win Tab", "MetaLeft Tab"],
    [tr("Pantalla completa"), "F11", "F11"],
  ];
  const extraProfiles: Record<string, string[][]> = {
    linux: [
      [tr("Actividades"),"Super","MetaLeft"], [tr("Cambiar"),"Alt Tab","AltLeft Tab"],
      [tr("Copiar"),"Ctrl C","ControlLeft KeyC"], [tr("Pegar"),"Ctrl V","ControlLeft KeyV"],
      ["Terminal","Ctrl Alt T","ControlLeft AltLeft KeyT"], [tr("Buscar"),"Ctrl F","ControlLeft KeyF"],
      [tr("Bloquear"),"Super L","MetaLeft KeyL"], [tr("Cerrar"),"Alt F4","AltLeft F4"],
      [tr("Pegar en terminal"),"Ctrl ⇧ V","ControlLeft ShiftLeft KeyV"], [tr("Escritorio"),"Super D","MetaLeft KeyD"],
      [tr("Pantalla completa"),"F11","F11"], [tr("Deshacer"),"Ctrl Z","ControlLeft KeyZ"],
    ],
    ipad: [
      [tr("Pantalla de inicio"),"⌘ H","MetaLeft KeyH"], [tr("Buscar"),tr("⌘ Espacio"),"MetaLeft Space"],
      [tr("Cambiar"),"⌘ Tab","MetaLeft Tab"], [tr("Copiar"),"⌘ C","MetaLeft KeyC"],
      [tr("Pegar"),"⌘ V","MetaLeft KeyV"], [tr("Seleccionar"),"⌘ A","MetaLeft KeyA"],
      [tr("Deshacer"),"⌘ Z","MetaLeft KeyZ"], [tr("Captura"),"⇧⌘ 3","ShiftLeft MetaLeft Digit3"],
      [tr("Rehacer"),"⇧⌘ Z","ShiftLeft MetaLeft KeyZ"], [tr("Buscar en página"),"⌘ F","MetaLeft KeyF"],
    ],
    bios: [
      [tr("Supr"),"Del","Delete"], [tr("Configurar"),"F2","F2"], [tr("Arranque"),"F12","F12"],
      [tr("Salir"),"Esc","Escape"], [tr("Intro"),"↵","Enter"], [tr("Guardar"),"F10","F10"],
      [tr("Arriba"),"↑","ArrowUp"], [tr("Abajo"),"↓","ArrowDown"], [tr("Izquierda"),"←","ArrowLeft"],
      [tr("Derecha"),"→","ArrowRight"], [tr("Avanzar"),"Tab","Tab"], [tr("Ayuda"),"F1","F1"],
    ],
  };
  return extraProfiles[targetOS] || (android ? AndroidTarget.actions : windows ? winActions : macActions);
}
let actions: string[][], favorites: number[], systemActionCount: number;
function isJetCall(value: ConferenceSession | JetSession | null): value is JetSession {
  return !!value && "rpc" in value;
}
function platformPicker(container: HTMLElement) {
  container.replaceChildren(...Object.keys(titles).map(os => {
    const chosen = os === targetOS;
    const b = btn(titles[os], () => {
      if (busy || chosen || LiveKeyboard.blockInteraction()) return;
      selectOS(os, true);
      if (activeView === "settings") settings();
      else if (activeView === "targets") chooseTarget();
    }, chosen ? "chosen" : "");
    b.dataset.os = os;
    b.setAttribute("aria-pressed", String(chosen));
    return b;
  }));
}
// Use the saved layout for this computer. The OS preference remains
// the default for unsaved devices and older profiles.
let draftLayout: string | undefined;
function activeLayout() {
  return !demo && draftLayout && Keys.layouts.includes(draftLayout) ? draftLayout : (opts[layoutKey()] || "ES");
}
function setLayout(code: string) {
  if (!Keys.layouts.includes(code) || LiveKeyboard.blockInteraction()) return;
  if (!demo) {
    draftLayout=code;
    if (online) saveItem(profiles[profileKey()].host,provider,currentUser);
    else pickedOS=true;
  }
  opts[layoutKey()] = code;
  save("opts", opts);
  selectOS(targetOS, false, true);
}
function chooseTarget() {
  if (busy) return;
  sheet(tr("Equipo que controlas"),"targets");
  p(tr("Elige el sistema operativo del equipo conectado al KVM. Cielo adaptará las teclas y los atajos."));
  const picker = el("div",null,"switch os targets");
  platformPicker(picker);
  section.append(picker);
  layoutPicker();
  if (android) row("monitor", tr("Cómo conectar un Android"), tr("HDMI y datos USB"), androidHelp);
  const done = btn(tr("Listo"), dismiss, "primary");
  done.id = "doneTarget";
  section.append(done);
}
function renderTarget() {
  $("selectedTarget").textContent = osName() + " · " + activeLayout();
  if (!online) return;
  const host = profiles[profileKey()]?.host || "";
  const title = demo ? tr("Prueba · ") + family() : matchingItem(host)?.name || host || family();
  const label = el("span", osName());
  label.insertAdjacentHTML("beforeend", icon("down"));
  $("target").replaceChildren(el("span", title), label);
  $("target").setAttribute("aria-label", tr("Equipo remoto") + " · " + title + " · " + osName());
  $("target").title = title + " · " + family() + " · " + $("selectedTarget").textContent;
}
function selectOS(value: string, persist: boolean, silent = false) {
  keys?.releaseAll();
  targetOS = Object.hasOwn(titles,value) ? value : "mac";
  windows = value === "win";
  android = value === "android";
  if (persist) {
    draftLayout=undefined;
    pickedOS = true;
    save("os", value);
    if (online && !demo) {
      save("os." + profileKey(), value);
      saveItem(profiles[profileKey()].host,provider,currentUser);
    }
  }
  const builtIn=systemShortcuts();
  systemActionCount=builtIn.length;
  actions = [...builtIn.map(action => [...action]), ...displayPersonalActions()];
  favorites = loadFavorites();
  const configured = pickedOS || get("os", null) || matchingItem($("host").value);
  $("device").textContent = configured ? (windows ? "PC" : titles[targetOS]) : "KVM";
  $("device").parentElement?.classList.toggle("longTitle", ["android","linux"].includes(targetOS));
  $("keyOS").textContent = osName() + " ⇄";
  renderTarget();
  if (online) {
    shortcuts();
    drawKeys();
    update();
    sync();
    if (!silent && activeView !== "targets") toast(tr("Teclado y atajos de {0}", osName()));
  }
}
$("keyOS").onclick = $("targetPicker").onclick = $("target").onclick = chooseTarget;
// Capture only initial markup, before connection data or user-created names exist.
const staticLabels = Array.from(document.querySelectorAll("[data-translate]"), node =>
  [node, node.textContent] as const);
const staticAttributes = ["aria-label", "title"].flatMap(attr =>
  Array.from(document.querySelectorAll("[" + attr + "]"), node =>
    [node, attr, node.getAttribute(attr) ?? ""] as const));
function translateMarkup() {
  document.documentElement.lang = CieloI18n.language;
  for (const [node, source] of staticLabels) node.textContent = tr(source);
  for (const [node, attr, source] of staticAttributes) node.setAttribute(attr, tr(source));
  for (const id of ["language","help","fit","expand","exit","quickLaunch"])
    $(id).title = $(id).getAttribute("aria-label") ?? "";
  keyboardClipboardControls();
  LiveKeyboard.labels();
}
function applyLanguage() {
  translateMarkup();
  syncNativeLanguage();
  homeLabels();
  updateTransport(true);
  selectOS(targetOS, false, true);
  $("toast").hidden = true;
  if (online) {
    renderTools();
    if (demo) {
      practiceLabels();
    }
  }
}
function languagePicker() {
  if (busy) return;
  sheet(tr("Idioma de la interfaz"), "languages");
  const {names, systemLanguage, preference} = CieloI18n;
  const choose = (code: string) => {
    if (!CieloI18n.choose(code)) return toast(tr("No se pudo guardar el idioma en este dispositivo."));
    applyLanguage();
    if (online) settings();
    else {
      dismiss();
      $("language").focus({preventScroll:true});
    }
  };
  const item = (code: string, label: string, detail?: string) => {
    const selected = code === preference;
    const button = btn("", () => choose(code), "item localeOption", selected ? "check" : "");
    const text = el("div", label, "grow");
    if (code !== "auto") text.lang = code;
    if (detail) text.append(el("div", detail, "sub"));
    button.dataset.language = code;
    button.setAttribute("aria-pressed", String(selected));
    button.append(text);
    section.append(button);
  };
  item("auto", tr("Usar el idioma del sistema"), names[systemLanguage()]);
  for (const [code, name] of Object.entries(names)) item(code, name);
  p(tr("Cambiar el idioma de Cielo no cambia la distribución del teclado remoto."));
  section.querySelector<HTMLElement>("[aria-pressed=true]")?.focus({preventScroll:true});
}
$("language").onclick = languagePicker;
LiveKeyboard.init();
translateMarkup();
setupConnection();
changeNet(net);
Journey.init();
// Qualify built-in copy/paste only where they appear beside local transfers.
// Keep saved favorites, custom labels and sequence definitions unchanged.
function favoriteButton(index: number, panel?: ()=>boolean) {
  const [name,hint,codes]=actions[index];
  let label=name;
  if (index<systemActionCount) {
    if (codes==="ControlLeft KeyC" || codes==="MetaLeft KeyC") label=tr("Copiar en remoto");
    if (codes==="ControlLeft KeyV" || codes==="MetaLeft KeyV") label=tr("Pegar en remoto");
  }
  const b=btn(label,()=>{
    if (panel) {
      if (!panel()) return;
      dismiss();
    }
    sendShortcut(codes);
  },panel ? "chip" : "");
  b.append(el("span",hint));
  b.setAttribute("aria-label",label+" · "+hint);
  return b;
}
function shortcuts() {
  $("quick").replaceChildren(
    ...favorites.map(i=>favoriteButton(i)),
    btn("", editShortcuts, "", "edit"),
  );
  $("quick").lastElementChild?.setAttribute("aria-label", tr("Editar atajos"));
  $("quick").lastElementChild?.setAttribute("title", tr("Editar atajos"));
  TestAssistant.resumeChip();
}
$("quickLaunch").onclick = () => {
  sheet(tr("Atajos"),"quickLaunch");
  const visible=currentPanel();
  const transfers=el("div");
  transfers.id="shortcutClipboard";
  heading(tr("Portapapeles local"));
  for (const action of ["paste","copy"] as const) {
    const button=el("button");
    button.type="button";
    button.id=action==="paste" ? "shortcutPaste" : "shortcutCopy";
    clipboardControl(button,action,visible);
    transfers.append(button);
  }
  section.append(transfers);
  heading(tr("Atajos remotos · {0}",osName()));
  if (favorites.length) {
    const list=el("div",null,"wrap");
    list.id="remoteFavorites";
    list.append(...favorites.map(i=>favoriteButton(i,visible)));
    section.append(list);
  }
  row("edit", tr("Editar atajos"), "", editShortcuts);
};
function sendShortcut(codes: string) {
  if (!online || !hid || !keys) return;
  if (!demo && (!actual.video || hid.status() !== "ready")) {
    toast(tr("Espera a que estén disponibles el vídeo y los controles."));
    return;
  }
  post("vibrate");
  if (LiveKeyboard.enabled) return LiveKeyboard.command(codes.split(" "));
  if (!keys.combo(codes.split(" "))) toast(tr("No se ha podido enviar el atajo."));
}
let symbolMode = false;
function typeSymbol(c: string) {
  if (!online || !keys || activeView || (!demo && !actual.video) || hid?.status() !== "ready")
    return toast(tr("Espera a que estén disponibles el vídeo y los controles."));
  post("vibrate");
  try {
    if (!keys.character(c,activeLayout(),targetOS)) toast(tr("Sin conexión de teclado."));
  } catch (error) { toast(errorText(error)); }
}
$("quickAt").onclick = () => typeSymbol("@");
$("symbolKeys").onclick = () => {
  symbolMode = !symbolMode;
  keys?.clearLatches();
  drawKeys();
};
$("layouts").onclick = () => showLayoutPicker();
function drawKeys() {
  const keyboardSession = keys;
  if (!keyboardSession || $("keys").hidden) return;
  const toggle=$("symbolKeys"), layout=activeLayout();
  const picker=$("layouts");
  picker.replaceChildren(el("span",layout));
  picker.insertAdjacentHTML("beforeend",icon("down"));
  picker.title=layoutName(layout);
  picker.setAttribute("aria-label",tr("Teclado remoto")+" · "+picker.title);
  $("quickAt").disabled=!Keys.supports("@",layout,targetOS);
  $("quickAt").title=$("quickAt").disabled ? tr("No disponible en esta distribución") : tr("Enviar @");
  toggle.textContent=symbolMode ? "ABC" : tr("Caracteres");
  toggle.setAttribute("aria-pressed",String(symbolMode));
  toggle.setAttribute("aria-label",symbolMode ? tr("Letras") : tr("Caracteres"));
  const rows: KeyCap[][] = symbolMode ? [
    [["Tab","⇥",1],["ArrowLeft","←",1],["Space",tr("espacio"),3],["ArrowRight","→",1],
      ["Backspace","⌫",1.4],["Enter","↵",1.4]]
  ] : android ? AndroidTarget.layout(keyboardSession, layout) : keyboardSession.layout(layout, !appleTarget());
  const identity=[layout,targetOS,CieloI18n.language].join(".");
  if (symbolMode && $("symbolGrid") && $("rows").dataset.map===identity) return;
  $("rows").dataset.map=identity;
  symbolSize.disconnect();
  $("rows").replaceChildren(
    ...(symbolMode ? [specialCharacterPanel(layout)] : []),
    ...rows.map((row) => {
      const r = el("div", null, "keyRow");
      for (const [code, label, size] of row) {
        const b = btn(
          code === "MetaLeft" && targetOS === "linux" ? "Super" : label,
          () => {
            if (keyboardSession !== keys || !online) return;
            if (!demo && (!actual.video || hid?.status() !== "ready")) {
              toast(tr("Espera a que estén disponibles el vídeo y los controles."));
              return;
            }
            post("vibrate");
            if (!keyboardSession.tap(code)) toast(tr("Sin conexión de teclado."));
          },
          "key" + (keyboardSession.active(code) ? " on" : ""),
        );
        b.dataset.code = code;
        b.style.flex = size + " 1 0";
        r.append(b);
      }
      return r;
    }),
  );
}
function keyboard(show = $("keys").hidden) {
  if (show && LiveKeyboard.enabled && !LiveKeyboard.direct()) return;
  if (show) closeTrack();
  if (!show) { symbolMode = false; keys?.releaseAll(); symbolSize.disconnect(); $("rows").replaceChildren(); }
  $("keys").hidden = !show;
  $("session").classList.toggle("typing", show);
  drawKeys();
  renderTools();
  sync();
}
$("dismissKeys").onclick = () => keyboard(false);
function physical(e: PhysicalKey, down: boolean) {
  // A later Tab or Enter from an interrupted sequence must not dismiss this warning.
  if (activeView === "inputPaused" && e.code !== "Escape") {
    e.preventDefault();
    return;
  }
  if (activeView && captureShortcutKey(e, down)) return;
  if (!online || !keys || !hid || activeView) return;
  if (LiveKeyboard.enabled && LiveKeyboard.physical(e, down)) return;
  if (!e.code) return;

  if (e.code === "Escape" && full) {
    if (down) focusMode(false);
    e.preventDefault();
    return;
  }
  if (!(demo || actual.video) || hid.status() !== "ready") return;
  if (
    !/^(Key[A-Z]|Digit\d|F\d{1,2}|Numpad\w+|Arrow\w+|(?:Alt|Shift|Control|Meta)(?:Left|Right)|Escape|Tab|Space|Enter|Backspace|Delete|End|Home|PageUp|PageDown|Insert|CapsLock|Comma|Period|Slash|Backslash|IntlBackslash|Semicolon|BracketLeft|BracketRight|Quote|Backquote|Minus|Equal)$/.test(
      e.code,
    )
  )
    return;
  e.preventDefault();
  if (e.repeat || handleClipboardShortcut(e,down)) return;
  // macOS Unicode events (including KeePassXC Auto-Type) can report virtual
  // key 0, i.e. KeyA, for every character. Even "a" needs mapping on AZERTY.
  // Ordinary hardware shortcuts, Tab and Enter stay on the physical path.
  const layout = activeLayout();
  if (desktopClient && window.CieloPlatform === "darwin" && e.code === "KeyA" &&
      !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && e.key &&
      (e.key !== "a" || (Keys.supports("a",layout,targetOS) && Keys.textPlan("a",layout,targetOS)[0][0] !== "KeyA")) &&
      !(e.key === "A" && e.getModifierState?.("CapsLock")) && !keys.held.has("KeyA")) {
    if (!down || e.isComposing) return;
    try {
      if (keys.character(e.key,layout,targetOS)) return;
    } catch (_) { /* Never include the event's text in diagnostics. */ }
    // Block the rest of the sequence, including submission of a partial field.
    const reason = tr("No se pudo enviar un carácter. Antes de continuar, revisa lo que se ha escrito en el equipo remoto y la distribución del teclado.");
    sheet(tr("Entrada interrumpida"),"inputPaused");
    p(reason);
    toast(tr("Entrada interrumpida"));
    return;
  }
  CieloTuning.physical(CieloTuning.modKey(e.code, targetOS === "mac" && opts.ctrl),down);
}
addEventListener("keydown", (e) => physical(e, true), true);
addEventListener("keyup", (e) => physical(e, false), true);
addEventListener("blur", () => keys?.releaseAll());
function focusMode(value: boolean) {
  full = value;
  $("bar").hidden = $("bottom").hidden = value;
  $("handle").hidden = !value;
  if (value) keyboard(false);
  post("fullscreen", { value });
  sync();
}
$("expand").onclick = () => focusMode(true);
$("handle").onclick = () => focusMode(false);
$("handle").onpointerenter = (e) => {
  if (e.pointerType === "mouse" && full) focusMode(false);
};
$("fit").onclick = () => {
  refitDisplay();
  toast(tr("Imagen ajustada"));
};
function practiceLabels() {
  $("lastKey").textContent = tr("Mueve el cursor");
  $("testHint").textContent = spen() ? tr("Prueba el ratón, el S Pen o el teclado") : tr("Prueba el ratón, el trackpad o el teclado");
}
function testHID(): CieloHidSession {
  const pressed = new Set<string>(), heldButtons = new Set<string>();
  practiceLabels();
  const label = (text: string) => {
    $("lastKey").textContent = text;
    $("testHint").textContent = tr("Prueba local · no se envía al ordenador");
  };
  return {
    status: () => "ready",
    stop() {}, flush() { return true; }, relative() { return false; }, idle: () => !heldButtons.size && !pressed.size,
    releaseAll() {
      heldButtons.clear();
      pressed.clear();
      this.onReset?.();
    },
    key(code, down) {
      if (down) {
        pressed.add(code);
        label(
          [...pressed]
            .map(
              (c) =>
                (android ? AndroidTarget.labels : { MetaLeft: appleTarget() ? "⌘" : windows ? "Win" : "Super", ControlLeft: appleTarget() ? "⌃" : "Ctrl",
                   ShiftLeft: "⇧", AltLeft: appleTarget() ? "⌥" : "Alt", AltRight: "AltGr", Space: tr("Espacio") })[c] ||
                c.replace(/^(Key|Digit)/, ""),
            )
            .join(" + "),
        );
      } else pressed.delete(code);
      return true;
    },
    move(x, y) {
      this.onActivity?.("absolute",x,y);
      $("cursor").style.left = (x + 32768) / 655.35 + "%";
      $("cursor").style.top = (y + 32768) / 655.35 + "%";
      return true;
    },
    button(b, d) {
      if (d) heldButtons.add(b); else heldButtons.delete(b);
      if (d) label({ left: tr("Clic izquierdo"), right: tr("Clic derecho"), middle: tr("Clic central") }[b] ?? b);
      if (d) Practice.hit(b);
      $("cursor").style.background = d ? "#5887ff" : "var(--mint)";
      return true;
    },
    wheel(x, y) {
      label(tr("Scroll ") + (y > 0 ? "↑" : y < 0 ? "↓" : x > 0 ? "→" : "←"));
      return true;
    },
  };
}
function appEvent(type: string, ...args: unknown[]) {
  const [a, b, c] = args;
  if (type === "updateRollback") return toast(tr("La actualización falló. Cielo ha restaurado la versión anterior."));
  if (type === "updateProgress" && typeof a === "number" && typeof b === "number") return AppUpdates.progress(a, b);
  if (type === "refit") return refitDisplay();
  if (type === "resumeDisplay" && typeof a === "number") return resumeDisplay(a);
  if (type === "orientation" && typeof a === "number" && typeof b === "number") {
    cameraAngle(a, b);
  } else if (type === "back") {
    if (activeView) dismiss();
    else if (!online && verified) editConnection();
    else if (!online && !busy) post("quit");
    else if (full) focusMode(false);
    else if (!$("track").hidden) closeTrack();
    else if (!$("keys").hidden) keyboard(false);
    else if (LiveKeyboard.enabled) LiveKeyboard.back();
    else exit();
  } else if (type === "physical" && typeof a === "string" && typeof b === "boolean") physical({ code: a, preventDefault() {} }, b);
  else if (type === "release") {
    LiveKeyboard.interrupt();
    keys?.releaseAll();
    hid?.releaseAll();
    stopExtras();
  } else if (type === "audioRoutesChanged" && online) AudioDevices.changed(a as AudioRouteState);
  else if (type === "background" && online) {
    LiveKeyboard.interrupt();
    if (["local-ocr","text","audioDevices","camera"].includes(activeView)) dismiss();
    stopExtras();
    keys?.releaseAll();
    hid?.releaseAll();
    AudioDevices.suspend();
    if (want.mic || want.camera || want.speaker) {
      want.camera = want.mic = want.speaker = false;
      void applyMedia();
      toast(tr("Cámara, micro y audio apagados al pasar a segundo plano."));
    }
  } else if (type === "input" && online && hid && !activeView && typeof a === "string" && ["move", "button", "wheel"].includes(a)) {
    if (a!=="button" || c!==true || !LiveKeyboard.blockInteraction()) CieloTuning.input(a,b,c);
  } else if (type === "zoom" && [a,b,c].every(Number.isFinite))
    $("plane").style.transform = "translate(" + b + "px," + c + "px) scale(" + a + ")";
  else if (type === "progress" && typeof a === "number" && typeof b === "number" && $("transfer"))
    $("transfer").textContent =
      b > 0 ? tr("Transfiriendo · ") + Math.round((100 * a) / b) + " %" : tr("Transfiriendo…");
}

let testFeed: CameraFeed | null = null, sensing = false;
function senseCamera(value: boolean) {
  if (value === sensing) return;
  sensing = value;
  if (!value) cameraAngle(0,0);
  post("cameraSensor", {value});
}
let testStreams: Record<string, MediaStream & {side?: string}> = {},
  testGeneration = 0;
function clearTest() {
  testFeed?.close();
  testFeed = null;
  testMeter(null);
  ++testGeneration;
  Object.values(testStreams).forEach((s) => s.getTracks().forEach((t) => t.stop()));
  testStreams = {};
  $("self").srcObject = null;
}
async function testMedia() {
  const now = ++testGeneration;
  for (const k of ["camera", "mic"] as const) {
    if (testStreams[k] && (!want[k] || testStreams[k].side !== (k === "camera" ? cameraChoice() : want.micDevice))) {
      if (k === "camera") { testFeed?.close(); testFeed = null; }
      testStreams[k].getTracks().forEach((t) => t.stop());
      delete testStreams[k];
    }
    if (!want[k] || testStreams[k]) continue;
    try {
      const s: MediaStream & {side?: string} = await navigator.mediaDevices.getUserMedia(
        k === "camera" ? { video: cameraConstraints(want) } : { audio: microphoneConstraints(want.micDevice) },
      );
      if (now !== testGeneration) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      if (k === "camera") {
        try { testFeed = cameraFeed(s, want); }
        catch (error) { s.getTracks().forEach(t => t.stop()); throw error; }
      }
      testStreams[k] = s;
      s.side = k==="camera" ? cameraChoice() : want.micDevice;
      if (k==="mic") s.getAudioTracks()[0].onended=()=>{
        if (testStreams.mic!==s) return;
        want.mic=false;
        void applyMedia();
      };
    } catch (e) {
      if (now !== testGeneration) return;
      want[k] = false;
      toast(tr("No se ha podido acceder al dispositivo. Revisa los permisos."));
    }
  }
  if (now !== testGeneration) return;
  $("self").srcObject = testFeed?.output || null;
  if (want.speaker) {
    try {
      await AudioDevices.practiceTone();
    } catch (e) {
      toast(tr("No se pudo reproducir el tono."));
    }
    if (now!==testGeneration) return;
    want.speaker = false;
  }
  actual = { ...want, video: true };
  testMeter(testStreams.mic);
  renderTools();
}
function renderTools() {
  if (!online) return;
  AudioDevices.sync();
  senseCamera(!!want.camera);
  $("cameraTile").hidden = !!opts.noPreview || !want.camera;
  $("flipLens").setAttribute("aria-label", desktopClient ? tr("Elegir cámara") : want.facing === "user" ? tr("Usar cámara trasera") : tr("Usar cámara frontal"));
  sync();
  $("handle").classList.toggle("capture", !!(actual.mic || actual.camera || want.mic || want.camera));
  const lens = activeLens()?.getSettings().facingMode || want.facing;
  $("self").style.transform = lens === "user" ? "scaleX(-1)" : "";
  $("live").innerHTML = (["mic", "camera"] as const)
    .filter((k) => actual[k])
    .map((k) => icon(k))
    .join("");
  const defs: [string, string, () => unknown][] = [
    ["keyboard", tr("Teclado"), () => LiveKeyboard.enabled ? LiveKeyboard.toolbar() : keyboard()],
    ["speaker", tr("Audio"), () => toggleMedia("speaker")],
    ["mic", tr("Micro"), () => toggleMedia("mic")],
    ["camera", tr("Cámara"), () => toggleMedia("camera")],
    ["usb", "USB", demo ? Practice.disk : DeviceSupport.driver().storage],
    ["extra", tr("Más"), toolbox],
    ["sliders", tr("Ajustes"), settings],
  ];
  $("tools").replaceChildren(
    ...defs.filter(([k]) => k==="camera" || k==="mic" || k==="speaker" ? DeviceSupport.media(k) : true).map(([k, text, fn]) => {
      const media = k === "mic" || k === "camera" || k === "speaker" ? k : null;
      const on = k === "keyboard" ? LiveKeyboard.enabled || !$("keys").hidden : !!media && !!actual[media] && (media==="camera" || !AudioDevices.paused(media));
      const b = btn("", fn, on ? "on" : media && want[media] ? "pending" : "");
      b.id = "t-" + k;
      b.innerHTML = icon(k === "keyboard" && LiveKeyboard.enabled ? "liveKeyboard" : k, !on && ["mic", "camera", "speaker"].includes(k));
      b.append(el("span", text));
      if (k === "keyboard" && LiveKeyboard.enabled) {
        b.title=tr("Traducción de teclado en directo");
        b.setAttribute("aria-label",b.title);
        b.classList.add("liveOn");
      }
      b.setAttribute("aria-pressed", String(on));
      return media ? AudioDevices.split(media, b) : b;
    }),
  );
}
function update() {
  if (!online || !hid) return;
  LiveKeyboard.refresh();
  const control = hid.status(),
    v = $("remote"),
    ready = control === "ready";
  const state = demo
    ? tr("Sin conexión al ordenador")
    : !ready
      ? tr("Reconectando controles…")
      : actual.video
        ? (net === "lan" ? "LAN" : "Tailscale") + " · " + v.videoWidth + " × " + v.videoHeight
        : tr("Esperando vídeo…");
  if ($("state").textContent !== state) {
    $("state").textContent = state;
    sync();
  }
  $("indicator").style.background = demo ? "#8bbaff" : ready && actual.video ? "var(--mint)" : "#ffdc8a";
  $("loading").hidden = demo || !!actual.video;
  $("remote").style.opacity = actual.video && !demo ? "1" : "0";
  q("#loading b").textContent = videoError ? tr("Reconectando vídeo") : tr("Conectando vídeo");
  q("#loading span").textContent = jet() ? (videoError || "WebRTC · JetKVM") : videoError ? tr("Comprueba WebRTC (FEC) en Ajustes") : "WebRTC · FEC";
}
setInterval(update, 600);
function startConference() {
  const id = epoch;
  const conference = new Conference({
    video: $("remote"),
    audio: $("sound"),
    beforeMicSend: AudioDevices.guardTrack,
    preview: $("self"),
    onState: (s) => {
      if (id !== epoch || call !== conference) return;
      actual = s;
      if (s.video) videoError = "";
      update();
      renderTools();
      sync();
    },
    onError: (err) => {
      if (id !== epoch || call !== conference) return;
      if (!actual.video) videoError = err;
      want.mic = conference.settings.mic;
      want.camera = conference.settings.camera;
      renderTools();
      toast(err);
    },
  });
  call = conference;
  applyMedia();
}
function applyMedia() {
  renderTools();
  if (demo) return testMedia();
  const session = call;
  if (!session) return Promise.resolve();
  return session.configure({ ...want, fec:CieloTuning.fec }).catch(() => {
    if (session === call) toast(tr("No se pudo iniciar el canal multimedia."));
  });
}
async function enableDevice(k: string) {
  if (!DeviceSupport.usb(k)) return false;
  if (otg[k] !== false) return true;
  const id=epoch;
  const names: Record<string, string> = {
    enable_camera: tr("la webcam"),
    enable_mic: tr("el micrófono"),
    start_flash: tr("el USB virtual"),
    start_cdrom: tr("el lector ISO"),
  };
  const name = names[k];
  if (!name) return false;
  if (
    !(await ask(
      tr("Activar {0}", name),
      tr("Expulsa primero las unidades que estés usando. El Comet volverá a conectar sus dispositivos USB y el ratón y el teclado podrían dejar de responder unos segundos."),
      tr("Activar"),
    ))
  )
    return false;
  if (id!==epoch || !online || !DeviceSupport.usb(k)) return false;
  toast(tr("Actualizando los dispositivos USB…"));
  await request("enable", { key: k });
  if (id!==epoch || !online) return false;
  const state=await request("otg");
  if (id!==epoch || !online) return false;
  otg=state;
  if (!otg[k]) throw Error(tr("Revisa los recursos USB disponibles en el Comet."));
  return true;
}
async function toggleMedia(k: "speaker" | "mic" | "camera") {
  const id = epoch, generation = AudioDevices.generation();
  if (!DeviceSupport.media(k)) return;
  if (k!=="camera" && AudioDevices.cancelPending(k)) return;
  if (jet() && !demo && !want[k] && jetUSB?.[jetPort[k]] !== true) {
    if (!await changeJetUSB(jetPort[k],true)) return;
  }
  if (!jet() && !want[k] && !demo && k !== "speaker" && !(await enableDevice("enable_" + k))) return;
  if (id !== epoch || !online || generation!==AudioDevices.generation() || !DeviceSupport.media(k)) return;
  if (k!=="camera" && !want[k] && !(await AudioDevices.prepare(k))) return;
  if (id !== epoch || !online || generation!==AudioDevices.generation() || !DeviceSupport.media(k)) return;
  want[k] = !want[k];
  await applyMedia();
}
function start(test: boolean, listen = false) {
  epoch++;
  online = true;
  demo = test;
  Practice.reset(test);
  actual = { video: demo };
  want = { camera: false, mic: false, speaker: listen,
    facing: opts.facing || "user", device: opts.device || "", quality: opts.quality || "auto" };
  cameraTrim(opts.trim || 0);
  otg = {};
  DeviceSupport.reset();
  videoError = "";
  $("host").blur();
  $("pass").blur();
  $("pass").value = "";
  $("home").hidden = true;
  $("session").hidden = false;
  $("pad").hidden = !test;
  $("remote").hidden = test;
  renderTarget();
  $("state").textContent = "";
  $("plane").style.transform = "";
  post("active");
  call = null;
  hid = test ? testHID() : jet() ? (call = makeJetSession(epoch)) : startHID(true);
  keys = new Keys(hid);
  CieloTuning.start();
  const sessionKeys = keys;
  clipboardModifiers.clear();
  hid.onReset = () => {
    sessionKeys.reset();
    if (keys===sessionKeys) {
      clipboardModifiers.clear();
      CieloTuning.reset();
      LiveKeyboard.interrupt();
    }
  };
  keys.onChange = drawKeys;
  shortcuts();
  keyboard(false);
  LiveKeyboard.start();
  update();
  sync();
  if (!test && jet() && call) {
    const session = call;
    Promise.resolve(session.configure({...want})).catch(e => {
      if (call === session) { videoError = e.message; update(); toast(errorText(e)); }
    });
  } else if (!test) {
    const id = epoch;
    request("otg")
      .then((data) => {
        if (id === epoch) otg = data;
      })
      .catch(() => {});
    startConference();
    void DeviceSupport.refresh(false).then(()=>{if (id===epoch && online) renderTools();});
  }
  paint();
}
async function exit() {
  if (usbBusy || writingText || changingEDID) {
    toast(tr("Espera a que termine la transferencia."));
    return;
  }
  if (
    !demo &&
    !(await ask(
      tr("Cerrar conexión"),
      tr("Se apagarán el micrófono y la cámara. Las unidades montadas seguirán conectadas al ordenador."),
      tr("Cerrar sesión"),
    ))
  )
    return;
  closeSession();
}
function closeSession() {
  stopExtras();
  AudioDevices.reset();
  epoch++;
  LiveKeyboard.stop();
  CieloTuning.stop();
  keys?.releaseAll();
  senseCamera(false);
  hid?.stop();
  if (call !== hid) call?.stop();
  clearTest();
  hid = keys = call = null;
  online = false;
  DeviceSupport.reset();
  demo = false;
  TestAssistant.stop();
  Practice.reset(false);
  focusMode(false);
  post("disconnect");
  closeTrack();
  $("session").hidden = true;
  $("home").hidden = false;
  refreshConnection();
  $("toast").hidden = true;
  paint();
}
$("exit").onclick = exit;

function activeLens() {
  return demo ? testStreams.camera?.getVideoTracks()[0] : call?.peers?.video?.track;
}
function fitPreview() {
  const v = $("self");
  if (v.videoWidth && v.videoHeight) {
    const tile = $("cameraTile"), screen = $("screen");
    tile.style.aspectRatio = v.videoWidth + "/" + v.videoHeight;
    const maxH = Math.max(46, screen.clientHeight * .41);
    const maxW = Math.min(192, Math.max(78, screen.clientWidth * .27));
    tile.style.width = Math.max(56, Math.min(maxW, maxH * v.videoWidth / v.videoHeight)) + "px";
  }
  sync();
}
$("self").onresize = fitPreview;
new ResizeObserver(sync).observe($("cameraTile"));
function rememberLens(options: LensOptions) {
  if (options.facing) {
    opts.lenses ||= {};
    opts.lenses[options.facing] = {device:options.device || "", lensName:options.lensName || ""};
  }
  Object.assign(opts, options);
  Object.assign(want, options);
  save("opts", opts);
}
$("flipLens").onclick = async () => {
  const button = $("flipLens");
  if (!online || !want.camera || button.disabled) return;
  button.disabled = true;
  const id = epoch;
  if (desktopClient) { button.disabled = false; return cameraSettings(); }
  const facing = want.facing === "user" ? "environment" : "user";
  opts.lenses ||= {};
  opts.lenses[want.facing ?? "user"] = {device:want.device || "", lensName:opts.lensName || ""};
  rememberLens({facing, ...(opts.lenses[facing] ?? {device:"", lensName:""})});
  try {
    await applyMedia();
    if (online && epoch === id && want.camera) {
      renderTools();
      toast(cameraLabel());
    }
  } finally { button.disabled = false; }
};
const qualityNames: Record<string, string> = { get eco() { return tr("Ahorro"); }, auto: "Auto", hd: "Full HD" };
function cameraChoice() {
  return [want.facing, want.device, want.quality].join("/");
}
function cameraLabel() {
  return want.device ? (opts.lensName || tr("Cámara elegida")) : desktopClient ? tr("Automática") : want.facing === "user" ? tr("Frontal") : tr("Trasera");
}
let cameraView = 0, sample: {track: string; ssrc: number; time: number; bytes: number};
async function cameraSettings(pickerFirst = false) {
  sheet(tr("Cámara y calidad"), "camera");
  const generation = ++cameraView;
  const visible = () => activeView === "camera" && generation === cameraView && online;
  const select = async (options: LensOptions) => {
    if (!visible()) return;
    rememberLens(options);
    if (want.camera) await applyMedia();
    if (visible()) cameraSettings(pickerFirst);
  };
  const quality = el("div", null, "switch os");
  for (const [id, name] of Object.entries(qualityNames)) {
    const b = btn(name, () => select({ quality:id }), want.quality === id ? "chosen" : "");
    b.dataset.quality = id;
    quality.append(b);
  }
  section.append(quality);
  p(jet() ? tr("El ajuste de calidad cambia la compresión MJPEG. El ordenador remoto y la webcam USB acuerdan la resolución.") : {
    eco: tr("640 × 480 a 24 fps. WebRTC intenta limitar la cámara a 850 kb/s."),
    auto: tr("960 × 720 a 30 fps. Formato 4∶3 para el Comet. WebRTC adapta el envío a la red."),
    hd: tr("1920 × 1080 a 30 fps. Mayor consumo de datos. El Comet puede recortar o reducir la imagen."),
  }[want.quality === "eco" || want.quality === "hd" ? want.quality : "auto"]);
  const metrics = el("div", null, "cameraStats");
  metrics.id = "cameraStats";
  section.append(metrics);
  reportCamera();
  const preview = row("eye", tr("Vista previa de tu cámara"), tr("Ocultar la vista previa no apaga la cámara."), () => {
    opts.noPreview = !opts.noPreview;
    save("opts", opts);
    renderTools();
    preview.setAttribute("aria-pressed", String(!opts.noPreview));
    if (preview.lastElementChild) preview.lastElementChild.outerHTML = icon(opts.noPreview ? "plus" : "check");
  }, !opts.noPreview);
  preview.setAttribute("aria-pressed", String(!opts.noPreview));
  row("switch", tr("Girar imagen 90°"), opts.trim ? tr("Corrección · ") + opts.trim*90 + "°" : tr("Giro automático"), () => {
    opts.trim = ((opts.trim || 0) + 1) % 4;
    cameraTrim(opts.trim);
    save("opts", opts);
    cameraSettings();
  });
  const advanced = Array.from(section.children);
  heading(tr("Cámara del {0}", localDevice()));
  const choose = (facing: string, device = "", lensName = "") => select({facing, device, lensName});
  for (const [side, name] of desktopClient ? [["user",tr("Predeterminada")]] : [["user", tr("Frontal")], ["environment", tr("Trasera")]]) {
    row("camera", name, tr("Automática"), () => choose(side), !want.device && want.facing === side).dataset.side = side;
  }
  if (want.camera && !desktopClient) p(tr("Cambia de cámara con las flechas de la vista previa. Si cambias la calidad, el vídeo podría interrumpirse unos segundos."));
  const list = el("div");
  section.append(list);
  if (pickerFirst) section.append(...advanced);
  async function detect(ask: boolean) {
    let devices: MediaDeviceInfo[] = [];
    let temporary;
    try {
      if (ask && !want.camera) {
        temporary = await navigator.mediaDevices.getUserMedia({video:true, audio:false});
      }
      if (!visible()) return;
      devices = (await navigator.mediaDevices.enumerateDevices())
        .filter(d => d.kind === "videoinput" && d.deviceId && d.label);
    } catch (_) {
      if (visible()) toast(tr("No se pudo obtener la lista de cámaras. Comprueba si Cielo tiene permiso para usar la cámara."));
    } finally {
      temporary?.getTracks().forEach(t => t.stop());
    }
    if (!visible()) return;
    list.replaceChildren();
    for (const d of devices) {
      const facing = /front|frontal|user/i.test(d.label) ? "user" : "environment";
      const b = btn(d.label, () => choose(facing, d.deviceId, d.label),
        "item lens" + (want.device === d.deviceId ? " selected" : ""), want.device === d.deviceId ? "check" : "camera");
      list.append(b);
    }
    if (!devices.length && !ask && !want.camera) {
      list.append(btn(tr("Detectar cámaras"), async b => { b.disabled = true; await detect(true); }, "secondary"),
        el("p",tr("Para identificar las cámaras por su nombre, Cielo activa la cámara un momento. Las imágenes se quedan en tu {0}.", localDevice())));
    } else {
      list.append(el("p", desktopClient ? tr("Aparecen las cámaras que comparte el sistema.") : tr("Solo verás los objetivos que Android comparte con WebView. A veces varios aparecen como una sola cámara.")));
    }
    if (want.device && !devices.some(d => d.deviceId === want.device))
      list.append(el("p",tr("No se encuentra la cámara guardada. Elige otra.")));
  }
  await detect(false);
}
async function reportCamera() {
  const box = $("cameraStats");
  if (!box) return;
  const track = activeLens();
  if (!track || track.readyState !== "live") {
    box.textContent = tr("Cámara apagada · ") + cameraLabel();
    return;
  }
  const t = track.getSettings();
  const summary = [tr("Captura local · ") + (t.width ? t.width + " × " + t.height : tr("activa"))];
  if (demo) summary.push(tr("Prueba local · sin envío"));
  else if (jet()) {
    const stats = isJetCall(call) ? call.cameraStats : null;
    summary.push(stats ? "JetKVM · MJPEG · " + stats.width+" × "+stats.height+" · "+Math.round(stats.fps || 0)+" fps" : tr("Esperando a que el equipo abra la cámara"));
  } else {
    const pc = call?.peers.video?.pc;
    let output = tr("Esperando datos de envío…");
    try {
      if (!pc) return;
      const stats = await pc.getStats();
      stats.forEach(r => {
        if (r.type !== "outbound-rtp" || r.kind !== "video" || !r.bytesSent) return;
        const parts = [tr("Envío al Comet")];
        const codec = stats.get(r.codecId)?.mimeType?.split("/")[1];
        if (codec) parts.push(codec);
        if (r.frameWidth && r.frameHeight) parts.push(r.frameWidth + " × " + r.frameHeight);
        if (r.framesPerSecond != null) parts.push(Math.round(r.framesPerSecond) + " fps");
        if (sample?.track === track.id && sample.ssrc === r.ssrc && r.timestamp > sample.time && r.bytesSent >= sample.bytes)
          parts.push(Math.round(8 * (r.bytesSent - sample.bytes) / (r.timestamp - sample.time)) + " kb/s");
        sample = {track:track.id,ssrc:r.ssrc,time:r.timestamp,bytes:r.bytesSent};
        output = parts.join(" · ");
      });
    } catch (_) {}
    summary.push(output);
  }
  if (box === $("cameraStats")) box.textContent = summary.join("\n");
}
setInterval(reportCamera, 1500);

function forgetPasswordRow() {
  const item = online && !demo && profiles[profileKey()]?.host ? matchingItem(profiles[profileKey()].host) : undefined;
  if (item?.unlock && !desktopClient) row("lock",tr("Borrar contraseña guardada"),tr("Conservar este KVM en la lista"),async ()=>{
    const id=epoch;
    if (!await ask(tr("Borrar contraseña"),tr("Cielo conservará este KVM y sus perfiles. Te pedirá la contraseña la próxima vez que te conectes."),tr("Borrar")) || id!==epoch) return;
    await request("credential",{action:"clear",user:jet() ? "" : currentUser});
    if (id!==epoch) return;
    saveItem(item.host,provider,currentUser,item.name,false);
    toast(tr("Contraseña eliminada."));
  });
}

// Collect the rows emitted by the synchronous panel helpers into a native
// disclosure. Only a user's toggle changes the default. A search can reveal
// one control without changing the next visit or any KVM preferences.
function advancedSettings(panel: "settings" | "tools" | "video", hint: string, render: () => void) {
  const start = section.childElementCount;
  render();
  const controls = Array.from(section.children).slice(start);
  if (!controls.length) return;
  const group = el("details", null, "advancedSettings");
  const summary = el("summary", null, "item");
  const label = el("span", tr("Configuración avanzada"), "grow");
  label.append(el("span", hint, "sub"));
  summary.id = "advancedToggle";
  summary.innerHTML = icon("sliders");
  summary.append(label);
  summary.insertAdjacentHTML("beforeend", icon("chevron"));
  const key = "advanced." + panel;
  group.open = get<unknown>(key, false) === true;
  summary.onclick = event => {
    event.preventDefault();
    group.open = !group.open;
    try { save(key, group.open); } catch (_) { /* Storage may be unavailable. */ }
    if (group.open) summary.scrollIntoView({block:"start"});
  };
  group.append(summary, ...controls);
  section.append(group);
}

function settings() {
  // Changing the target or pointer options redraws this sheet in place.
  const scroll = activeView === "settings" ? $("sheet").scrollTop : 0;
  sheet(tr("Ajustes"), "settings");
  const basic = el("h3", tr("Ajustes básicos"));
  basic.id = "basicSettings";
  section.append(basic);
  videoEntry();
  CieloTuning.entry();
  if (DeviceSupport.media("mic") || DeviceSupport.media("speaker"))
    row("sound",tr("Sonido y micrófono"),tr("Dispositivos, Bluetooth y pruebas de audio"),()=>AudioDevices.panel()).id="audioSettings";
  if (DeviceSupport.media("camera")) row("camera", tr("Cámara y calidad"), cameraLabel() + " · " + qualityNames[want.quality ?? "auto"], () => cameraSettings()).id = "cameraSettings";
  storageEntry();
  Journey.supportRow();
  deviceSettings("settings");
  heading(tr("Pantalla y ratón"));
  row("fit", tr("Reajustar pantalla"), samsung ? tr("Reajustar al pasar de DeX al móvil o al monitor") : tr("Volver a encajar el vídeo en la ventana"), () => {
    dismiss();
    post("refreshDisplay");
  }).id = "refreshDisplay";
  if (!demo) row("mouse",tr("Alinear el ratón"),tr("Corregir desfase de posición y escala"),pointerPanel).id="alignPointer";
  if (spen()) row("mouse", tr("Clic derecho con el S Pen"), tr("Mantén la punta quieta sobre la pantalla"), () => toggle("noPenHold"), !opts.noPenHold);
  if (!desktopClient) row(
    "mouse",
    opts.pad ? tr("Usar la pantalla como trackpad") : tr("Toque directo"),
    opts.pad ? tr("Desliza para mover. Toca para hacer clic.") : tr("El cursor va al punto que tocas."),
    () => toggle("pad"),
  );
  if (!desktopClient) row("help", spen() ? tr("Gestos y S Pen") : tr("Gestos y ratón"), tr("Zoom, arrastre y clic derecho"), gestures);

  heading(tr("Equipo que controlas"));
  const picker = el("div", null, "switch os targets");
  platformPicker(picker);
  section.append(picker);
  layoutPicker();
  LiveKeyboard.settingsRow();
  row("edit", tr("Atajos de {0}", osName()), favorites.length === 1 ? tr("1 acción rápida") : tr("{0} acciones rápidas", favorites.length), editShortcuts);
  if (android) row("info", tr("Conectar un Android"), tr("HDMI y control por USB"), androidHelp);
  heading(tr("Sesión y ayuda"));
  row("globe", tr("Idioma de la interfaz"), CieloI18n.names[CieloI18n.language], languagePicker).id = "languageSettings";
  Journey.sessionRows();
  row("extra", tr("Herramientas de {0}", family()), tr("Vídeo, encendido, texto y consola"), toolbox);
  CieloSearch.attach("settings");
  $("sheet").scrollTop = scroll;
  function toggle(k: "pad" | "noPenHold") {
    opts[k] = !opts[k];
    save("opts", opts);
    settings();
  }
}
function gestures() {
  sheet(tr("Control remoto"));
  heading(tr("Dedo"));
  p(
    tr("Toca para hacer clic o mantén pulsado para abrir el menú contextual. Para arrastrar, toca dos veces y desliza el dedo sin levantarlo en el segundo toque."),
  );
  heading(tr("Dos o tres dedos"));
  p(
    tr("Desplázate con dos dedos. Sepáralos o júntalos para cambiar el zoom. Con tres dedos puedes mover la imagen ampliada. El botón de encuadre restablece el zoom."),
  );
  if (spen()) {
  heading("S Pen");
  p(
    tr("Para hacer clic derecho, acerca el S Pen a la pantalla y pulsa y suelta el botón lateral. También puedes mantenerlo pulsado al tocar la pantalla. Si se abre Air Command, deja la punta apoyada sin pulsar el botón. Puedes desactivar la pulsación larga en Ajustes."),
  );
  }
  heading(samsung ? "DeX" : tr("Ratón"));
  p(
    tr("Los botones y la rueda del ratón actúan sobre el ordenador remoto. En pantalla completa, lleva el puntero al borde superior para que vuelva a aparecer la barra."),
  );
}
async function diagnostics() {
  sheet(tr("Diagnóstico"), "diag");
  p(tr("Consultando el Comet…"));
  const visible = currentPanel();
  const [dev,info,cap] = await Promise.all([optional(request("otg")),optional(gl("info")),optional(gl("capability"))]);
  if (!visible()) return;
  if (dev) otg = dev;
  section.replaceChildren();
  const yn = (v: unknown) => (v === true ? tr("Activo") : v === false ? tr("Inactivo") : tr("Sin datos"));
  heading(tr("Conexión"));
  p(
    (net === "lan" ? tr("Red local") : "Tailscale") +
      " · " +
      profiles[profileKey()].host +
      " · " +
      (hid?.status() === "ready" ? tr("Controles conectados") : tr("Sin controles")),
  );
  const detail = [info?.system?.kvmd?.version, cap?.capability?.cpu_model].filter(v => typeof v === "string");
  if (detail.length) p("Comet · " + detail.join(" · "));
  const metrics = el("div");
  metrics.id = "signal";
  section.append(metrics);
  measure();
  heading("WebRTC (FEC)");
  p(
    actual.video
      ? $("remote").videoWidth + " × " + $("remote").videoHeight
      : videoError || tr("Esperando vídeo…"),
  );
  p(
    tr("Audio HDMI · ") +
      yn(actual.speaker) +
      tr(" · Micro · ") +
      yn(actual.mic) +
      tr(" · Cámara · ") +
      yn(actual.camera),
  );
  const camStats = el("div", null, "cameraStats");
  camStats.id = "cameraStats";
  section.append(camStats);
  reportCamera();
  if (dev)
    for (const [k, label] of Object.entries({
      enable_mic: tr("Micrófono USB"),
      enable_camera: tr("Webcam USB"),
      start_flash: tr("Disco USB"),
      start_cdrom: tr("Lector ISO"),
    })) {
      row(
        "usb",
        label,
        yn(dev[k]),
        async () => {
          if (dev[k] === false) {
            await enableDevice(k);
            diagnostics();
          }
        },
        dev[k] === true,
      ).disabled = dev[k] !== false;
    }
  else p(tr("Comprueba los dispositivos USB en la consola del Comet."));
  p(tr("La cámara requiere el firmware 1.10.0 o posterior y WebRTC (FEC)."));
  section.append(
    btn(
      tr("Preparar WebRTC (FEC)"),
      async () => {
        if (
          await ask(
            tr("Cambiar transmisión"),
            tr("Cielo desactivará WebRTC (Native) en el Comet y reiniciará la transmisión. Esto puede interrumpir otras sesiones."),
            tr("Continuar"),
          )
        ) {
          const session = call;
          if (!session || !online || jet() || !DeviceSupport.check("video.fec")) return;
          await request("fec");
          if (session !== call || !online) return;
          session.stop();
          want.mic = want.camera = false;
          startConference();
        }
      },
      "secondary",
    ),
  );
}
const size = (n: number) =>
  !Number.isFinite(n)
    ? ""
    : n >= 1073741824
      ? (n / 1073741824).toFixed(1) + " GB"
      : n >= 1048576
        ? (n / 1048576).toFixed(1) + " MB"
        : Math.ceil(n / 1024) + " kB";
async function drive() {
  if (demo) {
    sheet(tr("USB virtual"));
    p(
      tr("Cuando te conectes al Comet, podrás subir archivos y montar su almacenamiento como una unidad USB en el ordenador remoto. También podrás montar imágenes ISO."),
    );
    heading(tr("Para recuperar archivos"));
    p(
      tr("En el ordenador remoto, copia los archivos a la unidad y expúlsala. Después, desconéctala en Cielo para poder guardar los archivos en tu {0}.", localDevice()),
    );
    return;
  }
  if (usbBusy) {
    toast(tr("Hay una operación en curso."));
    return;
  }
  sheet(tr("USB virtual"), "drive");
  p(tr("Leyendo el almacenamiento…"));
  let state;
  try {
    state = await request("state");
  } catch (e) {
    if (activeView === "drive") {
      section.replaceChildren();
      p(errorText(e));
      row("reload", tr("Volver a intentar"), "", drive);
    }
    return;
  }
  if (activeView !== "drive") return;
  section.replaceChildren();
  const mounted = state.drive_partition?.connected,
    iso = state.drive?.connected;
  if (state.busy) {
    p(tr("El Comet está ocupado."));
    row("reload", tr("Actualizar"), "", drive);
    return;
  }
  if (mounted || iso) {
    heading(mounted ? tr("USB conectado al ordenador") : tr("Imagen conectada al ordenador"));
    p(
      tr("Expulsa la unidad en el ordenador remoto antes de desconectarla en Cielo. Las transferencias se reanudarán al desmontarla."),
    );
    section.append(
      btn(
        tr("Ya la he expulsado · Desconectar"),
        () => changeDrive(mounted ? "eject" : "ejectDisc"),
        "primary",
      ),
    );
  } else {
    if (otg.start_flash === false && DeviceSupport.usb("start_flash"))
      row("usb", tr("Activar disco USB"), tr("Permite compartir archivos con el ordenador"), async () => {
        if (await enableDevice("start_flash")) drive();
      });
    const store = state.storage,
      files = Object.entries<{size: number; complete?: boolean}>(store?.images || {});
    if (!state.online || !store) {
      p(tr("Almacenamiento no disponible. Revisa los dispositivos USB en Ajustes."));
      return;
    }
    const free = store.parts?.[""]?.free ?? store.free;
    p((files.length === 1 ? tr("1 archivo") : tr("{0} archivos", files.length)) + (free != null ? " · " + tr("{0} libres", size(free)) : ""));
    if (otg.start_flash !== false && DeviceSupport.check("media.writable"))
      section.append(btn(tr("Montar USB en el ordenador"), () => changeDrive("mount"), "primary", "usb"));
    if (DeviceSupport.check("media.upload")) section.append(btn(tr("Subir desde el {0}", localDevice()), () => changeDrive("upload"), "secondary", "upload"));
    if (DeviceSupport.check("media.download")) row("download", tr("Imagen desde URL"), tr("Descargar en el Comet"), remoteMedia);
    if (files.length) heading(tr("Archivos del Comet"));
    for (const [name, file] of files) {
      if (DeviceSupport.check("media.read")) row(
        "download",
        name,
        file.complete === false ? tr("Incompleto") : size(file.size) + " · " + tr("Guardar en {0}", desktopClient ? localDevice() : "Android"),
        () => changeDrive("download", { name }),
      ).disabled = file.complete === false;
      if (/\.iso$/i.test(name) && file.complete !== false && DeviceSupport.check("media.mount"))
        row("usb", tr("Montar como CD/DVD"), tr("Solo lectura"), async () => {
          if (await enableDevice("start_cdrom")) changeDrive("disc", { name });
        });
      if (/\.(img|raw|iso)$/i.test(name) && file.complete !== false && DeviceSupport.check("media.disk"))
        row("usb", tr("Montar como disco USB"), tr("Imagen de disco · Solo lectura"), async () => {
          if (await enableDevice("start_cdrom")) changeDrive("disc", { name, disk: true });
        });
      if (DeviceSupport.check("media.delete")) row("usb", tr("Eliminar del Comet"), name, async () => {
        if (await confirmed(tr("Eliminar archivo"), tr("Se borrará {0} del almacenamiento del Comet de forma permanente.", name),
            () => request("remove", {name}), tr("Eliminar"))) await drive();
      });
    }
  }
  row("reload", tr("Actualizar"), "", drive);
}
async function changeDrive(op: DriveCommand, args: {name?: string; disk?: boolean} = {}) {
  if (usbBusy || !online || jet() || demo) return;
  const id = epoch;
  const feature: Partial<Record<DriveCommand,CapabilityId>> = {
    mount:"media.writable", upload:"media.upload", download:"media.read", disc:args.disk?"media.disk":"media.mount",
  };
  const capability=feature[op];
  if (capability && !DeviceSupport.check(capability)) return;
  if (
    op === "mount" &&
    !(await ask(
      tr("Compartir unidad"),
      tr("El ordenador remoto podrá leer y modificar todos los archivos de esta unidad."),
      tr("Montar USB"),
    ))
  )
    return;
  if (id!==epoch || !online || (capability && !DeviceSupport.check(capability))) return;
  usbBusy = true;
  sheet(tr("USB virtual"), "transfer");
  const msg = el("p", tr("Esperando al dispositivo…"));
  msg.id = "transfer";
  section.append(msg);
  try {
    await request(op, args);
    if (["mount", "disc", "eject", "ejectDisc"].includes(op)) {
      let confirmed = false;
      for (let i = 0; i < 8; i++) {
        await sleep(550);
        const s = await request("state");
        const d = op === "mount" || op === "eject" ? s.drive_partition : s.drive;
        if (d?.connected === (op === "mount" || op === "disc") && !s.busy) {
          confirmed = true;
          break;
        }
      }
      if (!confirmed) throw Error(tr("El Comet aún no ha confirmado el cambio. Comprueba el estado."));
    }
    toast(tr("Operación completada"));
  } catch (e) {
    toast(errorText(e));
  } finally {
    usbBusy = false;
    if (id === epoch && activeView === "transfer") drive();
  }
}

let levelContext: AudioContext | null, levelStream: MediaStream | null;
function testMeter(stream: MediaStream | null) {
  if (stream === levelStream) return;
  levelStream = stream;
  if (levelContext) {
    levelContext.close().catch(() => {});
    levelContext = null;
  }
  const box = $("meter");
  box.hidden = !stream;
  if (!stream) return;
  try {
    const c = (levelContext = new AudioContext()),
      probe = c.createAnalyser(),
      source = c.createMediaStreamSource(stream);
    probe.fftSize = 128;
    source.connect(probe);
    const bars = Array.from({ length: 14 }, () => el("i"));
    box.replaceChildren(...bars);
    const data = new Uint8Array(probe.frequencyBinCount);
    function frame() {
      if (c !== levelContext) return;
      probe.getByteFrequencyData(data);
      bars.forEach((item, i) => (item.style.height = 12 + data[i] * 0.34 + "%"));
      requestAnimationFrame(frame);
    }
    frame();
  } catch (_) {
    box.hidden = true;
  }
}
async function measure() {
  if (!online || demo || activeView !== "diag" || !$("signal")) return;
  try {
    const pc = call?.peers.video?.pc;
    if (!pc) return;
    const stats = await pc.getStats();
    if (pc !== call?.peers.video?.pc || activeView !== "diag") return;
    let fps = NaN, latency = NaN, loss = NaN;
    stats.forEach((s) => {
      if (s.type === "inbound-rtp" && s.kind === "video") {
        fps = s.framesPerSecond;
        if (s.packetsReceived > 0)
          loss = Math.max(0, (s.packetsLost * 100) / (s.packetsReceived + s.packetsLost));
      }
      if (s.type === "candidate-pair" && s.state === "succeeded" && s.nominated)
        latency = s.currentRoundTripTime * 1000;
    });
    const values = [];
    if (Number.isFinite(fps)) values.push(fps.toFixed(0) + " fps");
    if (Number.isFinite(latency)) values.push(latency.toFixed(0) + " ms RTT");
    if (Number.isFinite(loss)) values.push(tr("{0} % perdido", loss.toFixed(1)));
    if ($("signal")) $("signal").textContent = values.join(" · ");
  } catch (_) {}
}
setInterval(measure, 2000);
