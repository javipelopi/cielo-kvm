"use strict";
// UI helpers keep provider requests separate. An async read cannot repaint a newer panel.
type PersonalAction = [name: string, hint: string, codes: string];
type Choice = readonly [label: string, value: string | number];
type JetUsbPorts = Record<string, boolean>;
interface WakeDevice {
  macAddress?: string;
  mac?: string;
  name?: string;
  broadcastIP?: string;
}
interface AtxState {power?: boolean; enabled?: boolean; leds?: {power?: boolean}}
interface CometStream {
  params: {desired_fps: number; h264_bitrate: number};
  limits?: Partial<Record<"desired_fps" | "h264_bitrate", {min?: number; max?: number}>>;
}
interface CometResponses {
  identity: {model?: string; version?: string; revision?: string};
  keymaps: {keymaps?: {available?: string[]; default?: string}};
  info: {system?: {kvmd?: {version?: string}}};
  capability: {capability?: {cpu_model?: string}};
  stream: CometStream;
  params: {privacy_enable?: boolean};
  ocr: {text?: string};
  wol: {devices?: WakeDevice[]};
  atx: AtxState;
  finger: {exist?: boolean};
  edid: {edid: string};
  edidList: {entries: unknown};
  setEdid: unknown;
  resetUSB: unknown;
  resetHid: unknown;
  resetVideo: unknown;
  print: unknown;
  wake: unknown;
  power: unknown;
  fingerClick: unknown;
  privacy: unknown;
  video: unknown;
}
interface JetResponses {
  getUsbDevices: JetUsbPorts;
  checkUsbDevices: {fits: boolean; fixes?: Array<Array<{device: string; enabled: boolean}>>};
  setUsbDevices: unknown;
  getUsbEmulationState: boolean;
  setUsbEmulationState: unknown;
  getLocalVersion: {appVersion?: string; systemVersion?: string; model?: string; revision?: string};
  getVideoState: {width?: number; height?: number; fps?: number; error?: string};
  getActiveExtension: string;
  getUSBState: string;
  getWakeOnLanDevices: WakeDevice[];
  sendWOLMagicPacket: unknown;
  wakeHost: unknown;
  getATXState: AtxState;
  setATXPowerAction: unknown;
  getDCPowerState: {isOn: boolean; voltage?: number; power?: number};
  setDCPowerState: unknown;
  getEDID: string;
  setEDID: unknown;
  getEDIDPresets: unknown;
  getStreamQualityFactor: number;
  getDisplayRotation: {rotation: string};
  getBacklightSettings: {max_brightness: number};
  getHostDisplayIdleMode: {enabled: boolean};
  getVideoSleepMode: {supported: boolean; duration: number};
  getSupportedVideoCodecs: string[];
  getVideoCodecPreference: string;
  setStreamQualityFactor: unknown;
  setDisplayRotation: unknown;
  setBacklightSettings: unknown;
  setHostDisplayIdleMode: unknown;
  setVideoSleepMode: unknown;
  setVideoCodecPreference: unknown;
}
let panelNumber = 0, jetUSB: JetUsbPorts | null = null, jetEvents: Record<string, unknown> = {}, writingText = false;
function currentPanel() {
  const number = panelNumber, generation = epoch;
  return () => online && generation === epoch && number === panelNumber && !!activeView;
}
function gl<K extends keyof CometResponses>(action: K, params: Record<string, unknown> = {}): Promise<CometResponses[K]> {
  if (!online || demo || jet()) return Promise.reject(Error(tr("Conéctate primero a un GLKVM.")));
  if (!DeviceSupport.glAllowed(action)) return Promise.reject(Error(tr("Función no disponible")));
  return request("gl", { ...params, action });
}
function rpc<K extends keyof JetResponses>(method: K, params: Record<string, unknown> = {}): Promise<JetResponses[K]> {
  if (!online || demo || !jet() || !isJetCall(call)) return Promise.reject(Error(tr("Conéctate primero a un JetKVM.")));
  if (!DeviceSupport.jetAllowed(method,params)) return Promise.reject(Error(tr("Función no disponible")));
  return call.rpc(method, params);
}
const optional = <T>(promise: Promise<T>): Promise<T | undefined> => promise.catch((): undefined => undefined);
function note(title: string, body: string) {
  const box = el("div", null, "featureNote");
  box.append(el("b", title), el("p", body));
  section.append(box);
}
function exclusive(title: string, device: Provider, hint: string) {
  const line = el("div", null, "featureTitle"), info = btn("", () => {
    details.hidden = !details.hidden;
    info.setAttribute("aria-expanded", String(!details.hidden));
  }, "info plain", "info");
  const label = device === "gl" ? "GLKVM" : "JetKVM";
  info.append(document.createTextNode(label));
  info.title = hint;
  info.setAttribute("aria-label", tr("Solo {0} · {1}", label, title));
  info.setAttribute("aria-expanded", "false");
  const details = el("p", hint, "callout");
  details.hidden = true;
  line.append(el("h3", title), info);
  section.append(line, details);
}
function compatibility() {
  sheet(tr("Compatibilidad"), "compat");
  if (online && !demo) return capabilityPanel();
  p(tr("En modo Auto, Cielo busca el KVM en la dirección que indiques. Si no lo reconoce, elige el modelo. El perfil del equipo remoto determina qué teclas y atajos puedes enviar."));
  note(tr("GLKVM y JetKVM"), tr("Con ambos puedes ver vídeo en directo, usar el ratón y el teclado, enviar atajos, montar imágenes USB desde un archivo o una URL, personalizar el EDID y usar Wake-on-LAN. El sonido, el micrófono y la cámara dependen del firmware y de los dispositivos USB disponibles. Para controlar la alimentación por ATX necesitas el accesorio correspondiente."));
  exclusive("Comet Pro", "gl", tr("Cielo usa WebRTC (FEC) y la API local del Comet. Las funciones pueden variar según el modelo."));
  p(tr("Según el modelo, puedes compartir archivos con un disco virtual, montar imágenes ISO, leer texto de la pantalla, ocultar la imagen en el monitor local y pulsar el botón de encendido con Fingerbot."));
  exclusive("JetKVM", "jet", tr("Cielo está pensado para el JetKVM original con la versión 0.5.12. El JetKVM Mini usa otro firmware."));
  p(tr("Puedes montar imágenes de disco y de CD, incluso desde una URL, usar la extensión de alimentación DC y ajustar la pantalla del KVM. Los controles de audio y vídeo aparecen cuando el KVM indica que admite esos canales."));
  capabilityPanel();
  heading(tr("Configuración avanzada"));
  p(tr("Más → Consola local abre la interfaz del fabricante en el navegador. Allí puedes gestionar red, firmware, seguridad, terminal y otros ajustes disponibles en tu equipo."));
  row("monitor", tr("Controlar un Android"), tr("Salida HDMI y datos USB"), androidHelp);
  if (online) row("extra", tr("Herramientas de {0}", family()), "", toolbox);
}
function androidHelp() {
  sheet(tr("Android como destino"));
  p(AndroidTarget.help);
  p(tr("Si el adaptador necesita alimentación, conéctalo a la corriente. Android reconoce el ratón y el teclado como dispositivos USB. La cámara y el micrófono solo funcionan si la app del equipo remoto los admite."));
  p(tr("Elige Android como perfil del equipo remoto. Puedes cambiar de sistema en Ajustes durante la sesión."));
}
function toolbox() {
  sheet(tr("Herramientas"), "tools");
  row("clipboard", tr("Escribir texto"), tr("Escribe en el campo activo del equipo remoto"), textPanel).id = "textTool";
  row("keyboard", tr("Teclas y atajos"), tr("{0} · F1–F12, navegación y combinaciones propias", osName()), extendedKeys);
  if (DeviceSupport.check("input.relative")) row("mouse", tr("Ratón relativo"), tr("Panel táctil para la BIOS y equipos sin ratón absoluto"), openTrack);
  row("monitor", tr("Vídeo y pantalla"), DeviceSupport.privacyControl() ? tr("Calidad, EDID y privacidad") : tr("Calidad, orientación y EDID"), videoPanel).id = "videoTool";
  CieloTuning.entry();
  row("power", tr("Encendido"), tr("Wake-on-LAN y accesorios detectados"), powerPanel).id = "powerTool";
  row("usb", tr("USB virtual"), DeviceSupport.check("media.writable") ? tr("Compartir archivos o montar una ISO") : tr("Montar una imagen de disco o CD"), demo ? Practice.disk : DeviceSupport.driver().storage);
  row("settings", tr("Configuración USB"), tr("Cámara, micrófono y almacenamiento"), DeviceSupport.driver().peripherals);
  row("monitor", tr("Captura y grabación"), tr("Imagen o vídeo de la pantalla remota"), capturePanel);
  row("keyboard", tr("Secuencias de teclas"), tr("Crear y ejecutar una secuencia de atajos"), macroPanel);
  if (DeviceSupport.check("display.ocr") || DeviceSupport.check("usb.resetHid")) {
    exclusive("Comet", "gl", tr("El KVM necesita un motor OCR para leer el texto de la pantalla. Si reinicias el teclado y el ratón, el cambio afecta a todos los usuarios."));
    if (DeviceSupport.check("display.ocr")) row("eye", tr("Leer texto de la pantalla"), tr("OCR de una captura remota"), ocrPanel);
    if (DeviceSupport.check("usb.resetHid")) row("reload", tr("Reiniciar teclado y ratón"), tr("Suelta las teclas y los botones que se hayan quedado pulsados"), () =>
      confirmed(tr("Reiniciar controles"), tr("Se interrumpirá el control USB durante unos segundos."), () => gl("resetHid")));
  }
  Journey.toolRows();
  heading(tr("Dispositivo"));
  if (!demo) row("activity", tr("Diagnóstico"), tr("Información del equipo y estadísticas de red"), DeviceSupport.driver().diagnostics);
  row("info", tr("Compatibilidad"), tr("Qué funciones ofrece cada KVM"), compatibility);
  row("external", tr("Consola local"), tr("Red, firmware, seguridad y administración"), localConsole).id = "consoleTool";
  CieloSearch.attach("tools");
}
function previewOnly() {
  if (!demo) return false;
  note(tr("Prueba local"), tr("Conecta un {0} para consultar el equipo y usar esta función.", family()));
  return true;
}
async function localConsole() {
  if (demo) return toast(tr("Conecta un KVM para abrir su consola."));
  const host = profiles[profileKey()]?.host;
  if (await ask(tr("Abrir la consola local"), tr("La consola se abrirá en el navegador. Cielo no comparte tu sesión ni tu contraseña con el navegador. Es posible que tengas que volver a iniciar sesión."), tr("Abrir"), host))
    await request("console");
}
async function confirmed(title: string, detail: string, action: () => unknown, button=tr("Aplicar")) {
  if (demo) return toast(tr("Conéctate para usar esta función."));
  const id = epoch;
  if (!await ask(title, detail, button) || id !== epoch || !online) return false;
  await action();
  if (id !== epoch || !online) return false;
  toast(tr("{0} ha aceptado la solicitud.", family()));
  return true;
}
function inputBox(placeholder: string, maxLength: number, type="text") {
  const input = el("input", null, "toolInput");
  Object.assign(input, { placeholder, maxLength, type, spellcheck:false, autocomplete:"off", autocapitalize:"none" });
  input.setAttribute("aria-label", placeholder);
  section.append(input);
  return input;
}
function choices(items: readonly Choice[], value: string | number, label: string) {
  const menu = el("select", null, "toolInput");
  menu.setAttribute("aria-label", label);
  for (const [name, val] of items) menu.add(new Option(name, String(val)));
  if (items.some(([, val]) => String(val) === String(value))) menu.value = String(value);
  section.append(menu);
  return menu;
}
function personalActions(): PersonalAction[] {
  const list: unknown = get("custom." + shortcutKey(), []);
  return Array.isArray(list) ? list.filter((v): v is PersonalAction => Array.isArray(v) && v.length === 3 && v.every(k => typeof k === "string")) : [];
}
// Keep HID positions and user-defined names independent of key labels.
function extendedKeyLabel(code: string) {
  const labels: Record<string, string> = {
    Escape: tr("Esc"), Tab: tr("Tab"), Space: tr("Espacio"), Enter: tr("Intro"),
    Backspace: tr("Retroceso"), Insert: tr("Insertar"), Delete: tr("Supr"),
    Home: tr("Inicio"), End: tr("Fin"), PageUp: tr("Re Pág"), PageDown: tr("Av Pág"),
    PrintScreen: tr("Impr Pant"), ScrollLock: tr("Bloq Despl"), Pause: tr("Pausa"),
    CapsLock: tr("Bloq Mayús"), NumLock: tr("Bloq Num"),
    ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓"
  };
  return labels[code] || code;
}
function extendedKeys() {
  sheet(tr("Teclas y atajos"));
  const block = el("div", null, "wrap");
  for (const code of [...Array.from({length:12}, (_, i) => "F" + (i + 1)), "Escape", "Insert", "Delete", "Home", "End", "PageUp", "PageDown", "PrintScreen", "ScrollLock", "Pause", "CapsLock", "NumLock"]) {
    block.append(btn(extendedKeyLabel(code), () => { dismiss(); sendShortcut(code); }, "chip"));
  }
  section.append(block);
  row("edit", tr("Editar barra de atajos"), osName(), editShortcuts);
  row("plus", tr("Crear combinación"), tr("Crea un atajo para este perfil"), shortcutBuilder);
}
function shortcutKeys() {
  // Use an unmodified keyboard for legends, even before a session is open.
  const legends = new Map(Keys.legends(opts[layoutKey()] || "ES", !appleTarget()));
  const available = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map<[string, string]>(c => {
    const code = "Key" + c;
    return [(legends.get(code) ?? c).toUpperCase(), code];
  }).sort(([a], [b]) => a.localeCompare(b));
  for (const c of "1234567890") available.push([c, "Digit" + c]);
  for (const code of ["Backquote", "Minus", "Equal", "BracketLeft", "BracketRight", "Semicolon", "Quote", "Backslash", "IntlBackslash", "Comma", "Period", "Slash"]) {
    available.push([legends.get(code) || "< >", code]);
  }
  for (const code of [...Array.from({length:12}, (_, i) => "F"+(i+1)), "Escape", "Tab", "Space", "Enter", "Backspace", "Insert", "Delete", "Home", "End", "PageUp", "PageDown", "ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp", "PrintScreen", "ScrollLock", "Pause", "CapsLock", "NumLock"]) {
    available.push([extendedKeyLabel(code), code]);
  }
  available.push([tr("Menú contextual"), "ContextMenu"]);
  const keypad: Record<string, string> = { Divide:"/", Multiply:"*", Subtract:"−", Add:"+", Decimal:".", Enter:extendedKeyLabel("Enter") };
  for (const c of "0123456789") keypad[c] = c;
  for (const [code, label] of Object.entries(keypad)) available.push([tr("Num {0}", label), "Numpad" + code]);
  return available;
}
function shortcutModifiers() {
  const names = new Map([
    ["ControlLeft",tr("Ctrl")], ["AltLeft",appleTarget() ? "⌥" : "Alt"],
    ["ShiftLeft","⇧"], ["MetaLeft",appleTarget() ? "⌘" : windows ? "Win" : targetOS === "linux" ? "Super" : "Meta"]
  ]);
  if (!appleTarget()) names.set("AltRight","AltGr");
  return names;
}
function displayPersonalActions(): PersonalAction[] {
  const list = personalActions();
  if (!list.length) return list;
  const labels = shortcutModifiers();
  for (const [label, code] of shortcutKeys()) labels.set(code, label);
  return list.map(([name, hint, codes]) => {
    const parts = codes.split(" ");
    const legend = parts.every(code => labels.has(code)) ? parts.map(code => labels.get(code)).join(" ") : hint;
    return [name, legend, codes];
  });
}
// Both native and DOM key events pass through physical(). A dismissed sheet
// removes the capture button and its handler, even on a session change.
function captureShortcutKey(event: PhysicalKey, down: boolean) {
  if (activeView !== "shortcut-builder") return false;
  const capture = $("shortcutCapture");
  if (!capture?.readKey) return false;
  event.preventDefault?.();
  event.stopImmediatePropagation?.();
  if (!event.repeat) capture.readKey(event, down);
  return true;
}
function shortcutBuilder(customIndex?: number) {
  const list = personalActions(), editing = typeof customIndex === "number" && Number.isInteger(customIndex);
  const original = editing ? list[customIndex] : null;
  if (editing && !original) return editShortcuts();
  const title = editing ? tr("Editar atajo") : tr("Nuevo atajo");
  sheet(title, "shortcut-builder");
  const name = inputBox(tr("Nombre del atajo"), 28);
  name.id = "shortcutName";
  name.value = original?.[0] || "";
  const codes = original ? original[2].split(" ") : ["KeyA"], main = codes.pop() ?? "KeyA";
  const mods = new Set<string>(codes), held = new Set<string>();
  const keyNames = shortcutModifiers();
  heading(tr("Modificadores"));
  const block = el("div", null, "wrap");
  for (const [code, label] of keyNames) {
    const button = btn(label, () => {
      if (!mods.delete(code)) mods.add(code);
      refresh();
    }, "chip");
    button.dataset.modifier = code;
    block.append(button);
  }
  section.append(block);
  heading(tr("Tecla principal"));
  const available = shortcutKeys();
  if (!available.some(([, code]) => code === main)) available.push([main, main]);
  const key = choices(available, main, tr("Tecla"));
  key.id = "shortcutKey";
  key.onchange = refresh;
  const line = el("div", null, "savedRow"), preview = el("output", null, "badge");
  preview.id = "shortcutPreview";
  preview.style.flex = "1";
  preview.setAttribute("aria-live", "polite");
  const capture = btn("", () => {
    capture.focus();
    listen(!capture.readKey);
  }, "chip");
  capture.id = "shortcutCapture";
  capture.onblur = () => { if (capture.readKey) listen(false); };
  line.append(preview, capture);
  section.append(line);
  function labels() {
    return [...Array.from(mods, code => keyNames.get(code) || code), key.selectedOptions[0].text];
  }
  function refresh() {
    for (const button of block.children) {
      const selected = mods.has(button.getAttribute("data-modifier") ?? "");
      button.classList.toggle("on", selected);
      button.setAttribute("aria-pressed", String(selected));
    }
    preview.textContent = labels().join(" + ");
  }
  function listen(active: boolean) {
    held.clear();
    capture.readKey = active ? readKey : undefined;
    capture.textContent = active ? tr("Cancelar") : tr("Detectar teclas");
    capture.classList.toggle("on", active);
    capture.setAttribute("aria-pressed", String(active));
    submit.disabled = active;
    if (active) preview.textContent = tr("Pulsa la combinación o Esc para cancelar.");
    else refresh();
  }
  function readKey(e: PhysicalKey, down: boolean) {
    const code = e.code;
    if (/^(Control|Alt|Shift|Meta)(Left|Right)$/.test(code)) {
      if (down) held.add(code); else held.delete(code);
      return;
    }
    if (!down) return;
    // DOM events also report modifiers already held when capture started.
    // Native events only include key codes and press/release state.
    const pressed = new Set<string>();
    for (const [prefix, flag] of [["Control","ctrlKey"], ["Alt","altKey"], ["Shift","shiftKey"], ["Meta","metaKey"]] as const) {
      if (e[flag] || held.has(prefix+"Left") || held.has(prefix+"Right")) pressed.add(prefix+"Left");
    }
    if (keyNames.has("AltRight") && (held.has("AltRight") || e.getModifierState?.("AltGraph"))) {
      pressed.delete("AltLeft");
      if (!held.has("ControlLeft") && !held.has("ControlRight")) pressed.delete("ControlLeft");
      pressed.add("AltRight");
    }
    if (code === "Escape" && !pressed.size) return listen(false);
    if (!available.some(([, value]) => value === code)) {
      preview.textContent = tr("Tecla no compatible. Prueba otra o pulsa Esc.");
      return;
    }
    mods.clear();
    for (const value of pressed) mods.add(value);
    key.value = code;
    listen(false);
  }
  const submit = btn(editing ? tr("Guardar cambios") : tr("Guardar en la barra"), () => {
    if (!name.value.trim()) throw Error(tr("Dale un nombre al atajo."));
    if (!editing && list.length >= 40) throw Error(tr("Has llegado al límite de 40 atajos propios."));
    const item: PersonalAction = [name.value.trim(), labels().join(" "), [...mods, key.value].join(" ")];
    if (editing) list[customIndex] = item;
    else list.push(item);
    save("custom." + shortcutKey(), list);
    if (!editing) save(shortcutKey(), [...favorites, actions.length]);
    selectOS(targetOS, false, true);
    if (editing) editShortcuts();
    else dismiss();
  }, "primary");
  submit.id = "shortcutSave";
  section.append(submit);
  listen(false);
  if (!editing || !original) return;
  const remove = btn(tr("Eliminar atajo"), async () => {
    const children = Array.from(section.children), generation = epoch;
    const confirmed = await ask(tr("Eliminar {0}", original[0]), tr("Se quitará este atajo del perfil de {0}.", osName()), tr("Eliminar"));
    if (!online || generation !== epoch || activeView) return;
    if (!confirmed) {
      sheet(title, "shortcut-builder");
      section.append(...children);
      return;
    }
    const index = actions.length - list.length + customIndex;
    list.splice(customIndex, 1);
    save("custom." + shortcutKey(), list);
    save(shortcutKey(), favorites.filter(k => k !== index).map(k => k > index ? k-1 : k));
    selectOS(targetOS, false, true);
    editShortcuts();
  }, "secondary", "trash");
  remove.id = "shortcutDelete";
  section.append(remove);
}
function textPanel() {
  sheet(tr("Escribir texto"), "text");
  const visible = currentPanel();
  p(tr("Antes de abrir este panel, coloca el cursor donde quieras escribir en el equipo remoto. Cielo envía una pulsación de Intro por cada salto de línea. No lee el portapapeles automáticamente."));
  const text = el("textarea", null, "toolInput");
  text.rows = 5;
  text.placeholder = tr("Pega o escribe aquí…");
  text.maxLength = jet() ? 1024 : 4096;
  text.spellcheck = false;
  text.autocomplete = "off";
  section.append(text);
  const map = DeviceSupport.check("input.keymap") && !demo ? choices([[tr("Teclado del KVM"),""]], "", tr("Teclado del KVM")) : null;
  if (map) optional(gl("keymaps")).then(r => {
    if (!visible()) return;
    for (const k of r?.keymaps?.available || []) map.add(new Option(k,k));
    if (r?.keymaps?.default) map.value = r.keymaps.default;
  });
  if (!DeviceSupport.check("input.keymap")) p(tr("Usa también la distribución de teclado {0} en el equipo remoto.", opts[layoutKey()] || "ES"));
  if (previewOnly()) return;
  section.append(btn(tr("Escribir en el equipo"), async b => {
    if (!text.value || writingText) return;
    if (!actual.video || hid?.status() !== "ready") throw Error(tr("Espera a que estén disponibles el vídeo y los controles."));
    const contents = text.value, session = call;
    if (/[\n\r\t]/.test(contents)) {
      if (!await ask(tr("Hay saltos o tabulaciones"), tr("Un salto de línea o una tabulación puede confirmar un diálogo, cambiar de campo o ejecutar un comando. Comprueba el texto y dónde se va a escribir."), tr("Enviar"), contents)) return;
      if (call !== session || !actual.video || hid?.status() !== "ready") return;
      sheet(tr("Escribiendo…"), "text");
    }
    const active = currentPanel();
    b.disabled = writingText = true;
    try {
      if (jet() && isJetCall(session)) await session.paste(contents, opts[layoutKey()] || "ES", targetOS);
      else await gl("print", { text: contents, keymap: map?.value || "" });
      if (active()) dismiss();
      toast(tr("Texto enviado."));
    } finally {
      b.disabled = writingText = false;
      if (active() && !text.isConnected) dismiss();
    }
  }, "primary"));
}
async function ocrPanel() {
  sheet(tr("Leer pantalla"), "ocr");
  if (previewOnly()) return;
  const visible = currentPanel();
  const label = el("p", tr("Consultando al Comet…"));
  section.append(label);
  try {
    const result = await gl("ocr");
    if (!visible()) return;
    label.textContent = result.text ? tr("Selecciona el texto que quieras copiar.") : tr("No se ha reconocido texto.");
    if (result.text) {
      const text = el("textarea", null, "toolInput");
      Object.assign(text, {rows:8,readOnly:true,value:result.text});
      section.append(text, btn(tr("Seleccionar todo"), () => {text.focus();text.select();}, "secondary"));
    }
  } catch (e) {
    if (visible()) label.textContent = tr("{0} Comprueba si este firmware admite OCR.", errorText(e));
  }
}

