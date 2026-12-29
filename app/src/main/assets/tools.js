"use strict";
// UI helpers keep provider requests separate. An async read cannot repaint a newer panel.
let panelNumber = 0, jetUSB = null, jetEvents = {}, writingText = false;
function currentPanel() {
  const number = panelNumber, generation = epoch;
  return () => online && generation === epoch && number === panelNumber && !!activeView;
}
function gl(action, params = {}) {
  if (!online || demo || jet()) return Promise.reject(Error("Necesitas una sesión GLKVM."));
  return request("gl", { ...params, action });
}
function rpc(method, params = {}) {
  if (!online || demo || !jet() || !call) return Promise.reject(Error("Necesitas una sesión JetKVM."));
  return call.rpc(method, params);
}
const optional = promise => promise.catch(() => undefined);
function note(title, body) {
  const box = el("div", null, "featureNote");
  box.append(el("b", title), el("p", body));
  section.append(box);
}
function exclusive(title, device, hint) {
  const line = el("div", null, "featureTitle"), info = btn("", () => {
    details.hidden = !details.hidden;
    info.setAttribute("aria-expanded", String(!details.hidden));
  }, "info plain", "info");
  const label = device === "gl" ? "GLKVM" : "JetKVM";
  info.append(document.createTextNode(label));
  info.title = hint;
  info.setAttribute("aria-label", "Solo " + label + " · " + title);
  info.setAttribute("aria-expanded", "false");
  const details = el("p", hint, "callout");
  details.hidden = true;
  line.append(el("h3", title), info);
  section.append(line, details);
}
function compatibility() {
  sheet("Compatibilidad", "compat");
  p("Elige el KVM que recibe el HDMI y el USB. El perfil de destino cambia las teclas y los atajos que envías.");
  note("GLKVM y JetKVM", "Vídeo directo, ratón, escritura, atajos, imágenes USB y Wake-on-LAN. Audio, micrófono y cámara dependen del firmware y de los dispositivos USB disponibles. ATX necesita el accesorio correspondiente.");
  exclusive("Comet Pro", "gl", "La integración usa WebRTC (FEC) y la API local de Comet. Otras variantes pueden ofrecer un conjunto distinto de funciones.");
  p("Disco virtual para intercambiar archivos, imágenes ISO, reconocimiento de texto, privacidad HDMI y pulsador Fingerbot en modelos compatibles.");
  exclusive("JetKVM", "jet", "Cielo se ha diseñado para el JetKVM original con el software 0.5.12. JetKVM Mini tiene un firmware distinto.");
  p("Imágenes de disco y CD, extensión de alimentación DC, ajustes de pantalla del KVM y perfiles EDID. Los controles multimedia aparecen cuando el dispositivo anuncia los canales correspondientes.");
  heading("Configuración avanzada");
  p("Más → Consola local abre la interfaz del fabricante en el navegador. Allí puedes gestionar red, firmware, seguridad, terminal y otros ajustes disponibles en tu equipo.");
  row("monitor", "Controlar un Android", "Salida HDMI y datos USB", androidHelp);
  if (online) row("extra", "Herramientas de " + family(), "", toolbox);
}
function androidHelp() {
  sheet("Android como destino");
  p(AndroidTarget.help.replace(" o DeX si está disponible", " o modo escritorio si está disponible"));
  p("Conecta también alimentación si el adaptador lo requiere. El ratón y el teclado funcionan como periféricos USB. El uso de la webcam y del micrófono depende de la aplicación remota.");
  p("Elige Android como perfil del equipo remoto. Para cambiar de sistema durante una conexión abre Ajustes.");
}
function toolbox() {
  sheet("Herramientas", "tools");
  row("clipboard", "Escribir texto", "Envía el texto al campo que tenga el foco", textPanel).id = "textTool";
  row("keyboard", "Teclas y atajos", osName() + " · F1–F12, navegación y combinaciones propias", extendedKeys);
  row("mouse", "Ratón relativo", "Panel para BIOS y equipos sin puntero absoluto", openTrack);
  row("monitor", "Vídeo y pantalla", jet() ? "Calidad, orientación y EDID" : "Calidad, frecuencia y privacidad", videoPanel).id = "videoTool";
  row("power", "Encendido", "Wake-on-LAN y accesorios detectados", powerPanel).id = "powerTool";
  row("usb", "USB virtual", jet() ? "Montar una imagen de disco o CD" : "Compartir archivos o montar una ISO", jet() ? jetStorage : drive);
  if (jet()) {
    exclusive("Periféricos", "jet", "Ajusta qué dispositivos USB presenta JetKVM al equipo conectado. Los cambios pueden desconectar el teclado y el ratón unos segundos.");
    row("settings", "Configuración USB", "Cámara, micrófono y almacenamiento", jetDevices);
  } else {
    exclusive("Comet", "gl", "El OCR se ejecuta en el KVM si hay un motor de reconocimiento disponible. El reinicio de controles afecta a todos los usuarios.");
    row("eye", "Leer texto de la pantalla", "OCR de una captura remota", ocrPanel);
    row("reload", "Reiniciar teclado y ratón", "Libera entradas bloqueadas", () =>
      confirmed("Reiniciar controles", "Se interrumpirá el control USB durante unos segundos.", () => gl("resetHid")));
  }
  heading("Dispositivo");
  if (!demo) row("activity", "Diagnóstico", "Información del equipo y estadísticas de red", jet() ? jetDiagnostics : diagnostics);
  row("info", "Compatibilidad", "Qué funciones ofrece cada KVM", compatibility);
  row("external", "Consola local", "Red, firmware, seguridad y administración", localConsole).id = "consoleTool";
}
function previewOnly() {
  if (!demo) return false;
  note("Prueba local", "Conecta un " + family() + " para consultar el equipo y usar esta función.");
  return true;
}
async function localConsole() {
  if (demo) return toast("Conecta un KVM para abrir su consola.");
  const host = profiles[profileKey()]?.host;
  if (await ask("Abrir la consola local", "Se abrirá el navegador. Cielo no entrega tu sesión ni tu contraseña. Puede que tengas que identificarte de nuevo.", "Abrir", host))
    await request("console");
}
async function confirmed(title, detail, action, button="Aplicar") {
  if (demo) return toast("Función disponible al conectar.");
  const id = epoch;
  if (!await ask(title, detail, button) || id !== epoch || !online) return false;
  await action();
  if (id !== epoch || !online) return false;
  toast("Solicitud aceptada por " + family() + ".");
  return true;
}
function inputBox(placeholder, maxLength, type="text") {
  const input = el("input", null, "toolInput");
  Object.assign(input, { placeholder, maxLength, type, spellcheck:false, autocomplete:"off", autocapitalize:"none" });
  input.setAttribute("aria-label", placeholder);
  section.append(input);
  return input;
}
function choices(items, value, label) {
  const menu = el("select", null, "toolInput");
  menu.setAttribute("aria-label", label);
  for (const [name, val] of items) menu.add(new Option(name, val));
  if (items.some(([, val]) => String(val) === String(value))) menu.value = String(value);
  section.append(menu);
  return menu;
}
function personalActions() {
  const list = get("custom." + shortcutKey(), []);
  return Array.isArray(list) ? list.filter(v => Array.isArray(v) && v.length === 3 && v.every(k => typeof k === "string")) : [];
}
function extendedKeys() {
  sheet("Teclas y atajos");
  const block = el("div", null, "wrap");
  for (const code of [...Array.from({length:12}, (_, i) => "F" + (i + 1)), "Escape", "Insert", "Delete", "Home", "End", "PageUp", "PageDown", "PrintScreen", "ScrollLock", "Pause", "CapsLock", "NumLock"]) {
    block.append(btn(code, () => { dismiss(); sendShortcut(code); }, "chip"));
  }
  section.append(block);
  row("edit", "Editar barra de atajos", osName(), editShortcuts);
  row("plus", "Crear combinación", "Un atajo propio para este perfil", shortcutBuilder);
}
function shortcutBuilder() {
  sheet("Nuevo atajo");
  const name = inputBox("Nombre del atajo", 28);
  heading("Modificadores");
  const mods = new Map(), block = el("div", null, "wrap");
  const keyNames = [["ControlLeft","Ctrl"],["AltLeft",appleTarget() ? "⌥" : "Alt"], ["ShiftLeft","⇧"], ["MetaLeft",appleTarget() ? "⌘" : windows ? "Win" : "Meta"]];
  for (const [code, title] of keyNames) block.append(btn(title, b => {
    if (mods.has(code)) mods.delete(code); else mods.set(code, title);
    b.classList.toggle("on", mods.has(code));
  }, "chip"));
  section.append(block);
  heading("Tecla principal");
  const available = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map(c => [c, "Key" + c]);
  for (const c of "1234567890") available.push([c, "Digit" + c]);
  for (const c of [...Array.from({length:12}, (_, i) => "F"+(i+1)), "Escape", "Tab", "Space", "Enter", "Backspace", "Insert", "Delete", "Home", "End", "PageUp", "PageDown", "ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp", "PrintScreen"]) available.push([c,c]);
  const key = choices(available, "KeyA", "Tecla");
  section.append(btn("Guardar en la barra", () => {
    if (!name.value.trim()) throw Error("Dale un nombre al atajo.");
    const list = personalActions();
    if (list.length >= 40) throw Error("Has llegado al límite de 40 atajos propios.");
    list.push([name.value.trim(), [...mods.values(), key.selectedOptions[0].text].join(" "), [...mods.keys(), key.value].join(" ")]);
    save("custom." + shortcutKey(), list);
    save(shortcutKey(), [...favorites, actions.length]);
    selectOS(targetOS, false);
    dismiss();
  }, "primary"));
}
function manageActions() {
  sheet("Eliminar un atajo");
  const list = personalActions(), base = actions.length - list.length;
  list.forEach(([name,hint], i) => row("trash", name, hint, async () => {
    if (!await ask("Eliminar " + name, "Se quitará de los atajos de " + osName() + ".", "Eliminar")) return;
    list.splice(i, 1);
    save("custom." + shortcutKey(), list);
    save(shortcutKey(), favorites.filter(k => k !== base+i).map(k => k > base+i ? k-1 : k));
    selectOS(targetOS, false);
    editShortcuts();
  }));
}
function textPanel() {
  sheet("Escribir texto", "text");
  const visible = currentPanel();
  p("Sitúa el cursor en el campo remoto antes de abrir este panel. Los saltos de línea pulsan Intro. Cielo no lee tu portapapeles automáticamente.");
  const text = el("textarea", null, "toolInput");
  text.rows = 5;
  text.placeholder = "Pega o escribe aquí…";
  text.maxLength = jet() ? 1024 : 4096;
  text.spellcheck = false;
  text.autocomplete = "off";
  section.append(text);
  const map = !jet() && !demo ? choices([["Teclado del KVM",""]], "", "Teclado del KVM") : null;
  if (map) optional(gl("keymaps")).then(r => {
    if (!visible()) return;
    for (const k of r?.keymaps?.available || []) map.add(new Option(k,k));
    if (r?.keymaps?.default) map.value = r.keymaps.default;
  });
  if (jet()) p("Teclado " + (opts[layoutKey()] || "ES") + " · selecciona la misma distribución en el destino.");
  if (previewOnly()) return;
  section.append(btn("Escribir en el equipo", async b => {
    if (!text.value || writingText) return;
    if (!actual.video || hid.status() !== "ready") throw Error("Espera a que haya imagen y control.");
    const contents = text.value, session = call;
    if (/[\n\r\t]/.test(contents)) {
      if (!await ask("Hay saltos o tabulaciones", "Podrían confirmar diálogos, cambiar de campo o ejecutar órdenes. Verifica el texto y el destino.", "Enviar", contents)) return;
      if (call !== session || !actual.video || hid.status() !== "ready") return;
      sheet("Escribiendo…", "text");
    }
    const active = currentPanel();
    b.disabled = writingText = true;
    try {
      if (jet()) await session.paste(contents, opts[layoutKey()] || "ES", !appleTarget());
      else await gl("print", { text: contents, keymap: map?.value || "" });
      if (active()) dismiss();
      toast("Texto enviado.");
    } finally {
      b.disabled = writingText = false;
      if (active() && !text.isConnected) dismiss();
    }
  }, "primary"));
}
async function ocrPanel() {
  sheet("Leer pantalla", "ocr");
  if (previewOnly()) return;
  const visible = currentPanel();
  const label = el("p", "Consultando al Comet…");
  section.append(label);
  try {
    const result = await gl("ocr");
    if (!visible()) return;
    label.textContent = result.text ? "Selecciona el texto que quieras copiar." : "No se ha reconocido texto.";
    if (result.text) {
      const text = el("textarea", null, "toolInput");
      Object.assign(text, {rows:8,readOnly:true,value:result.text});
      section.append(text, btn("Seleccionar todo", () => {text.focus();text.select();}, "secondary"));
    }
  } catch (e) {
    if (visible()) label.textContent = e.message + " Comprueba el soporte de OCR de este firmware.";
  }
}

