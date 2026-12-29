"use strict";
const $ = (id) => document.getElementById(id),
  q = (s) => document.querySelector(s);
const section = $("contents"),
  sleep = (t) => new Promise((done) => setTimeout(done, t));
const get = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch (e) {
    return fallback;
  }
};
const save = (key, v) => localStorage.setItem(key, JSON.stringify(v));
const opts = get("opts", { layout: "ES", pad: false, reverse: false, ctrl: false });
const desktopClient = !!window.CieloDesktop;
function deviceFeatures() {
  try { return JSON.parse(native?.deviceFeatures?.() || "{}"); } catch (_) { return {}; }
}
const samsung = !desktopClient && deviceFeatures().samsung === true;
const spen = () => samsung && deviceFeatures().spen === true;
const localDevice = () => desktopClient ? ({darwin:"Mac",win32:"PC",linux:"PC"}[window.CieloPlatform] || tr("equipo")) : samsung ? "Galaxy" : tr("móvil");
let windows = false, android = false, targetOS = "mac";
const appleTarget = () => targetOS === "mac" || targetOS === "ipad";
const titles = {mac:"Mac",win:"Windows",android:"Android",linux:"Linux",ipad:"iPad",bios:"BIOS"};
let provider = get("provider", "gl") === "jet" ? "jet" : "gl";
// "auto" is a connection preference, never an active protocol.
let mode = get("providerMode", "auto"), pickedOS = false;
if (!["gl","jet","auto"].includes(mode)) mode = "auto";
const auto = () => mode === "auto";
const jet = () => provider === "jet";
const family = () => jet() ? "JetKVM" : "GLKVM";
const profileKey = () => jet() ? "jet." + net : net;
const osName = () => targetOS === "mac" ? "macOS" : targetOS === "ipad" ? "iPadOS" : titles[targetOS];
const layoutKey = () => targetOS === "mac" ? "layout" : targetOS + "Layout";
const shortcutKey = () => targetOS === "mac" ? "shortcuts" : targetOS + "Shortcuts";
const profiles = get("profiles", {});
let net = get("network", "lan"),
  currentUser = "admin",
  busy = false,
  online = false,
  demo = false,
  full = false;
let hid,
  keys,
  call,
  toastTimer,
  modalAction,
  usbBusy = false,
  epoch = 0;
let actual = {},
  want = {},
  otg = {},
  videoError = "",
  activeView = "";