function makeJetSession(generation: number): JetSession {
  jetUSB = null;
  jetEvents = {};
  let wasReady = false;
  const session = new JetSession({
    video: $("remote"), audio: $("sound"), preview: $("self"),
    onState(state) {
      if (epoch !== generation) return;
      actual = state;
      if (state.video) videoError = "";
      if (state.ready && !wasReady) {
        refreshJetUSB(session).catch(() => {});
        void DeviceSupport.refresh(false).then(()=>{if (generation===epoch && online) renderTools();});
      }
      wasReady = state.ready;
      update();
      renderTools();
    },
    onEvent(name, value) {
      if (epoch !== generation) return;
      if (["usbState","keyboardLedState","videoInputState","atxState","dcState"].includes(name)) jetEvents[name] = value;
      if (name === "usbDevices") refreshJetUSB(session).catch(() => {});
    },
    onError(message) {
      if (epoch !== generation) return;
      if (!actual.video) videoError = message;
      for (const k of ["mic","camera","speaker"] as const) want[k] = !!session.settings[k];
      update();
      renderTools();
      toast(message);
    },
  });
  return session;
}
let usbRead=0;
async function refreshJetUSB(session: JetSession) {
  const read=++usbRead;
  const devices = await session.rpc("getUsbDevices");
  if (devices && session === call && read===usbRead) {
    jetUSB = devices;
    renderTools();
  }
  return devices;
}
const jetPort: Readonly<Record<string, string>> = {speaker:"audio",mic:"microphone",camera:"camera"};
const portNames = (): Record<string,string> => ({audio:tr("Audio"),microphone:tr("Micrófono"),camera:tr("Cámara"),mass_storage:tr("Disco virtual"),
  relative_mouse:tr("Ratón relativo"),absolute_mouse:tr("Ratón absoluto"),keyboard:tr("Teclado"),serial_console:tr("Consola serie")});