function makeJetSession(generation) {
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
      for (const k of ["mic","camera","speaker"]) want[k] = !!session.settings[k];
      update();
      renderTools();
      toast(message);
    },
  });
  return session;
}
async function refreshJetUSB(session) {
  const devices = await session.rpc("getUsbDevices");
  if (devices && session === call) {
    jetUSB = devices;
    renderTools();
  }
  return devices;
}
const jetPort = {speaker:"audio",mic:"microphone",camera:"camera"};
const portNames = {audio:"Audio",microphone:"Micrófono",camera:"Cámara",mass_storage:"Disco virtual",
  relative_mouse:"Ratón relativo",absolute_mouse:"Ratón absoluto",keyboard:"Teclado",serial_console:"Consola serie"};
async function changeJetUSB(key, enabled) {
  const session = call;
  const current = await refreshJetUSB(session);
  if (session !== call || typeof current?.[key] !== "boolean") throw Error("Este firmware no anuncia ese periférico.");
  if (current[key] === enabled) return true;
  if (!enabled && key === "mass_storage" && (await session.rpc("getVirtualMediaState"))?.mode)
    throw Error("Expulsa la imagen antes de desactivar el disco.");
  const devices = { ...current, [key]: enabled };
  const check = await session.rpc("checkUsbDevices", {devices, keep:[key]});
  if (!check?.fits) {
    const suggestion = check?.fixes?.[0]?.map(change => (change.enabled ? "activar " : "desactivar ") +
      (portNames[change.device] || change.device)).join(" y ");
    throw Error(suggestion ? "En Configuración USB prueba a " + suggestion + "." :
      "Sin recursos USB. Revisa los periféricos en Más → Configuración USB.");
  }
  if (session !== call || !await ask((enabled ? "Activar " : "Desactivar ") + portNames[key],
      "JetKVM volverá a conectar todos los dispositivos USB. Expulsa los discos en el equipo remoto antes de continuar.",
      "Cambiar USB") || session !== call) return false;
  const latest = await session.rpc("getUsbDevices");
  if (Object.keys(latest).length !== Object.keys(current).length || Object.keys(current).some(k => latest[k] !== current[k]))
    throw Error("Ha cambiado la configuración USB. Vuelve a intentarlo.");
  await session.rpc("setUsbDevices", {devices});
  const result = await refreshJetUSB(session);
  if (result?.[key] !== enabled) throw Error("JetKVM no confirmó el cambio USB.");
  return session === call;
}
async function jetDevices() {
  sheet("Periféricos USB", "ports");
  if (previewOnly()) return;
  const visible = currentPanel(), session = call;
  const devices = await refreshJetUSB(session);
  if (!visible()) return;
  p("Desactiva primero la captura o el audio en uso. Los cambios afectan también a otras sesiones.");
  for (const [key,label] of Object.entries(portNames)) {
    if (typeof devices[key] !== "boolean") continue;
    if (["absolute_mouse","keyboard","serial_console"].includes(key)) continue;
    row("usb", label, devices[key] ? "Activado" : "Desactivado", async () => {
      if (usbBusy || Object.keys(jetPort).some(k => jetPort[k] === key && want[k]))
        throw Error("El dispositivo está en uso.");
      if (await changeJetUSB(key,!devices[key])) jetDevices();
    },devices[key]);
  }
  row("external", "Otros periféricos", "Teclado, ratón y consola serie", localConsole);
}
async function jetDiagnostics() {
  sheet("Diagnóstico", "diag");
  const visible = currentPanel();
  p(profiles[profileKey()]?.host + " · " + (hid.status() === "ready" ? "Controles conectados" : "Sin controles"));
  const signal = el("div", "Midiendo WebRTC…", "badge");
  signal.id = "signal";
  section.append(signal);
  measure();
  const [version,v,ext,usb] = await Promise.all(["getLocalVersion","getVideoState","getActiveExtension","getUSBState"].map(m => optional(rpc(m))));
  if (!visible()) return;
  heading("JetKVM");
  p("Aplicación " + (version?.appVersion || "—") + " · Sistema " + (version?.systemVersion || "—"));
  if (v?.width) p(v.width + " × " + v.height + (v.fps ? " · " + v.fps + " fps" : ""));
  if (v?.error) p(v.error);
  p("USB · " + (usb || jetEvents.usbState || "sin datos") + " · Extensión · " + (ext || "ninguna"));
  if (jetUSB) p(Object.entries(portNames).filter(([k]) => jetUSB[k]).map(([,v])=>v).join(" · "));
  row("reload", "Actualizar", "", jetDiagnostics);
  row("external","Consola local","Estado de red y registros",localConsole);
}
async function powerPanel() {
  sheet("Encendido", "power");
  if (previewOnly()) return;
  const visible = currentPanel();
  heading("Wake-on-LAN");
  const field = inputBox("00:11:22:33:44:55",17);
  const wake = (target,broadcastIP) => {
    const mac = target.trim().toUpperCase().replace(/-/g,":");
    if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac)) throw Error("Comprueba la dirección MAC.");
    return confirmed("Despertar equipo", "Se enviará un paquete a " + mac + " desde el KVM.", () =>
      jet() ? rpc("sendWOLMagicPacket", { macAddress: mac, ...(broadcastIP ? {broadcastIP} : {}) }) : gl("wake",{mac}), "Enviar");
  };
  section.append(btn("Despertar por red", () => wake(field.value), "secondary", "lan"));
  const [list, ext, finger] = await Promise.all(jet() ?
    [optional(rpc("getWakeOnLanDevices")), optional(rpc("getActiveExtension")), null] :
    [optional(gl("wol")), null, optional(gl("finger"))]);
  if (!visible()) return;
  const devices = jet() ? list : list?.devices;
  if (Array.isArray(devices)) for (const device of devices) {
    const mac = device?.macAddress || device?.mac;
    if (typeof mac === "string") row("lan",device.name || mac,device.name ? mac : "",() => wake(mac,device.broadcastIP));
  }
  if (jet()) {
    exclusive("Suspensión", "jet", "Solicita la reactivación por USB si el equipo y el firmware la admiten.");
    row("power", "Despertar por USB", "", () => confirmed("Reactivar equipo", "Se enviará una señal de reactivación por USB.", () => rpc("wakeHost")));
  }
  if (finger?.exist === true) {
    exclusive("Pulsador", "gl", "Requiere el accesorio Fingerbot conectado y colocado sobre el botón de encendido.");
    row("pointer","Pulsar Fingerbot","Pulsación de medio segundo", () => confirmed("Activar Fingerbot","Comprueba su posición. Podrías apagar el equipo.",()=>gl("fingerClick")));
  }
  if (ext === "dc-power") {
    const dc = await optional(rpc("getDCPowerState"));
    if (!visible() || typeof dc?.isOn !== "boolean") return;
    exclusive("Alimentación DC","jet","Necesita el accesorio DC Power conectado al equipo.");
    p([dc.voltage != null ? dc.voltage+" V" : "",dc.power != null ? dc.power+" W" : ""].filter(Boolean).join(" · "));
    row("power", dc.isOn ? "Cortar corriente" : "Dar corriente", "", () =>
      confirmed("Alimentación DC", dc.isOn ? "Se cortará la corriente inmediatamente. Puedes perder datos." : "Se alimentará el equipo conectado.", () => rpc("setDCPowerState",{enabled:!dc.isOn})));
    return;
  }
  const state = jet() ? ext === "atx-power" && await optional(rpc("getATXState")) : await optional(gl("atx"));
  if (!visible()) return;
  if (!(jet() ? state : state?.enabled)) {
    p("No se ha detectado un controlador ATX disponible.");
    return;
  }
  const power = jet() ? state.power : state.leds?.power;
  heading("ATX" + (typeof power === "boolean" ? power ? " · LED encendido" : " · LED apagado" : ""));
  for (const [name,button,action] of [["Pulsación corta","power","power-short"],["Pulsación larga","power_long","power-long"],["Reinicio físico","reset","reset"]]) {
    row("power",name,"",()=>confirmed(name,"La acción se ejecutará en el equipo conectado al módulo ATX. Puedes perder el trabajo sin guardar.",()=>jet()?rpc("setATXPowerAction",{action}):gl("power",{button}), "Enviar"));
  }
}
async function videoPanel() {
  sheet("Vídeo y pantalla","video");
  if (previewOnly()) return;
  const visible = currentPanel();
  p("Los cambios se aplican en el KVM y pueden interrumpir otras sesiones.");
  const res = await Promise.all(jet() ?
    ["getStreamQualityFactor","getDisplayRotation","getBacklightSettings","getEDIDPresets","getEDID","getSupportedVideoCodecs","getVideoCodecPreference"].map(k=>optional(rpc(k))) :
    [optional(gl("stream")),optional(gl("params"))]);
  if (!visible()) return;
  if (!jet()) {
    const [stream,params] = res;
    if (stream?.params) {
      exclusive("Codificación H.264","gl","Elige la tasa de bits del vídeo remoto y el máximo de fotogramas por segundo. El firmware puede imponer límites inferiores.");
      const {desired_fps, h264_bitrate} = stream.params;
      const allowed = (k,v) => v >= (stream.limits?.[k]?.min || 0) && v <= (stream.limits?.[k]?.max || Infinity);
      const fps = choices([15,24,30,50,60].filter(n=>allowed("desired_fps",n)).map(n=>[n+" fps",n]),desired_fps,"Fotogramas por segundo");
      const rate = choices([500,1000,2000,4000,6000,8000,10000,12000,16000,20000].filter(n=>allowed("h264_bitrate",n)).map(n=>[n/1000+" Mb/s",n]),h264_bitrate,"Tasa de bits");
      section.append(btn("Aplicar calidad", () => confirmed("Calidad de vídeo", fps.value+" fps · "+rate.value+" kb/s", () => gl("video",{fps:+fps.value,kbps:+rate.value})), "secondary"));
    }
    if (typeof params?.privacy_enable === "boolean") {
      exclusive("Privacidad HDMI", "gl", "Afecta a la salida de monitor local en modelos con HDMI de paso. El usuario remoto seguirá viendo la imagen.");
      row("eye", params.privacy_enable ? "Mostrar monitor local" : "Ocultar monitor local", "Salida HDMI del Comet", () =>
        confirmed("Monitor local", params.privacy_enable ? "Volverá a verse el escritorio en el monitor conectado." : "El monitor conectado al Comet dejará de mostrar la imagen.", () => gl("privacy", {value:!params.privacy_enable})));
    }
    row("reload","Reiniciar transmisión","Reinicia el vídeo en el Comet",()=>confirmed("Reiniciar vídeo","Se interrumpirán los flujos del Comet.",()=>gl("resetVideo")));
  } else {
    const [quality,display,light,presets,edid,codecs,codec] = res;
    if (Number.isFinite(quality)) {
      const factor = choices([["Alta",1],["Media",0.5],["Baja",0.1]],quality,"Calidad de imagen");
      section.append(btn("Aplicar calidad",()=>confirmed("Calidad de vídeo",factor.selectedOptions[0].text,()=>rpc("setStreamQualityFactor",{factor:+factor.value})), "secondary"));
    }
    if (Array.isArray(codecs) && codecs.includes("h264")) {
      const list = choices([["Automático","auto"],...codecs.filter(k=>["h264","h265"].includes(k)).map(k=>[k.toUpperCase(),k])],codec,"Códec remoto");
      row("monitor","Cambiar códec","H.264 ofrece mayor compatibilidad",()=>confirmed("Cambiar códec","Comprueba que el cliente admite " + list.value + ". Podrías perder la imagen.",()=>rpc("setVideoCodecPreference",{codec:list.value})));
    }
    if (display?.rotation || light) exclusive("Pantalla del JetKVM","jet","Cambia la pantalla integrada en la carcasa del KVM. La imagen HDMI permanece igual.");
    if (display?.rotation) row("switch","Girar pantalla 180°",display.rotation === "270" ? "Normal" : "Invertida",()=>confirmed("Girar pantalla","Se girará la pantalla del JetKVM.",()=>rpc("setDisplayRotation",{params:{rotation:display.rotation === "270" ? "90" : "270"}})));
    if (light) {
      const level = choices([["Brillo bajo",10],["Brillo medio",35],["Brillo alto",64],["Pantalla apagada",0]],light.max_brightness,"Brillo");
      section.append(btn("Cambiar brillo",()=>confirmed("Pantalla del JetKVM",level.selectedOptions[0].text,()=>rpc("setBacklightSettings",{params:{...light,max_brightness:+level.value}})), "secondary"));
    }
    if (Array.isArray(presets) && presets.length) {
      exclusive("Identificación HDMI","jet","Un perfil EDID indica al equipo qué resoluciones admite el monitor virtual. Cielo solo ofrece perfiles del dispositivo.");
      for (const item of presets) if (item && typeof item.edid === "string" && /^[a-fA-F0-9]{256,2048}$/.test(item.edid))
        row("monitor", item.name || "EDID", "", () => confirmed("Cambiar EDID","Se renegociará HDMI y puede que cambie la resolución o pierdas la imagen.",()=>rpc("setEDID",{edid:item.edid})), item.edid === edid);
    }
  }
  row("external", "Más ajustes de vídeo", "Abrir la consola local", localConsole);
}