function el(tag, text, cls) {
  let e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
function btn(text, fn, cls = "", ic = "") {
  const e = el("button", null, cls);
  e.type = "button";
  if (ic) e.innerHTML = icon(ic);
  if (text) e.append(document.createTextNode(text));
  e.onclick = async () => {
    try {
      await fn(e);
    } catch (err) {
      toast(err.message);
    }
  };
  return e;
}
function p(text) {
  section.append(el("p", text));
}
function heading(text) {
  section.append(el("h3", text));
}
function row(ic, title, detail, fn, check = null) {
  const b = btn("", fn, "item", ic),
    text = el("div", title, "grow");
  if (detail) text.append(el("div", detail, "sub"));
  b.append(text);
  b.insertAdjacentHTML("beforeend", icon(check === true ? "check" : check === false ? "plus" : "chevron"));
  section.append(b);
  return b;
}
function toast(text) {
  clearTimeout(toastTimer);
  $("toast").textContent = text;
  $("toast").hidden = false;
  toastTimer = setTimeout(() => ($("toast").hidden = true), 3700);
}
function dismiss() {
  ++panelNumber;
  if (writingText && jet()) hid?.releaseAll();
  const action = modalAction;
  modalAction = null;
  activeView = "";
  releaseCalibration();
  $("shade").hidden = true;
  section.replaceChildren();
  sync();
  if (action) action(false);
}
function sheet(title, view = "dialog") {
  if (modalAction) dismiss();
  ++panelNumber;
  activeView = view;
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
function ask(title, text, ok = tr("Continuar"), code = "") {
  return new Promise((resolve) => {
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
function changeNet(n, draft = "") {
  net = n;
  save("network", n);
  const preferred = get("lastProvider." + net, get("provider", "gl")) === "jet" ? "jet" : "gl";
  provider = auto() ? preferred : mode;
  if (auto() && !profiles[profileKey()]) {
    if (profiles[net]) provider = "gl";
    else if (profiles["jet." + net]) provider = "jet";
  }
  document.querySelectorAll("[data-net]").forEach((b) => b.classList.toggle("chosen", b.dataset.net === n));
  for (const b of document.querySelectorAll("[data-provider]")) {
    b.classList.toggle("chosen", b.dataset.provider === mode);
    b.setAttribute("aria-pressed", String(b.dataset.provider === mode));
  }
  const profile = profiles[profileKey()];
  pickedOS = false;
  selectOS(get("os." + profileKey(), get("os", "mac")), false);
  $("host").value = draft || profile?.host || "";
  $("pass").value = "";
  $("pass").type = "password";
  currentUser = matchingItem($("host").value)?.user || "admin";
  $("editUser").hidden = !auto() && jet();
  homeLabels();
  updateTransport();
}
function homeLabels() {
  $("family").textContent = auto() ? tr("DETECCIÓN AUTOMÁTICA") : jet() ? tr("JETKVM   /   LOCAL") : "GLKVM   /   COMET PRO";
  q('label[for="host"]').textContent = auto() ? tr("Dirección del KVM") : jet() ? tr("Dirección del JetKVM") : tr("Dirección del Comet");
  $("host").placeholder = net === "lan" ? auto() ? tr("IP o nombre local del KVM") : jet() ? tr("jetkvm.local o http://192.168.1.21") : tr("192.168.1.20 o glkvm.local") : tr("100.x.x.x o nombre MagicDNS");
  $("showPass").setAttribute("aria-label", $("pass").type === "password" ? tr("Ver contraseña") : tr("Ocultar contraseña"));
  $("editUser").textContent = auto() && currentUser === "admin" ? tr("Usuario Comet") : currentUser;
}
document.querySelectorAll("[data-net]").forEach((b) => b.onclick = () => {
  if (!busy && !online && net !== b.dataset.net) changeNet(b.dataset.net);
});
function updateTransport(keepSelection = false) {
  const host = $("host").value.trim();
  const http = /^http:\/\//i.test(host);
  $("transport").textContent = http ? tr("HTTP sin cifrar · solo JetKVM") :
    auto() ? tr("HTTPS · Detección al conectar") : jet() ? tr("HTTPS por defecto · usa http:// si es necesario") : tr("Conexión directa por HTTPS");
  $("transport").classList.toggle("warn", http);
  if (!keepSelection) $("remember").checked = false;
  updateLibrary();
  $("connectMsg").hidden = true;
}
$("host").oninput = () => {
  $("pass").value = "";
  currentUser = matchingItem($("host").value)?.user || "admin";
  $("editUser").textContent = auto() && currentUser === "admin" ? tr("Usuario Comet") : currentUser;
  updateTransport();
};
$("compat").onclick = compatibility;
document.querySelectorAll("[data-provider]").forEach((b) => b.onclick = () => {
  if (busy || online || b.dataset.provider === mode) return;
  const host = $("host").value.trim();
  const draft = host !== profiles[profileKey()]?.host ? host : "";
  mode = b.dataset.provider;
  save("providerMode", mode);
  changeNet(net, draft);
});
$("library").onclick = () => { if (!busy && !online) showLibrary(); };
$("editUser").onclick = () => {
  if (busy) return;
  sheet(tr("Usuario del Comet"));
  p(tr("Usa el usuario local del KVM. El valor habitual es admin."));
  const box = el("div", null, "field"),
    input = el("input");
  input.value = currentUser;
  input.maxLength = 50;
  input.autocapitalize = "none";
  box.append(input);
  section.append(
    box,
    btn(
      tr("Guardar"),
      () => {
        currentUser = input.value.trim() || "admin";
        $("editUser").textContent = currentUser;
        dismiss();
      },
      "primary",
    ),
  );
};
$("showPass").onclick = () => {
  $("pass").type = $("pass").type === "text" ? "password" : "text";
  homeLabels();
};
function status(title) {
  $("join").firstElementChild.textContent = title;
}
$("connect").onsubmit = async (e) => {
  e.preventDefault();
  if (busy) return;
  const host = $("host").value.trim(),
    user = currentUser;
  if (!host) return;
  busy = true;
  $("connectMsg").hidden = true;
  for (const t of ["join", "practice", "host", "pass","remember","library"]) $(t).disabled = true;
  $("pass").type = "password";
  homeLabels();
  try {
    const allowHttp = (auto() || jet()) && /^http:\/\//i.test(host);
    if (allowHttp && !await ask(tr("JetKVM sin HTTPS"),
      tr("HTTP no cifra ni la contraseña ni los controles. Usa la dirección de Tailscale de tu JetKVM o una red local de confianza. Comprueba la dirección antes de seguir."),
      tr("Conectar por HTTP"), host)) return;
    status(auto() ? tr("Detectando KVM…") : tr("Verificando {0}…", family()));
    const params = { host, provider:mode, allowHttp };
    let check = await request("probe", params);
    const detected = auto() ? check.provider : mode;
    if (!["jet", "gl"].includes(detected) || (allowHttp && detected !== "jet"))
      throw Error(tr("No se reconoce este KVM. Comprueba la dirección o elige el modelo."));
    const model = detected === "jet" ? "JetKVM" : "Comet";
    if (check.verify) {
      const yes = await ask(
        tr("Verificar equipo"),
        tr("Comprueba esta huella SHA-256 con el certificado de {0} desde un dispositivo de confianza. Cielo bloqueará cualquier cambio.", check.host),
        tr("Confiar en {0}", model),
        check.verify.match(/.{1,4}/g).join(" "),
      );
      if (!yes) {
        post("disconnect");
        return;
      }
      check = await request("probe", { ...params, pin: check.verify });
      if (auto() && check.provider !== detected) throw Error(tr("El modelo ha cambiado. Comprueba la dirección y vuelve a conectar."));
    }
    if (!check.ok) throw Error(tr("No se pudo verificar la identidad del equipo."));
    status(tr("Conectando a {0}…", model));
    const account = detected === "gl" ? user : "";
    const biometric = canUnlock() && !allowHttp;
    const remember = biometric && $("remember").checked && !!$("pass").value;
    let unlock = false;
    if (biometric && !$("pass").value) {
      unlock = (await request("credential", {action:"status",user:account})).saved === true;
      if (unlock) status(tr("Confirma tu identidad…"));
    }
    const login = unlock ? {user:account, usePassword:true} : {user:account,pass:$("pass").value};
    if (remember) login.savePassword = true;
    let r = await request("login", login);
    $("pass").value = "";
    const deadline = Date.now() + 90000;
    while (r.pending) {
      if (Date.now() > deadline) throw Error(tr("La autorización ha caducado."));
      status(tr("Confirma en el Comet…"));
      await sleep(1750);
      r = await request("complete");
    }
    if (!r.ok) throw Error(tr("Sesión rechazada."));
    provider = detected;
    save("provider", provider);
    save("lastProvider." + net, provider);
    const key = profileKey();
    const previous = matchingItem(host);
    if (!pickedOS && previous) selectOS(previous.os, false);
    save("os." + key, targetOS);
    profiles[key] = jet() ? { host } : { host, user };
    save("profiles", profiles);
    $("remember").checked = false;
    saveItem(host,detected,user,undefined,biometric && (unlock || r.saved === true || (!remember && previous?.unlock === true)));
    start(false);
    if (remember && !r.saved) toast(tr("Sesión iniciada. La contraseña no se ha guardado."));
  } catch (err) {
    $("pass").value = "";
    $("connectMsg").textContent = err.message;
    $("connectMsg").hidden = false;
    post("disconnect");
  } finally {
    busy = false;
    status(tr("Conectar"));
    for (const t of ["join", "practice", "host", "pass","remember","library"]) $(t).disabled = false;
  }
};
$("practice").onclick = () => {
  if (!busy) start(true);
};
$("help").onclick = () => {
  sheet(auto() ? tr("Conectar al KVM") : tr("Conectar a {0}", family()));
  heading(tr("1 · Red local o Tailscale"));
  p(tr("Usa la dirección del KVM en tu red. Desde fuera, conecta Tailscale en este dispositivo y usa la IP 100.x o el nombre MagicDNS del KVM. Si usas una ruta de subred, comprueba que también llegue el vídeo WebRTC."));
  heading(tr("2 · Prepara el KVM"));
  if (auto()) p(tr("Escribe la dirección y pulsa Conectar. Cielo identifica el KVM antes de enviar la contraseña. Si no lo reconoce, elige Comet o JetKVM manualmente."));
  if (auto() || jet()) p(tr("Completa la configuración inicial en la consola local de JetKVM. Si tu firmware solo sirve HTTP, escribe http:// delante de su dirección. Evita redes públicas."));
  if (auto() || !jet()) p(tr("En Comet Pro con firmware 1.10.0 o posterior, selecciona WebRTC (FEC) en Session → Video → Transfer. Cielo utiliza ese modo para vídeo y reuniones."));
  heading(tr("3 · Acceso local"));
  p(tr("Si usas HTTPS, verifica la huella del certificado la primera vez. Mis KVM guarda tus direcciones y perfiles. Para editar el nombre o borrar el acceso, toca ••• junto al equipo.") + (canUnlock() ? tr(" En HTTPS puedes marcar Guardar contraseña y confirmar con biometría. La próxima vez deja la clave en blanco.") : tr(" Las contraseñas no se guardan.")));
  heading(tr("4 · {0} como destino", osName()));
  p(android ? AndroidTarget.help : tr("Conecta la salida HDMI del ordenador a la entrada del KVM y su puerto de control USB a un puerto de datos del ordenador. Selecciona el mismo idioma en ambos teclados."));
  if (auto() || !jet()) {
    heading(tr("Reuniones con Comet"));
    p(tr("En el equipo remoto elige UVC Camera, Comet Microphone y salida de audio HDMI. Activa los canales que necesites desde la barra de Cielo."));
  }
  row("info", tr("Compatibilidad"), tr("Funciones y accesorios por modelo"), compatibility);
  section.append(btn(tr("Entendido"), dismiss, "primary"));
};

function sky(canvas, practice = false) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  const d = Math.min(devicePixelRatio, 2.5),
    ctx = canvas.getContext("2d");
  canvas.width = w * d;
  canvas.height = h * d;
  ctx.scale(d, d);
  let seed = 712099;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const wide = innerWidth >= 780 || (innerWidth >= 600 && innerWidth / innerHeight > 1.2);
  const x = w * (wide ? 0.52 : 0.57),
    y = h * (wide ? 0.44 : 0.49),
    rad = Math.min(w * 0.73, h * 1.22);
  function glow(cx, cy, radius, color) {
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
  function arc(R, col, width) {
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
    flipX: flip.x - r.x, flipY: flip.y - r.y, flipSize: flip.width,
    show: $("shade").hidden && (demo || !!actual.video) && hid?.status() === "ready",
    x: r.x,
    y: r.y,
    w: r.width,
    h: r.height,
    width: innerWidth,
    height: innerHeight,
    vw: demo ? Math.round(r.width) : v.videoWidth,
    vh: demo ? Math.round(r.height) : v.videoHeight,
    pad: opts.pad,
    reverse: opts.reverse,
    longPen: samsung && !opts.noPenHold,
  });
}
new ResizeObserver(() => {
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
  if (busy || usbBusy || writingText || changingEDID || modalAction) return -1;
  stopExtras();
  if (!online) return 0;
  const state = (demo ? 2 : 1) | (full ? 4 : 0) | (want.speaker && !demo ? 8 : 0)
    | (want.camera || want.mic ? 16 : 0);
  ++epoch;
  keys?.releaseAll();
  hid?.stop();
  if (call !== hid) call?.stop();
  clearTest();
  senseCamera(false);
  online = false;
  return state;
};
function resumeDisplay(flags) {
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
  const extraProfiles = {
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
let actions, favorites;
function platformPicker(container) {
  const common = ["mac","win","android"];
  const extended = container !== $("platform");
  const options = extended ? Object.keys(titles) : [...common,"more"];
  container.replaceChildren(...options.map(os => {
    const chosen = os === targetOS || (os === "more" && !common.includes(targetOS));
    const b = btn(os === "more" ? (chosen ? titles[targetOS]+" ▾" : "•••") : titles[os], () => {
      if (busy) return;
      if (os === "more") return chooseTarget();
      if (!chosen) selectOS(os, true);
      if (activeView === "settings") settings();
      else if (activeView === "targets") dismiss();
    }, chosen ? "chosen" : "");
    b.dataset.os = os;
    b.setAttribute("aria-pressed", String(chosen));
    if (os === "more") b.setAttribute("aria-label",tr("Más sistemas de destino"));
    return b;
  }));
}
function chooseTarget() {
  sheet(tr("Equipo que controlas"),"targets");
  const picker = el("div",null,"switch os targets");
  platformPicker(picker);
  section.append(picker);
  p(tr("Cada perfil guarda el idioma del teclado, los favoritos y las combinaciones que crees. Los atajos dependen del sistema remoto, del escritorio Linux o del fabricante de la placa."));
  row("monitor", tr("Cómo conectar un Android"), tr("HDMI y datos USB"), androidHelp);
}
function selectOS(value, persist, silent = false) {
  keys?.releaseAll();
  targetOS = Object.hasOwn(titles,value) ? value : "mac";
  windows = value === "win";
  android = value === "android";
  if (persist) {
    pickedOS = true;
    if (online || !auto() || profiles[profileKey()]?.host === $("host").value.trim())
      save("os." + profileKey(), value);
    save("os", value);
    if (online && !demo) saveItem(profiles[profileKey()].host,provider,currentUser);
  }
  actions = [...systemShortcuts(), ...displayPersonalActions()];
  favorites = loadFavorites();
  $("device").textContent = windows ? "PC" : titles[targetOS];
  $("device").parentElement.classList.toggle("longTitle", ["android","linux"].includes(targetOS));
  $("keyOS").textContent = osName() + " ⇄";
  $("quickLaunch").setAttribute("aria-label", tr("Atajos de {0}", osName()));
  $("quickLaunch").title = $("quickLaunch").getAttribute("aria-label");
  platformPicker($("platform"));
  if (online) {
    shortcuts();
    drawKeys();
    update();
    sync();
    if (!silent) toast(tr("Teclado y atajos de {0}", osName()));
  }
}
$("keyOS").onclick = () => windows ? selectOS("mac", true) : chooseTarget();
// Capture only initial markup, before connection data or user-created names exist.
const staticLabels = Array.from(document.querySelectorAll("[data-translate]"), node =>
  [node, node.textContent]);
const staticAttributes = ["aria-label", "title"].flatMap(attr =>
  Array.from(document.querySelectorAll("[" + attr + "]"), node =>
    [node, attr, node.getAttribute(attr)]));
function translateMarkup() {
  document.documentElement.lang = CieloI18n.language;
  for (const [node, source] of staticLabels) node.textContent = tr(source);
  for (const [node, attr, source] of staticAttributes) node.setAttribute(attr, tr(source));
  for (const id of ["language","help","fit","expand","exit"])
    $(id).title = $(id).getAttribute("aria-label");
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
      $("target").textContent = tr("Prueba · ") + family();
      practiceLabels();
    }
  }
}
function languagePicker() {
  if (busy) return;
  sheet(tr("Idioma de la interfaz"), "languages");
  const {names, systemLanguage, preference} = CieloI18n;
  const choose = (code) => {
    if (!CieloI18n.choose(code)) return toast(tr("No se pudo guardar el idioma en este dispositivo."));
    applyLanguage();
    if (online) settings();
    else {
      dismiss();
      $("language").focus({preventScroll:true});
    }
  };
  const item = (code, label, detail) => {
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
  p(tr("La distribución del teclado remoto se ajusta por separado."));
  section.querySelector("[aria-pressed=true]").focus({preventScroll:true});
}
$("language").onclick = languagePicker;
translateMarkup();
changeNet(net);
function shortcuts() {
  $("quick").replaceChildren(
    ...favorites.map((i) => {
      const [name, hint, codes] = actions[i];
      const b = btn(name, () => sendShortcut(codes));
      b.append(el("span", hint));
      return b;
    }),
    btn("", editShortcuts, "", "edit"),
  );
  $("quick").lastElementChild.setAttribute("aria-label", tr("Editar atajos"));
  $("quick").lastElementChild.title = tr("Editar atajos");
}
$("quickLaunch").onclick = () => {
  sheet(tr("Atajos de {0}", osName()));
  const list = el("div", null, "wrap");
  section.append(list);
  for (const index of favorites) {
    const [name, hint, codes] = actions[index];
    list.append(
      btn(
        name + " " + hint,
        () => {
          dismiss();
          sendShortcut(codes);
        },
        "chip",
      ),
    );
  }
  row("edit", tr("Editar atajos"), "", editShortcuts);
};
function sendShortcut(codes) {
  if (!demo && (!actual.video || hid.status() !== "ready")) {
    toast(tr("Espera a que haya imagen y control."));
    return;
  }
  post("vibrate");
  if (!keys.combo(codes.split(" "))) toast(tr("No se ha podido enviar el atajo."));
}
function drawKeys() {
  if (!keys || $("keys").hidden) return;
  $("layouts").replaceChildren(
    ...["ES", "CH", "US"].map((lang) =>
      btn(
        lang,
        () => {
          keys.releaseAll();
          opts[layoutKey()] = lang;
          save("opts", opts);
          actions = [...systemShortcuts(), ...displayPersonalActions()];
          shortcuts();
          drawKeys();
          toast(
            { ES: tr("Español ISO"), CH: tr("Suizo alemán"), US: tr("Inglés de EE. UU.") }[lang] +
              tr(" · usa la misma distribución en el ordenador"),
          );
        },
        (opts[layoutKey()] || "ES") === lang ? "chosen" : "",
      ),
    ),
  );
  $("rows").replaceChildren(
    ...(android ? AndroidTarget.layout(keys, opts[layoutKey()] || "ES") : keys.layout(opts[layoutKey()] || "ES", !appleTarget()).map(row => row.map(([key,label,width]) => [key, key === "MetaLeft" && targetOS === "linux" ? "Super" : label,width]))).map((row) => {
      const r = el("div", null, "keyRow");
      for (const [code, label, size] of row) {
        const b = btn(
          label,
          () => {
            if (!demo && (!actual.video || hid.status() !== "ready")) {
              toast(tr("Espera a que haya imagen y control."));
              return;
            }
            post("vibrate");
            if (!keys.tap(code)) toast(tr("Sin conexión de teclado."));
          },
          "key" + (keys.active(code) ? " on" : ""),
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
  if (show) closeTrack();
  if (!show) keys?.releaseAll();
  $("keys").hidden = !show;
  $("session").classList.toggle("typing", show);
  drawKeys();
  renderTools();
  sync();
}
$("dismissKeys").onclick = () => keyboard(false);
function physical(e, down) {
  if (activeView && captureShortcutKey(e, down)) return;
  if (!online || activeView || !e.code) return;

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
  if (e.repeat) return;
  const code = targetOS === "mac" && opts.ctrl ? e.code.replace(/^Control/, "Meta") : e.code;
  keys.physical(code, down);
}
addEventListener("keydown", (e) => physical(e, true), true);
addEventListener("keyup", (e) => physical(e, false), true);
addEventListener("blur", () => keys?.releaseAll());
function focusMode(value) {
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
function testHID() {
  const pressed = new Set();
  practiceLabels();
  const label = (text) => {
    $("lastKey").textContent = text;
    $("testHint").textContent = tr("Prueba local · no se envía al ordenador");
  };
  return {
    status: () => "ready",
    stop() {},
    releaseAll() {
      pressed.clear();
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
      $("cursor").style.left = (x + 32768) / 655.35 + "%";
      $("cursor").style.top = (y + 32768) / 655.35 + "%";
    },
    button(b, d) {
      if (d) label({ left: tr("Clic izquierdo"), right: tr("Clic derecho"), middle: tr("Clic central") }[b]);
      $("cursor").style.background = d ? "#5887ff" : "var(--mint)";
    },
    wheel(x, y) {
      label(tr("Scroll ") + (y > 0 ? "↑" : y < 0 ? "↓" : x > 0 ? "→" : "←"));
    },
  };
}
function appEvent(type, ...args) {
  const [a, b, c] = args;
  if (type === "refit") return refitDisplay();
  if (type === "resumeDisplay") return resumeDisplay(a);
  if (type === "orientation") {
    cameraAngle(a, b);
  } else if (type === "back") {
    if (activeView) dismiss();
    else if (!online) post("quit");
    else if (full) focusMode(false);
    else if (!$("track").hidden) closeTrack();
    else if (!$("keys").hidden) keyboard(false);
    else exit();
  } else if (type === "physical") physical({ code: a, preventDefault() {} }, b);
  else if (type === "release") keys?.releaseAll();
  else if (type === "background" && online) {
    stopExtras();
    keys?.releaseAll();
    if (want.mic || want.camera) {
      want.camera = want.mic = false;
      applyMedia();
      toast(tr("Cámara y micro apagados al salir."));
    }
  } else if (type === "input" && online && hid && !activeView && ["move", "button", "wheel"].includes(a))
    a === "move" ? movePointer(b, c) : hid[a](b, c);
  else if (type === "zoom")
    $("plane").style.transform = "translate(" + b + "px," + c + "px) scale(" + a + ")";
  else if (type === "progress" && $("transfer"))
    $("transfer").textContent =
      b > 0 ? tr("Transfiriendo · ") + Math.round((100 * a) / b) + " %" : tr("Transfiriendo…");
}

let testFeed, sensing = false;
function senseCamera(value) {
  if (value === sensing) return;
  sensing = value;
  if (!value) cameraAngle(0,0);
  post("cameraSensor", {value});
}
let testStreams = {},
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
  for (const k of ["camera", "mic"]) {
    if (testStreams[k] && (!want[k] || (k === "camera" && testStreams[k].side !== cameraChoice()))) {
      if (k === "camera") { testFeed?.close(); testFeed = null; }
      testStreams[k].getTracks().forEach((t) => t.stop());
      delete testStreams[k];
    }
    if (!want[k] || testStreams[k]) continue;
    try {
      const s = await navigator.mediaDevices.getUserMedia(
        k === "camera" ? { video: cameraConstraints(want) } : { audio: true },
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
      s.side = cameraChoice();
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
      const ctx = new AudioContext(),
        o = ctx.createOscillator(),
        g = ctx.createGain();
      o.connect(g);
      g.connect(ctx.destination);
      g.gain.value = 0.07;
      o.frequency.value = 580;
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.33);
      o.start();
      o.stop(ctx.currentTime + 0.34);
      o.onended = () => ctx.close();
    } catch (e) {
      toast(tr("No se pudo reproducir el tono."));
    }
    want.speaker = false;
  }
  actual = { ...want, video: true };
  testMeter(testStreams.mic);
  renderTools();
}
function renderTools() {
  if (!online) return;
  senseCamera(!!want.camera);
  $("cameraTile").hidden = !!opts.noPreview || !want.camera;
  $("flipLens").setAttribute("aria-label", desktopClient ? tr("Elegir cámara") : want.facing === "user" ? tr("Usar cámara trasera") : tr("Usar cámara frontal"));
  sync();
  $("handle").classList.toggle("capture", !!(actual.mic || actual.camera || want.mic || want.camera));
  const lens = activeLens()?.getSettings().facingMode || want.facing;
  $("self").style.transform = lens === "user" ? "scaleX(-1)" : "";
  $("live").innerHTML = ["mic", "camera"]
    .filter((k) => actual[k])
    .map((k) => icon(k))
    .join("");
  const defs = [
    ["keyboard", tr("Teclado"), () => keyboard()],
    ["speaker", tr("Audio"), () => toggleMedia("speaker")],
    ["mic", tr("Micro"), () => toggleMedia("mic")],
    ["camera", tr("Cámara"), () => toggleMedia("camera")],
    ["usb", "USB", jet() ? jetStorage : drive],
    ["extra", tr("Más"), toolbox],
    ["sliders", tr("Ajustes"), settings],
  ];
  $("tools").replaceChildren(
    ...defs.filter(([k]) => !jet() || demo || !jetPort[k] || typeof jetUSB?.[jetPort[k]] === "boolean").map(([k, text, fn]) => {
      const on = k === "keyboard" ? !$("keys").hidden : !!actual[k];
      const b = btn("", fn, on ? "on" : want[k] ? "pending" : "");
      b.id = "t-" + k;
      b.innerHTML = icon(k, !on && ["mic", "camera", "speaker"].includes(k));
      b.append(el("span", text));
      b.setAttribute("aria-pressed", String(on));
      return b;
    }),
  );
}
function update() {
  if (!online) return;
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
  call = new Conference({
    video: $("remote"),
    audio: $("sound"),
    preview: $("self"),
    onState: (s) => {
      if (id !== epoch) return;
      actual = s;
      if (s.video) videoError = "";
      update();
      renderTools();
      sync();
    },
    onError: (err) => {
      if (id !== epoch) return;
      if (!actual.video) videoError = err;
      want.mic = call.settings.mic;
      want.camera = call.settings.camera;
      renderTools();
      toast(err);
    },
  });
  applyMedia();
}
function applyMedia() {
  renderTools();
  if (demo) return testMedia();
  return call.configure({ ...want }).catch((e) => toast(tr("No se pudo iniciar el canal multimedia.")));
}
async function enableDevice(k) {
  if (otg[k] !== false) return true;
  const name = {
    enable_camera: tr("la webcam"),
    enable_mic: tr("el micrófono"),
    start_flash: tr("el USB virtual"),
    start_cdrom: tr("el lector ISO"),
  }[k];
  if (
    !(await ask(
      tr("Activar {0}", name),
      tr("El Comet tendrá que reconectar sus dispositivos USB. El ratón y el teclado pueden dejar de responder unos segundos. Expulsa antes las unidades en uso."),
      tr("Activar"),
    ))
  )
    return false;
  toast(tr("Actualizando los dispositivos USB…"));
  await request("enable", { key: k });
  otg = await request("otg");
  if (!otg[k]) throw Error(tr("Revisa los recursos USB disponibles en el Comet."));
  return true;
}
async function toggleMedia(k) {
  const id = epoch;
  if (jet() && !demo && !want[k] && jetUSB?.[jetPort[k]] !== true) {
    if (!await changeJetUSB(jetPort[k],true)) return;
  }
  if (!jet() && !want[k] && !demo && k !== "speaker" && !(await enableDevice("enable_" + k))) return;
  if (id !== epoch || !online) return;
  want[k] = !want[k];
  await applyMedia();
}
function start(test, listen = false) {
  epoch++;
  online = true;
  demo = test;
  actual = { video: demo };
  want = { camera: false, mic: false, speaker: listen,
    facing: opts.facing || "user", device: opts.device || "", quality: opts.quality || "auto" };
  cameraTrim(opts.trim || 0);
  otg = {};
  videoError = "";
  $("host").blur();
  $("pass").blur();
  $("pass").value = "";
  $("home").hidden = true;
  $("session").hidden = false;
  $("pad").hidden = !test;
  $("remote").hidden = test;
  $("target").textContent = test ? tr("Prueba · ") + family() : jet() ? "JetKVM" : "Comet Pro";
  $("state").textContent = "";
  $("plane").style.transform = "";
  post("active");
  call = null;
  hid = test ? testHID() : jet() ? (call = makeJetSession(epoch)) : startHID(true);
  keys = new Keys(hid);
  keys.onChange = drawKeys;
  shortcuts();
  keyboard(false);
  update();
  sync();
  if (!test && jet()) {
    const session = call;
    Promise.resolve(session.configure({...want})).catch(e => {
      if (call === session) { videoError = e.message; update(); toast(e.message); }
    });
  } else if (!test) {
    const id = epoch;
    request("otg")
      .then((data) => {
        if (id === epoch) otg = data;
      })
      .catch(() => {});
    startConference();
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
  stopExtras();
  epoch++;
  keys?.releaseAll();
  senseCamera(false);
  hid?.stop();
  if (call !== hid) call?.stop();
  clearTest();
  hid = keys = call = null;
  online = false;
  demo = false;
  focusMode(false);
  post("disconnect");
  closeTrack();
  $("session").hidden = true;
  $("home").hidden = false;
  $("toast").hidden = true;
  paint();
}
$("exit").onclick = exit;

function activeLens() {
  return demo ? testStreams.camera?.getVideoTracks()[0] : call?.peers.video?.track;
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
function rememberLens(options) {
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
  opts.lenses[want.facing] = {device:want.device || "", lensName:opts.lensName || ""};
  rememberLens({facing, device:"", lensName:"", ...opts.lenses?.[facing]});
  try {
    await applyMedia();
    if (online && epoch === id && want.camera) {
      renderTools();
      toast(cameraLabel());
    }
  } finally { button.disabled = false; }
};
const qualityNames = { get eco() { return tr("Ahorro"); }, auto: "Auto", hd: "Full HD" };
function cameraChoice() {
  return [want.facing, want.device, want.quality].join("/");
}
function cameraLabel() {
  return want.device ? (opts.lensName || tr("Cámara elegida")) : desktopClient ? tr("Automática") : want.facing === "user" ? tr("Frontal") : tr("Trasera");
}
let cameraView = 0, sample;
async function cameraSettings() {
  sheet(tr("Cámara y calidad"), "camera");
  const generation = ++cameraView;
  const visible = () => activeView === "camera" && generation === cameraView && online;
  const select = async (options) => {
    if (!visible()) return;
    rememberLens(options);
    if (want.camera) await applyMedia();
    if (visible()) cameraSettings();
  };
  const quality = el("div", null, "switch os");
  for (const [id, name] of Object.entries(qualityNames)) {
    const b = btn(name, () => select({ quality:id }), want.quality === id ? "chosen" : "");
    b.dataset.quality = id;
    quality.append(b);
  }
  section.append(quality);
  p(jet() ? tr("La cámara usa MJPEG. La calidad seleccionada adapta la compresión. El equipo remoto negocia la resolución de la webcam USB.") : {
    eco: tr("640 × 480 a 24 fps. WebRTC intenta limitar la cámara a 850 kb/s."),
    auto: tr("960 × 720 a 30 fps. Formato 4∶3 para el Comet. WebRTC adapta el envío a la red."),
    hd: tr("1920 × 1080 a 30 fps. Mayor consumo de datos. El Comet puede recortar o reducir la imagen."),
  }[want.quality]);
  const metrics = el("div", null, "cameraStats");
  metrics.id = "cameraStats";
  section.append(metrics);
  reportCamera();
  row("switch", tr("Girar imagen 90°"), opts.trim ? tr("Corrección · ") + opts.trim*90 + "°" : tr("Giro automático"), () => {
    opts.trim = ((opts.trim || 0) + 1) % 4;
    cameraTrim(opts.trim);
    save("opts", opts);
    cameraSettings();
  });
  heading(tr("Cámara del {0}", localDevice()));
  const choose = (facing, device = "", lensName = "") => select({facing, device, lensName});
  for (const [side, name] of desktopClient ? [["user",tr("Predeterminada")]] : [["user", tr("Frontal")], ["environment", tr("Trasera")]]) {
    row("camera", name, tr("Automática"), () => choose(side), !want.device && want.facing === side).dataset.side = side;
  }
  if (want.camera && !desktopClient) p(tr("Usa las flechas de la vista previa para cambiar de cámara. Cambiar la calidad puede interrumpir el vídeo unos segundos."));
  const list = el("div");
  section.append(list);
  async function detect(ask) {
    let devices = [];
    let temporary;
    try {
      if (ask && !want.camera) {
        temporary = await navigator.mediaDevices.getUserMedia({video:true, audio:false});
      }
      if (!visible()) return;
      devices = (await navigator.mediaDevices.enumerateDevices())
        .filter(d => d.kind === "videoinput" && d.deviceId && d.label);
    } catch (_) {
      if (visible()) toast(tr("No se han podido consultar las cámaras. Comprueba el permiso."));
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
        el("p",tr("Abre la cámara brevemente para leer los nombres. El vídeo de detección se queda en el {0}.", localDevice())));
    } else {
      list.append(el("p", desktopClient ? tr("Aparecen las cámaras que comparte el sistema.") : tr("Solo aparecen los objetivos que Android comparte con WebView. Algunos se agrupan en una cámara.")));
    }
    if (want.device && !devices.some(d => d.deviceId === want.device))
      list.append(el("p",tr("No se encuentra la cámara guardada. Elige otra cámara.")));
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
    const stats = call?.cameraStats;
    summary.push(stats ? "JetKVM · MJPEG · " + stats.width+" × "+stats.height+" · "+Math.round(stats.fps || 0)+" fps" : tr("Esperando que el equipo abra la cámara"));
  } else {
    const pc = call?.peers.video?.pc;
    let output = tr("Esperando datos de envío…");
    try {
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

function settings() {
  sheet(tr("Ajustes"), "settings");
  row("fit", tr("Reajustar pantalla"), samsung ? tr("Reajustar al pasar de DeX al móvil o al monitor") : tr("Volver a encajar el vídeo en la ventana"), () => {
    dismiss();
    post("refreshDisplay");
  }).id = "refreshDisplay";
  if (!demo) row("mouse",tr("Alinear el ratón"),tr("Corregir desfase de posición y escala"),pointerPanel).id="alignPointer";
  row("extra", tr("Herramientas de {0}", family()), tr("Vídeo, encendido, texto y consola"), toolbox);
  const item = !demo && matchingItem(profiles[profileKey()]?.host);
  if (item?.unlock && !desktopClient) row("lock",tr("Borrar contraseña guardada"),tr("Conservar este KVM en la lista"),async ()=>{
    const id=epoch;
    if (!await ask(tr("Borrar contraseña"),tr("Se pedirá de nuevo al conectar. Se conservan el equipo y sus perfiles."),tr("Borrar")) || id!==epoch) return;
    await request("credential",{action:"clear",user:jet() ? "" : currentUser});
    if (id!==epoch) return;
    saveItem(item.host,provider,currentUser,item.name,false);
    toast(tr("Contraseña eliminada."));
  });
  row("globe", tr("Idioma de la interfaz"), CieloI18n.names[CieloI18n.language], languagePicker).id = "languageSettings";
  heading(tr("Equipo que controlas"));
  const picker = el("div", null, "switch os targets");
  platformPicker(picker);
  section.append(picker);
  row("edit", tr("Atajos de {0}", osName()), favorites.length === 1 ? tr("1 acción rápida") : tr("{0} acciones rápidas", favorites.length), editShortcuts);
  if (android) row("info", tr("Conectar un Android"), tr("HDMI y control por USB"), androidHelp);
  if (spen()) row("mouse", tr("Clic derecho con el S Pen"), tr("Mantén la punta quieta sobre la pantalla"), () => toggle("noPenHold"), !opts.noPenHold);
  if (!desktopClient) row(
    "mouse",
    opts.pad ? tr("Dedo como trackpad") : tr("Toque directo"),
    opts.pad ? tr("Desliza para mover. Toca para hacer clic.") : tr("El cursor va al punto que tocas."),
    () => toggle("pad"),
  );
  row("sliders", tr("Invertir la rueda"), tr("Solo para el ratón físico"), () => toggle("reverse"), opts.reverse);
  if (targetOS === "mac") row("keyboard", tr("Usar Ctrl como ⌘"), tr("En el teclado físico"), () => toggle("ctrl"), opts.ctrl);

  if (jet()) {
    if (!demo) row("activity", tr("Diagnóstico"), tr("Vídeo, WebRTC y USB"), jetDiagnostics);
  }
  if (!jet() || demo || typeof jetUSB?.camera === "boolean") {
  heading(tr("Videoconferencia"));
  row("camera", tr("Cámara y calidad"), cameraLabel() + " · " + qualityNames[want.quality], cameraSettings).id = "cameraSettings";
  row(
    "eye",
    tr("Vista previa de tu cámara"),
    tr("Local, en la esquina inferior derecha"),
    () => {
      opts.noPreview = !opts.noPreview;
      save("opts", opts);
      renderTools();
      settings();
    },
    !opts.noPreview,
  );
  }
  if (!desktopClient) row("help", spen() ? tr("Gestos y S Pen") : tr("Gestos y ratón"), tr("Zoom, arrastre y clic derecho"), gestures);
  if (!demo && !jet()) {
    row("activity", tr("Diagnóstico"), tr("Vídeo, sonido y USB"), diagnostics);
    row("reload", tr("Reiniciar vídeo y audio"), tr("Apaga la cámara y el micrófono"), () => {
      dismiss();
      call.stop();
      want.mic = want.camera = false;
      startConference();
    });
  }
  function toggle(k) {
    opts[k] = !opts[k];
    save("opts", opts);
    settings();
  }
}
function gestures() {
  sheet(tr("Control remoto"));
  heading(tr("Dedo"));
  p(
    tr("Toca para hacer clic. Mantén pulsado para el menú contextual. Para arrastrar, toca dos veces y desliza sin levantar el dedo tras el segundo toque."),
  );
  heading(tr("Dos o tres dedos"));
  p(
    tr("Desplaza con dos dedos o pellizca para ampliar. Con tres, mueve la imagen ampliada. El botón de encuadre restablece el zoom."),
  );
  if (spen()) {
  heading("S Pen");
  p(
    tr("Acerca la punta y pulsa y suelta el botón lateral, o mantén el botón al tocar. Si Samsung abre Air Command, mantén la punta quieta sobre la pantalla sin pulsar el botón. Puedes desactivar la pulsación larga en Ajustes."),
  );
  }
  heading(samsung ? "DeX" : tr("Ratón"));
  p(
    tr("Usa el ratón directamente. La rueda y los botones se envían al ordenador. En pantalla completa, acerca el cursor al borde superior para volver a la barra."),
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
  const yn = (v) => (v === true ? tr("Activo") : v === false ? tr("Inactivo") : tr("Sin datos"));
  heading(tr("Conexión"));
  p(
    (net === "lan" ? tr("Red local") : "Tailscale") +
      " · " +
      profiles[profileKey()].host +
      " · " +
      (hid.status() === "ready" ? tr("Controles conectados") : tr("Sin controles")),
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
            tr("Se desactivará WebRTC (Native) en el Comet y se reiniciará la transmisión. Otras sesiones pueden interrumpirse."),
            tr("Continuar"),
          )
        ) {
          await request("fec");
          call.stop();
          want.mic = want.camera = false;
          startConference();
        }
      },
      "secondary",
    ),
  );
}
const size = (n) =>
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
      tr("Al conectarte, aquí podrás subir archivos al Comet y montar su almacenamiento como una unidad USB en el ordenador. También podrás montar imágenes ISO."),
    );
    heading(tr("Para recuperar archivos"));
    p(
      tr("Copia los archivos a la unidad desde el ordenador, expúlsala en el ordenador y desconéctala desde Cielo. Después podrás guardarlos en el {0}.", localDevice()),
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
      p(e.message);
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
      tr("Expulsa la unidad en el ordenador antes de desconectarla. Las transferencias se reanudan al desmontarla."),
    );
    section.append(
      btn(
        tr("Ya la he expulsado · Desconectar"),
        () => changeDrive(mounted ? "eject" : "ejectDisc"),
        "primary",
      ),
    );
  } else {
    if (otg.start_flash === false)
      row("usb", tr("Activar disco USB"), tr("Permite compartir archivos con el ordenador"), async () => {
        if (await enableDevice("start_flash")) drive();
      });
    const store = state.storage,
      files = Object.entries(store?.images || {});
    if (!state.online || !store) {
      p(tr("Almacenamiento no disponible. Revisa los dispositivos USB en Ajustes."));
      return;
    }
    const free = store.parts?.[""]?.free ?? store.free;
    p((files.length === 1 ? tr("1 archivo") : tr("{0} archivos", files.length)) + (free != null ? " · " + tr("{0} libres", size(free)) : ""));
    if (otg.start_flash !== false)
      section.append(btn(tr("Montar USB en el ordenador"), () => changeDrive("mount"), "primary", "usb"));
    section.append(btn(tr("Subir desde el {0}", localDevice()), () => changeDrive("upload"), "secondary", "upload"));
    row("download", tr("Imagen desde URL"), tr("Descargar en el Comet"), remoteMedia);
    if (files.length) heading(tr("Archivos del Comet"));
    for (const [name, file] of files) {
      row(
        "download",
        name,
        file.complete === false ? tr("Incompleto") : size(file.size) + " · " + tr("Guardar en {0}", desktopClient ? localDevice() : "Android"),
        () => changeDrive("download", { name }),
      ).disabled = file.complete === false;
      if (/\.iso$/i.test(name) && file.complete !== false)
        row("usb", tr("Montar como CD/DVD"), tr("Solo lectura"), async () => {
          if (await enableDevice("start_cdrom")) changeDrive("disc", { name });
        });
      if (/\.(img|raw|iso)$/i.test(name) && file.complete !== false)
        row("usb", tr("Montar como disco USB"), tr("Imagen de disco · Solo lectura"), async () => {
          if (await enableDevice("start_cdrom")) changeDrive("disc", { name, disk: true });
        });
      row("usb", tr("Eliminar del Comet"), name, async () => {
        if (await confirmed(tr("Eliminar archivo"), tr("Se borrará {0} del almacenamiento del Comet de forma permanente.", name),
            () => request("remove", {name}), tr("Eliminar"))) await drive();
      });
    }
  }
  row("reload", tr("Actualizar"), "", drive);
}
async function changeDrive(op, args = {}) {
  if (usbBusy) return;
  const id = epoch;
  if (
    op === "mount" &&
    !(await ask(
      tr("Compartir unidad"),
      tr("Todos los archivos de esta unidad estarán disponibles para lectura y escritura en el ordenador remoto."),
      tr("Montar USB"),
    ))
  )
    return;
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
    toast(e.message);
  } finally {
    usbBusy = false;
    if (id === epoch && activeView === "transfer") drive();
  }
}

let levelContext, levelStream;
function testMeter(stream) {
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
    const stats = await call.peers.video.pc.getStats();
    let fps, latency, loss;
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