async function changeJetUSB(key: string, enabled: boolean) {
  if (!isJetCall(call) || !DeviceSupport.usb(key)) return false;
  const session = call;
  const current = await refreshJetUSB(session);
  if (session !== call || typeof current?.[key] !== "boolean") throw Error(tr("Este firmware no incluye ese periférico en la lista."));
  if (current[key] === enabled) return true;
  if (!enabled && key === "mass_storage" && (await session.rpc("getVirtualMediaState"))?.mode)
    throw Error(tr("Expulsa la imagen antes de desactivar el disco."));
  const devices = { ...current, [key]: enabled };
  const check = await session.rpc("checkUsbDevices", {devices, keep:[key]});
  if (!check?.fits) {
    const suggestion = check?.fixes?.[0]?.map(change => {
      const label = portNames()[change.device] || change.device;
      return change.enabled ? tr("activar {0}", label) : tr("desactivar {0}", label);
    }).join(" " + tr("y") + " ");
    throw Error(suggestion ? tr("En Configuración USB prueba a {0}.", suggestion) :
      tr("Sin recursos USB. Revisa los periféricos en Más → Configuración USB."));
  }
  if (session !== call || !await ask(enabled ? tr("Activar {0}", portNames()[key]) : tr("Desactivar {0}", portNames()[key]),
      tr("Expulsa los discos en el equipo remoto antes de continuar. JetKVM volverá a conectar todos los dispositivos USB."),
      tr("Cambiar USB")) || session !== call) return false;
  const latest = await session.rpc("getUsbDevices");
  if (Object.keys(latest).length !== Object.keys(current).length || Object.keys(current).some(k => latest[k] !== current[k]))
    throw Error(tr("Ha cambiado la configuración USB. Vuelve a intentarlo."));
  if (session!==call || !DeviceSupport.usb(key)) return false;
  await session.rpc("setUsbDevices", {devices});
  const result = await refreshJetUSB(session);
  if (result?.[key] !== enabled) throw Error(tr("JetKVM no confirmó el cambio USB."));
  return session === call;
}
async function jetDevices() {
  sheet(tr("Periféricos USB"), "ports");
  if (previewOnly()) return;
  const visible = currentPanel(), session = call;
  if (!isJetCall(session)) return;
  const devices = await refreshJetUSB(session);
  if (!visible()) return;
  p(tr("Si estás usando la cámara, el micrófono o el audio, desactívalos primero. Los cambios afectan a las demás sesiones."));
  for (const [key,label] of Object.entries(portNames())) {
    if (typeof devices[key] !== "boolean" || !DeviceSupport.usb(key)) continue;
    if (["absolute_mouse","keyboard","serial_console"].includes(key)) continue;
    row("usb", label, devices[key] ? tr("Activado") : tr("Desactivado"), async () => {
      if (usbBusy || (["mic", "camera", "speaker"] as const).some(k => jetPort[k] === key && want[k]))
        throw Error(tr("El dispositivo está en uso."));
      if (await changeJetUSB(key,!devices[key])) jetDevices();
    },devices[key]);
  }
  if (DeviceSupport.check("usb.reset")) jetRestartRow();
  row("external", tr("Otros periféricos"), tr("Teclado, ratón y consola serie"), localConsole);
}
async function jetDiagnostics() {
  sheet(tr("Diagnóstico"), "diag");
  const visible = currentPanel();
  p(profiles[profileKey()]?.host + " · " + (hid?.status() === "ready" ? tr("Controles conectados") : tr("Sin controles")));
  const signal = el("div", tr("Comprobando la conexión WebRTC…"), "badge");
  signal.id = "signal";
  section.append(signal);
  measure();
  const [version,v,ext,usb] = await Promise.all([
    DeviceSupport.currentVersion(), optional(rpc("getVideoState")),
    DeviceSupport.activeExtension(), optional(rpc("getUSBState")),
  ]);
  if (!visible()) return;
  heading("JetKVM");
  p(tr("Aplicación {0} · Sistema {1}", version?.appVersion || "—", version?.systemVersion || "—"));
  if (v?.width) p(v.width + " × " + v.height + (v.fps ? " · " + v.fps + " fps" : ""));
  if (v?.error) p(v.error);
  p(tr("USB · {0} · Extensión · {1}", usb || jetEvents.usbState || tr("sin datos"), ext || tr("ninguna")));
  const ports = jetUSB;
  if (ports) p(Object.entries(portNames()).filter(([k]) => ports[k]).map(([,v])=>v).join(" · "));
  row("reload", tr("Actualizar"), "", jetDiagnostics);
  row("external",tr("Consola local"),tr("Estado de red y registros"),localConsole);
}
async function powerPanel() {
  if (demo) return Practice.power();
  sheet(tr("Encendido"), "power");
  if (previewOnly()) return;
  const visible = currentPanel();
  heading("Wake-on-LAN");
  const field = inputBox("00:11:22:33:44:55",17);
  const wake = (target: string,broadcastIP?: string) => {
    const mac = target.trim().toUpperCase().replace(/-/g,":");
    if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac)) throw Error(tr("Comprueba la dirección MAC."));
    return confirmed(tr("Despertar equipo"), tr("El KVM enviará un paquete a {0}.", mac), () =>
      jet() ? rpc("sendWOLMagicPacket", { macAddress: mac, ...(broadcastIP ? {broadcastIP} : {}) }) : gl("wake",{mac}), tr("Enviar"));
  };
  section.append(btn(tr("Despertar por red"), () => wake(field.value), "secondary", "lan"));
  const [devices, ext, finger] = jet()
    ? await Promise.all([optional(rpc("getWakeOnLanDevices")), DeviceSupport.activeExtension(), null])
    : await Promise.all([optional(gl("wol")).then(list => list?.devices), null, DeviceSupport.probe("power.fingerbot",gl("finger"),f=>f.exist===true)]);
  if (!visible()) return;
  if (Array.isArray(devices)) for (const device of devices) {
    const mac = device?.macAddress || device?.mac;
    if (typeof mac === "string") row("lan",device.name || mac,device.name ? mac : "",() => wake(mac,device.broadcastIP));
  }
  if (DeviceSupport.check("power.usbWake")) {
    exclusive(tr("Suspensión"), "jet", tr("Puedes despertar el equipo por USB si tanto el equipo como el firmware lo permiten."));
    row("power", tr("Despertar por USB"), "", () => confirmed(tr("Reactivar equipo"), tr("El KVM enviará una señal de reactivación por USB."), () => rpc("wakeHost")));
  }
  if (finger?.exist === true && DeviceSupport.check("power.fingerbot")) {
    exclusive(tr("Pulsador"), "gl", tr("Conecta el Fingerbot y colócalo sobre el botón de encendido."));
    row("pointer",tr("Pulsar Fingerbot"),tr("Pulsación de medio segundo"), () => confirmed(tr("Activar Fingerbot"),tr("Comprueba la posición del Fingerbot. Podrías apagar el equipo."),()=>gl("fingerClick")));
  }
  if (ext === "dc-power" && DeviceSupport.check("power.dc")) {
    const dc = await optional(rpc("getDCPowerState"));
    if (!visible() || typeof dc?.isOn !== "boolean") return;
    exclusive(tr("Alimentación DC"),"jet",tr("Conecta el accesorio DC Power al equipo."));
    p([dc.voltage != null ? dc.voltage+" V" : "",dc.power != null ? dc.power+" W" : ""].filter(Boolean).join(" · "));
    row("power", dc.isOn ? tr("Cortar corriente") : tr("Dar corriente"), "", () =>
      confirmed(tr("Alimentación DC"), dc.isOn ? tr("Se cortará la corriente inmediatamente. Puedes perder datos.") : tr("Se alimentará el equipo conectado."), () => rpc("setDCPowerState",{enabled:!dc.isOn})));
    return;
  }
  const state = jet()
    ? (ext === "atx-power" ? await optional(rpc("getATXState")) : undefined)
    : await DeviceSupport.probe("power.atx",gl("atx"),state=>!!state.enabled);
  if (!visible()) return;
  if (!state || !DeviceSupport.check("power.atx") || (!jet() && !state.enabled)) {
    p(tr("Cielo no encuentra ningún controlador ATX disponible."));
    return;
  }
  const power = jet() ? state.power : state.leds?.power;
  heading(typeof power === "boolean" ? power ? tr("ATX · LED encendido") : tr("ATX · LED apagado") : "ATX");
  for (const [name,button,action] of [[tr("Pulsación corta"),"power","power-short"],[tr("Pulsación larga"),"power_long","power-long"],[tr("Reinicio físico"),"reset","reset"]]) {
    row("power",name,"",()=>confirmed(name,tr("El módulo ATX actuará sobre el equipo conectado. Puedes perder los cambios que no hayas guardado."),()=>jet()?rpc("setATXPowerAction",{action}):gl("power",{button}), tr("Enviar")));
  }
}
async function videoPanel() {
  if (demo) return Practice.video();
  sheet(tr("Vídeo y pantalla"),"video");
  CieloTuning.display();
  if (previewOnly()) return;
  const visible = currentPanel();
  p(tr("Los cambios se aplican en el KVM y pueden interrumpir otras sesiones."));
  if (!jet()) {
    const [stream,params] = await Promise.all([DeviceSupport.cometVideo(), DeviceSupport.privacy()]);
    if (!visible()) return;
    if (stream?.params) CieloTuning.bitrate(stream);
    if (typeof params?.privacy_enable === "boolean" && DeviceSupport.privacyControl()) {
      exclusive(tr("Privacidad HDMI"), "gl", tr("En los modelos con salida HDMI de paso, puedes ocultar la imagen en el monitor local. Quien esté conectado a distancia seguirá viendo el vídeo."));
      row("eye", params.privacy_enable ? tr("Mostrar monitor local") : tr("Ocultar monitor local"), tr("Salida HDMI del Comet"), () =>
        confirmed(tr("Monitor local"), params.privacy_enable ? tr("Volverá a verse el escritorio en el monitor conectado.") : tr("El monitor conectado al Comet dejará de mostrar la imagen."), () => gl("privacy", {value:!params.privacy_enable})));
    } else if (!params) {
      row("reload",tr("Privacidad HDMI"),tr("Volver a intentar"),videoPanel);
    }
    if (DeviceSupport.check("video.restart")) row("reload",tr("Reiniciar transmisión"),tr("Reinicia el vídeo en el Comet"),()=>confirmed(tr("Reiniciar vídeo"),tr("Al reiniciar el vídeo se interrumpirán las transmisiones del Comet."),()=>gl("resetVideo")));
  } else {
    const [quality,display,light,idle,sleepMode,codecs,codec] = await DeviceSupport.jetVideo();
    if (!visible()) return;
    if (typeof quality === "number" && Number.isFinite(quality) && DeviceSupport.check("video.quality")) {
      exclusive(tr("Ancho de banda"),"jet",tr("JetKVM ofrece tres niveles de calidad. No puedes elegir una tasa de bits exacta."));
      const factor = choices([[tr("Alta"),1],[tr("Media"),0.5],[tr("Baja"),0.1]],quality,tr("Calidad de imagen"));
      section.append(btn(tr("Aplicar calidad"),()=>confirmed(tr("Calidad de vídeo"),factor.selectedOptions[0].text,()=>rpc("setStreamQualityFactor",{factor:+factor.value})), "secondary"));
    }
    if (Array.isArray(codecs) && codecs.includes("h264") && DeviceSupport.check("video.codec")) {
      const list = choices([[tr("Automático"),"auto"],...codecs.filter(k=>["h264","h265"].includes(k)).map<Choice>(k=>[k.toUpperCase(),k])],codec ?? "auto",tr("Códec remoto"));
      row("monitor",tr("Cambiar códec"),tr("H.264 funciona en más dispositivos"),()=>confirmed(tr("Cambiar códec"),tr("Comprueba que el cliente admite {0}. Podrías perder la imagen.", list.selectedOptions[0].text),()=>rpc("setVideoCodecPreference",{codec:list.value})));
    }
    if (display?.rotation || light) exclusive(tr("Pantalla del JetKVM"),"jet",tr("Estos ajustes solo cambian la pantalla del JetKVM. La imagen HDMI seguirá igual."));
    if (display?.rotation && DeviceSupport.check("display.rotation")) row("switch",tr("Girar pantalla 180°"),display.rotation === "270" ? tr("Normal") : tr("Invertida"),()=>confirmed(tr("Girar pantalla"),tr("Se girará la pantalla del JetKVM."),()=>rpc("setDisplayRotation",{params:{rotation:display.rotation === "270" ? "90" : "270"}})));
    if (light && DeviceSupport.check("display.brightness")) {
      const level = choices([[tr("Brillo bajo"),10],[tr("Brillo medio"),35],[tr("Brillo alto"),64],[tr("Pantalla apagada"),0]],light.max_brightness,tr("Brillo"));
      section.append(btn(tr("Cambiar brillo"),()=>confirmed(tr("Pantalla del JetKVM"),level.selectedOptions[0].text,()=>rpc("setBacklightSettings",{params:{...light,max_brightness:+level.value}})), "secondary"));
    }
    jetDisplayOptions(idle,sleepMode);
  }
  if (DeviceSupport.check("edid.edit")) row("monitor",tr("EDID del monitor"),tr("Importar, editar o restaurar un perfil HDMI"),edidPanel).id = "edidTool";
  row("external", tr("Más ajustes de vídeo"), tr("Abrir la consola local"), localConsole);
}