let uploadView = null;
async function jetStorage() {
  sheet("USB virtual", "jet-storage");
  const visible = currentPanel();
  if (previewOnly()) return;
  if (uploadView) {
    section.append(uploadView);
    return;
  }
  if (jetUSB?.mass_storage === false) {
    p("El almacenamiento USB está desactivado.");
    row("usb","Activar disco virtual","Reconectar dispositivos USB",async () => {
      if (await changeJetUSB("mass_storage",true)) await jetStorage();
    });
    return;
  }
  const label = el("p", "Consultando las imágenes del JetKVM…");
  section.append(label);
  let media, storage, list;
  try {
    [media,storage,list] = await Promise.all([rpc("getVirtualMediaState"), optional(rpc("getStorageSpace")),optional(rpc("listStorageFiles"))]);
  } catch (e) {
    if (visible()) label.textContent = e.message;
    return;
  }
  if (!visible()) return;
  label.textContent = storage ? size(storage.bytesFree) + " disponibles en JetKVM" : "Imágenes de JetKVM";
  if (media?.mode) {
    note(media.mode === "CDROM" ? "CD/DVD conectado" : "Disco conectado",media.filename || "Imagen remota");
    section.append(btn("Desconectar",async () => {
      if (await confirmed("Expulsa la unidad primero", "Expulsa la unidad en el equipo remoto para evitar pérdidas de datos.",()=>rpc("unmountImage"),"Ya la he expulsado")) await jetStorage();
    },"secondary"));
    return;
  }
  const picker = el("input");
  picker.type = "file";
  picker.hidden = true;
  picker.onchange = async () => {
    const file = picker.files?.[0];
    if (!visible() || usbBusy || !file) return;
    if (list?.files?.some(s => s.filename === file.name)) return toast("Ya hay una imagen con ese nombre.");
    const partial = list?.files?.find(s => s.filename === file.name + ".incomplete");
    const remaining = file.size - (partial?.size || 0);
    if (remaining > storage?.bytesFree) return toast("No hay suficiente espacio en el JetKVM.");
    const session = call;
    if (!await ask("Subir imagen", "Si hay una transferencia parcial con este nombre y tamaño, JetKVM puede reanudarla. Comprueba que sea exactamente el mismo archivo.", "Subir", file.name+" · "+size(file.size)) || session !== call) return;
    usbBusy = true;
    uploadView = el("div");
    const progress = el("progress"), label = el("p", file.name);
    progress.max = file.size;
    uploadView.append(label, progress, btn("Cancelar subida", () => session.cancelUpload(), "secondary"));
    try {
      await jetStorage();
      await session.upload(file,(sent,total) => {
        progress.value = sent;
        label.textContent = "Subiendo · " + Math.floor(sent * 100 / total) + " %";
      });
      toast("Imagen disponible en JetKVM.");
    } catch (e) { toast(e.message); }
    finally {
      uploadView = null;
      usbBusy = false;
      if (call === session && activeView === "jet-storage") await jetStorage();
    }
  };
  section.append(picker, btn("Subir imagen",() => {picker.value="";picker.click();}, "secondary","upload"));
  if (list?.files?.length) heading("Imágenes disponibles");
  for (const item of list?.files || []) {
    const {filename, size: bytes} = item;
    if (typeof filename !== "string" || !filename) continue;
    if (filename.endsWith(".incomplete")) {
      note(filename.slice(0, -11), "Subida parcial · " + size(bytes) + ". Selecciona el mismo archivo para reanudar.");
      continue;
    }
    row("usb", filename, size(bytes), () => {
      sheet("Montar imagen");
      p(filename);
      for (const [mode,title] of [["CDROM","CD/DVD"],["Disk","Disco USB"]]) {
        row("usb",title,mode === "CDROM" ? "Imagen ISO" : "Imagen de disco",async () => {
          if (await confirmed("Conectar " + title, "El equipo remoto verá " + filename + " como una unidad USB.",async () => {
            if ((await rpc("getVirtualMediaState"))?.mode) throw Error("Ya hay una imagen conectada.");
            await rpc("mountWithStorage",{filename,mode});
          },"Montar")) await jetStorage();
        });
      }
    });
  }
  if (!list?.files) p("No se ha podido consultar la lista de imágenes.");
  row("external", "Administrar imágenes", "Abrir la consola local", localConsole);
}

