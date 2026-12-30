"use strict";
// The same EDID editor is used by both devices. Only send complete, checked blocks.
function readEDID(value) {
  const tr = globalThis.tr || ((text, ...args) => text.replace(/\{(\d+)\}/g, (_, i) => args[i]));
  const hex = typeof value === "string" ? value.replace(/\s/g,"").toUpperCase() : "";
  if (!/^[0-9A-F]+$/.test(hex) || ![256,512].includes(hex.length))
    throw Error(tr("Se necesitan 128 o 256 bytes en hexadecimal."));
  if (!hex.startsWith("00FFFFFFFFFFFF00")) throw Error(tr("La cabecera EDID no es válida."));
  const bytes = Uint8Array.from(hex.match(/../g), x=>parseInt(x,16));
  if (bytes[126] !== bytes.length/128 - 1) throw Error(tr("El número de extensiones no coincide con el archivo."));
  for (let i=0;i<bytes.length;i+=128)
    if (bytes.slice(i,i+128).reduce((sum,n)=>sum+n,0)%256)
      throw Error(tr("Suma de comprobación incorrecta en el bloque {0}.", i/128 + 1));
  let title = "";
  for (let i=54; i<=108; i+=18)
    if (bytes[i]===0 && bytes[i+1]===0 && bytes[i+2]===0 && bytes[i+3]===252)
      title = String.fromCharCode(...bytes.slice(i+5,i+18)).replace(/[^ -~]/g,"").trim();
  const w = bytes[56] + ((bytes[58] & 240)<<4), h = bytes[59] + ((bytes[61] & 240)<<4);
  const resolution = (bytes[54] || bytes[55]) && w && h ? w + " × " + h : "";
  const summary = [title, resolution, tr("{0} bytes", bytes.length)].filter(Boolean).join(" · ");
  return {hex,bytes,summary};
}
const edidHex = bytes => Array.from(bytes, b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();
function parseEDIDFile(buffer) {
  const bytes = new Uint8Array(buffer);
  return readEDID(bytes[0] === 0 ? edidHex(bytes) : new TextDecoder().decode(bytes));
}
function validEDID(value) {
  try {return readEDID(value);} catch {return null;}
}
function edidPresets(raw) {
  const results = new Map();
  function collect(data,label="",depth=0) {
    if (depth>4 || results.size>=80 || !data) return;
    if (typeof data === "string") {
      const parsed = validEDID(data);
      if (parsed && !results.has(parsed.hex)) results.set(parsed.hex, {label, ...parsed});
    } else if (Array.isArray(data)) {
      data.slice(0,100).forEach(d=>collect(d,label,depth+1));
    } else if (typeof data === "object") {
      const name = [data.name,data.title,data.label,data.model,data.resolution].filter(v=>typeof v === "string").join(" ");
      for (const [key,value] of Object.entries(data).slice(0,100))
        collect(value, name || label || key, depth+1);
    }
  }
  collect(raw);
  return [...results.values()];
}
const currentEDID = async () => jet() ? rpc("getEDID") : (await gl("edid")).edid;
function editorKey() { return "edid."+provider+"."+addressKey(profiles[profileKey()].host); }
let changingEDID = false;
async function applyEDID(candidate, current) {
  if (changingEDID || !online || demo) return;
  const id=epoch, key=editorKey();
  const target = candidate === null && jet() ? "" : readEDID(candidate).hex;
  const old = validEDID(current);
  if (old?.hex === target) return toast(tr("Ese perfil ya está activo."));
  const customMode = target && CieloDisplays.profiles(provider).some(m =>
    m.experimental && edidHex(CieloDisplays.encode(m)) === target);
  const warning = (customMode ? tr("Experimental. El equipo o el KVM podrían rechazar esta señal.") + " " : "") + tr("Se renegociará la señal HDMI. Puedes perder la imagen. Ten a mano otra vía de acceso.") + " " +
    (old ? tr("Se guardará una copia local del perfil anterior.") : tr("No hay un perfil anterior legible para recuperar.")) +
    (!jet() && target.length===256 ? " " + tr("Comet añadirá una extensión a los 128 bytes.") : "");
  if (!await ask(tr("Cambiar EDID"), warning, tr("Aplicar EDID"),target ? readEDID(target).summary : tr("Perfil de fábrica")) || id!==epoch) return;
  changingEDID=true;
  try {
    const latest=await currentEDID();
    if (id!==epoch) return;
    if (latest!==current) throw Error(tr("El EDID ha cambiado en otra sesión. Vuelve a abrir el editor."));
    if (old) save(key,old.hex);
    if (jet()) await rpc("setEDID",{edid:target});
    else await gl("setEdid",{edid:target});
    if (id!==epoch) return;
    const actual=await optional(currentEDID());
    if (id!==epoch) return;
    toast(target && validEDID(actual)?.hex === target ? tr("EDID confirmado por el KVM.") :
      tr("Solicitud aceptada. Comprueba la señal HDMI y el perfil actual."));
  } finally { changingEDID=false; }
}
function clientPixels() {
  // Android can expose the current output mode even in a small DeX window.
  try {
    const pixels = JSON.parse(native?.displayPixels?.() || "null");
    if (pixels) {
      const size = CieloDisplays.dimensions(pixels.width, pixels.height);
      if (size) return size;
    }
  } catch (_) {}
  return CieloDisplays.dimensions(screen.width, screen.height, window.devicePixelRatio || 1);
}
function displayChooser(edit, visible) {
  const modes = CieloDisplays.profiles(provider);
  const size = m => m.width + " × " + m.height;
  const label = m => size(m) + " · " + m.hz + " Hz";
  const title = tr("Ajustar a mi pantalla");
  const experimental = tr("Experimental");
  heading(tr("Perfiles de Cielo"));
  const choices = el("select", null, "toolInput");
  choices.id = "edidChoices";
  choices.setAttribute("aria-label",tr("Perfiles de Cielo"));
  choices.add(new Option(title, "auto"));
  for (const risk of [false,true]) {
    const group = el("optgroup");
    group.label = risk ? experimental : tr("Estándar");
    for (const m of modes.filter(m => m.experimental === risk)) {
      const shape = m.width * 10 === m.height * 16 ? "16:10" :
        m.width * 9 === m.height * 16 ? "16:9" : m.width > 2 * m.height ? tr("Ultrapanorámica") : "Mac";
      group.append(new Option(label(m) + " · " + shape, m.id));
    }
    choices.append(group);
  }
  const box = el("div",null,"featureNote edidPreview");
  box.id = "edidMatch";
  box.setAttribute("aria-live","polite");
  const monitor = el("div",null,"edidMonitor");
  monitor.setAttribute("aria-hidden","true");
  const picture = el("div");
  monitor.append(picture);
  const sizes = el("p"), timing = el("b"), info = el("p"), risk = el("p",null,"edidRisk");
  const better = btn("", () => {
    choices.value = better.value;
    render();
  },"secondary");
  better.id = "edidAlternative";
  const load = btn(tr("Cargar en el editor"), () => {
    if (!visible()) return;
    render();
    edit.value = edidHex(CieloDisplays.encode(selected));
    edit.oninput();
    edit.scrollIntoView({block:"center"});
  },"secondary","edit");
  load.id = "edidLoad";
  box.append(sizes,monitor,timing,info,risk,better);
  section.append(choices,box,load);
  if (targetOS === "mac")
    p(tr("En el Mac, selecciona la pantalla del KVM en Ajustes del Sistema → Pantallas. El EDID propone un modo HDMI. macOS decide la resolución y si ofrece HiDPI."));
  let selected, last;
  function render() {
    if (!visible()) return;
    const display = clientPixels(), video = $("remote");
    const state = [display?.width,display?.height,video.videoWidth,video.videoHeight,choices.value].join("/");
    if (state === last) return;
    last = state;
    const m = selected = modes.find(item => item.id === choices.value) || CieloDisplays.best(modes,display);
    const local = display ? tr("Pantalla local ≈ {0}",size(display)) : tr("Tamaño de pantalla desconocido");
    sizes.textContent = video.videoWidth ? local + " · " + tr("Vídeo recibido {0}", video.videoWidth + " × " + video.videoHeight) : local;
    timing.textContent = label(m);
    risk.hidden = !m.experimental;
    risk.textContent = m.experimental ? tr("Experimental. El equipo o el KVM podrían rechazar esta señal.") : "";
    better.hidden = true;
    monitor.hidden = !display;
    info.textContent = "";
    if (!display) return;
    const {scale,fill,integer} = CieloDisplays.fit(m,display);
    monitor.style.aspectRatio = display.width + " / " + display.height;
    picture.style.width = (100 * m.width * scale / display.width) + "%";
    picture.style.height = (100 * m.height * scale / display.height) + "%";
    info.textContent = integer ? tr("Escala {0}× en pantalla completa",integer) :
      tr("Ocupa el {0} % de la pantalla sin estirar",Math.round(fill * 100));
    const extra = CieloDisplays.best(modes,display,true);
    if (choices.value === "auto" && extra) {
      const other = CieloDisplays.fit(extra,display);
      if (other.fill > fill + 0.005 || (other.integer && (!integer || other.integer < integer))) {
        better.hidden = false;
        better.value = extra.id;
        better.textContent = tr("Ver {0} · Experimental",size(extra));
      }
    }
  }
  choices.onchange = render;
  render();
  // A window can move to another display without changing its size.
  const watch = setInterval(() => {
    if (!visible() || !choices.isConnected) clearInterval(watch);
    else render();
  },1000);
}
async function edidPanel() {
  sheet(tr("EDID del monitor"),"edid");
  if (previewOnly()) return;
  const visible = currentPanel();
  p(tr("Leyendo los perfiles HDMI…"));
  const [current, presets] = await Promise.all([optional(currentEDID()),
    optional(jet() ? rpc("getEDIDPresets") : gl("edidList").then(r=>r.entries))]);
  if (!visible()) return;
  section.replaceChildren();
  if (typeof current !== "string") {
    note(tr("No se ha podido leer el EDID"),tr("Cielo necesita leer el estado actual antes de escribir. Comprueba el firmware y los permisos."));
    row("reload",tr("Volver a intentar"),"",edidPanel);
    row("external",tr("Consola local"),tr("Ajustes de pantalla"),localConsole);
    return;
  }
  const active = validEDID(current), previous = validEDID(get(editorKey(),""));
  note(tr("Perfil actual"),active?.summary || (current ? tr("El perfil devuelto no se puede validar.") : tr("El equipo no informa de un EDID personalizado.")));
  if (active) row("download",tr("Guardar EDID actual"),tr("Archivo binario .bin"),()=>exportBlob(new Blob([active.bytes]),"bin"));
  if (previous && previous.hex !== active?.hex)
    row("reload",tr("Recuperar perfil anterior"),previous.summary,()=>applyEDID(previous.hex,current));
  if (jet()) row("reload",tr("Restaurar EDID de fábrica"),tr("Predeterminado de JetKVM"),()=>applyEDID(null,current));
  const picker=el("input"), edit=el("textarea",null,"toolInput");
  picker.type="file"; picker.hidden=true; picker.accept=".bin,.edid,.txt";
  edit.placeholder=tr("Pega aquí el EDID hexadecimal");
  edit.setAttribute("aria-label",tr("EDID hexadecimal"));
  edit.spellcheck=false; edit.rows=4; edit.maxLength=4096; edit.id="edidHex";
  const status=el("p"), apply=btn(tr("Aplicar perfil personalizado"),()=>applyEDID(edit.value,current),"primary");
  status.setAttribute("role","status");
  edit.oninput=()=>{
    apply.disabled=true;
    try {
      const parsed=readEDID(edit.value);
      status.textContent=parsed.summary + " · " + tr("Verificado");
      apply.disabled=parsed.hex===active?.hex;
    } catch (error) { status.textContent=edit.value ? error.message : tr("Admite 128 o 256 bytes."); }
  };
  picker.onchange=async ()=>{
    const file=picker.files[0];
    if (!file) return;
    edit.value="";
    edit.oninput();
    try {
      if (file.size>4096) throw Error(tr("El archivo es demasiado grande para un EDID."));
      const parsed=parseEDIDFile(await file.arrayBuffer());
      if (!visible()) return;
      edit.value=parsed.hex; edit.oninput();
    } catch (error) { status.textContent=error.message; }
  };
  displayChooser(edit,visible);
  heading(tr("Perfil personalizado"));
  section.append(picker,btn(tr("Importar .bin, .edid o .txt"),()=>{picker.value="";picker.click();},"secondary","upload"));
  if (active) row("edit",tr("Editar el actual"),tr("Cargar el hexadecimal en el editor"),()=>{edit.value=active.hex;edit.oninput();edit.focus();});
  section.append(edit,status,apply);
  edit.oninput();
  const list=edidPresets(presets);
  if (list.length) heading(tr("Perfiles del KVM"));
  for (const item of list)
    row("monitor",item.label || "EDID", item.summary,()=>applyEDID(item.hex,current),item.hex===active?.hex);
  row("external",tr("Consola local"),tr("Más opciones de pantalla"),localConsole);
}
if (typeof module !== "undefined") module.exports={readEDID,edidHex,parseEDIDFile,edidPresets};