let uploadView: HTMLDivElement | null = null;
async function jetStorage() {
  sheet(tr("USB virtual"), "jet-storage");
  const visible = currentPanel();
  if (previewOnly()) return;
  if (uploadView) {
    section.append(uploadView);
    return;
  }
  if (jetUSB?.mass_storage === false) {
    p(tr("El almacenamiento USB está desactivado."));
    row("usb",tr("Activar disco virtual"),tr("Reconectar dispositivos USB"),async () => {
      if (await changeJetUSB("mass_storage",true)) await jetStorage();
    });
    return;
  }
  const label = el("p", tr("Consultando las imágenes del JetKVM…"));
  section.append(label);
  let media: JetResponses["getVirtualMediaState"];
  let storage: JetResponses["getStorageSpace"] | undefined;
  let list: JetResponses["listStorageFiles"] | undefined;
  try {
    [media,storage,list] = await Promise.all([rpc("getVirtualMediaState"), optional(rpc("getStorageSpace")),optional(rpc("listStorageFiles"))]);
  } catch (e) {
    if (visible()) label.textContent = errorText(e);
    return;
  }
  if (!visible()) return;
  label.textContent = storage ? tr("{0} disponibles en JetKVM", size(storage.bytesFree)) : tr("Imágenes de JetKVM");
  if (media?.mode) {
    note(media.mode === "CDROM" ? tr("CD/DVD conectado") : tr("Disco conectado"),media.filename || tr("Imagen remota"));
    section.append(btn(tr("Desconectar"),async () => {
      if (await confirmed(tr("Expulsa la unidad primero"), tr("Expulsa la unidad en el equipo remoto para evitar pérdidas de datos."),()=>rpc("unmountImage"),tr("Ya la he expulsado"))) await jetStorage();
    },"secondary"));
    return;
  }
  const picker = el("input");
  picker.type = "file";
  picker.hidden = true;
  picker.onchange = async () => {
    const file = picker.files?.[0];
    if (!visible() || usbBusy || !file || !DeviceSupport.check("media.upload")) return;
    if (list?.files?.some(s => s.filename === file.name)) return toast(tr("Ya hay una imagen con ese nombre."));
    const partial = list?.files?.find(s => s.filename === file.name + ".incomplete");
    if (partial && !DeviceSupport.check("media.resume")) return toast(tr("Ya hay una imagen con ese nombre."));
    const remaining = file.size - (partial?.size || 0);
    if (storage && remaining > storage.bytesFree) return toast(tr("No hay suficiente espacio en el JetKVM."));
    const session = call;
    if (!isJetCall(session)) return;
    if (!await ask(tr("Subir imagen"), tr("JetKVM puede reanudar una subida si coinciden el nombre y el tamaño. Comprueba que has elegido exactamente el mismo archivo."), tr("Subir"), file.name+" · "+size(file.size)) || session !== call) return;
    usbBusy = true;
    uploadView = el("div");
    const progress = el("progress"), label = el("p", file.name);
    progress.max = file.size;
    uploadView.append(label, progress, btn(tr("Cancelar subida"), () => session.cancelUpload(), "secondary"));
    try {
      await jetStorage();
      await session.upload(file,(sent,total) => {
        progress.value = sent;
        label.textContent = tr("Subiendo · {0} %", Math.floor(sent * 100 / total));
      });
      toast(tr("Imagen disponible en JetKVM."));
    } catch (e) { toast(errorText(e)); }
    finally {
      uploadView = null;
      usbBusy = false;
      if (call === session && activeView === "jet-storage") await jetStorage();
    }
  };
  if (DeviceSupport.check("media.upload")) section.append(picker, btn(tr("Subir imagen"),() => {picker.value="";picker.click();}, "secondary","upload"));
  if (DeviceSupport.check("media.download") || DeviceSupport.check("media.direct"))
    row("download", tr("Imagen desde URL"), tr("Descargar o montar desde la red"), remoteMedia);
  if (DeviceSupport.check("media.download")) jetDownloadStatus();
  if (list?.files?.length) heading(tr("Imágenes disponibles"));
  for (const item of list?.files || []) {
    const {filename, size: bytes} = item;
    if (typeof filename !== "string" || !filename) continue;
    if (filename.endsWith(".incomplete")) {
      note(filename.slice(0, -11), tr("Archivo incompleto · {0}. Si estabas subiendo un archivo, vuelve a elegirlo para continuar.", size(bytes)));
      jetDeleteAction(item);
      continue;
    }
    row("usb", filename, size(bytes), () => {
      sheet(tr("Montar imagen"));
      p(filename);
      for (const [mode,title] of [["CDROM","CD/DVD"],["Disk",tr("Disco USB")]]) {
        if (!DeviceSupport.check(mode==="CDROM"?"media.mount":"media.disk")) continue;
        row("usb",title,mode === "CDROM" ? tr("Imagen ISO") : tr("Imagen de disco"),async () => {
          if (await confirmed(tr("Conectar {0}", title), tr("El equipo remoto verá {0} como una unidad USB.", filename),async () => {
            if ((await rpc("getVirtualMediaState"))?.mode) throw Error(tr("Ya hay una imagen conectada."));
            await rpc("mountWithStorage",{filename,mode});
          },tr("Montar"))) await jetStorage();
        });
      }
      jetDeleteAction(item);
    });
  }
  if (!list?.files) p(tr("No se ha podido consultar la lista de imágenes."));
  row("external", tr("Administrar imágenes"), tr("Abrir la consola local"), localConsole);
}