// The small trackpad is separate from the normal touchscreen. It sends
// motion deltas directly, so reaching the edge never requires cursor warping.
function closeTrack() {
  $("track").hidden = true;
  $("track").replaceChildren();
}
async function openTrack() {
  if (!demo && (!actual.video || hid.status() !== "ready")) throw Error("Espera a que haya imagen y control.");
  if (jet() && !demo && jetUSB?.relative_mouse === false) {
    if (!await changeJetUSB("relative_mouse", true)) return;
  }
  dismiss();
  keyboard(false);
  const track = $("track"), zone = el("div","Desliza para mover","trackArea");
  const close = btn("", closeTrack, "round", "x");
  close.setAttribute("aria-label","Cerrar panel de ratón");
  let finger;
  const ready = () => online && !activeView && !track.hidden && actual.video && hid.status() === "ready";
  const click = key => {
    if (!ready()) return;
    if (jet() && !demo) hid.relative(0,0);
    hid.button(key,true);
    hid.button(key,false);
  };
  zone.oncontextmenu = e => e.preventDefault();
  zone.onpointerdown = e => {
    if (!ready() || finger) return;
    zone.setPointerCapture(e.pointerId);
    finger = {id:e.pointerId,x:e.clientX,y:e.clientY,distance:0,button:e.button};
  };
  zone.onpointermove = e => {
    if (!ready() || finger?.id !== e.pointerId) return;
    const dx = Math.round(e.clientX-finger.x), dy = Math.round(e.clientY-finger.y);
    finger.x += dx; finger.y += dy; finger.distance += Math.abs(dx)+Math.abs(dy);
    if (demo) $("lastKey").textContent = "Δ " + dx + " · " + dy;
    else hid.relative(dx,dy);
  };
  zone.onpointerup = e => {
    if (finger?.id !== e.pointerId) return;
    if (finger.distance < 4) click(finger.button === 2 ? "right" : "left");
    finger = null;
  };
  zone.onpointercancel = zone.onlostpointercapture = () => { finger = null; };
  track.replaceChildren(zone, btn("Izq.", () => click("left"), "chip"), btn("Der.", () => click("right"), "chip"),close);
  track.hidden = false;
  if (!demo && !jet()) toast("El Comet debe tener activado el modo relativo.");
  sync();
}