// The small trackpad is separate from the normal touchscreen. It sends
// motion deltas directly, so reaching the edge never requires cursor warping.
function closeTrack() {
  $("track").hidden = true;
  $("track").replaceChildren();
}
async function openTrack() {
  if (!DeviceSupport.check("input.relative")) return;
  if (!demo && (!actual.video || hid?.status() !== "ready")) throw Error(tr("Espera a que estén disponibles el vídeo y los controles."));
  if (jet() && !demo && jetUSB?.relative_mouse === false) {
    if (!await changeJetUSB("relative_mouse", true)) return;
  }
  dismiss();
  keyboard(false);
  const track = $("track"), zone = el("div",tr("Desliza para mover"),"trackArea");
  const close = btn("", closeTrack, "round", "x");
  close.setAttribute("aria-label",tr("Cerrar panel de ratón"));
  let finger: {id: number; x: number; y: number; distance: number; button: number} | null = null;
  const ready = () => online && !activeView && !track.hidden && actual.video && hid?.status() === "ready" ? hid : null;
  const click = (key: string) => {
    const input = ready();
    if (!input) return;
    if (jet() && !demo) input.relative(0,0);
    input.button(key,true);
    input.button(key,false);
  };
  zone.oncontextmenu = e => e.preventDefault();
  zone.onpointerdown = e => {
    if (!ready() || finger) return;
    zone.setPointerCapture(e.pointerId);
    finger = {id:e.pointerId,x:e.clientX,y:e.clientY,distance:0,button:e.button};
  };
  zone.onpointermove = e => {
    const input = ready();
    if (!input || finger?.id !== e.pointerId) return;
    const dx = Math.round(e.clientX-finger.x), dy = Math.round(e.clientY-finger.y);
    finger.x += dx; finger.y += dy; finger.distance += Math.abs(dx)+Math.abs(dy);
    if (demo) $("lastKey").textContent = "Δ " + dx + " · " + dy;
    else input.relative(dx,dy);
  };
  zone.onpointerup = e => {
    if (finger?.id !== e.pointerId) return;
    if (finger.distance < 4) click(CieloTuning.button(finger.button === 2 ? "right" : "left"));
    finger = null;
  };
  zone.onpointercancel = zone.onlostpointercapture = () => { finger = null; };
  track.replaceChildren(zone, btn(tr("Izq."), () => click("left"), "chip"), btn(tr("Der."), () => click("right"), "chip"),close);
  track.hidden = false;
  if (!demo && !jet()) toast(tr("Activa primero el modo relativo en el Comet."));
  sync();
}
