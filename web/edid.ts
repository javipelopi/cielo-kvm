"use strict";
interface Edid {
  hex: string;
  bytes: Uint8Array<ArrayBuffer>;
  summary: string;
}
interface EdidPreset extends Edid {
  label: string;
}

// Import and generation share the Rust decoder. Keep error strings in the
// renderer so the language can change while the editor is open.
function readEDID(value: unknown): Edid {
  const tr = globalThis.tr || ((text: string, ...args: unknown[]) =>
    text.replace(/\{(\d+)\}/g, (_, i) => String(args[i])));
  const core: CieloExports = typeof module === "undefined" ? CieloCore : require("./core.js");
  const invalid = () => Error(tr("Se necesitan 128 o 256 bytes en hexadecimal."));
  const hex = typeof value === "string" ? value.replace(/\s/g,"") : "";
  if (hex.length!==256 && hex.length!==512) throw invalid();
  const input = core.buffer();
  for (let i=0; i<hex.length; i++) {
    const code = hex.charCodeAt(i);
    if (code > 127) throw invalid();
    input[i] = code;
  }
  const length = core.display_decode(hex.length);
  switch (length) {
    case -2: throw Error(tr("La cabecera EDID no es válida."));
    case -3: throw Error(tr("El número de extensiones no coincide con el archivo."));
    case -4:
    case -5: throw Error(tr("Suma de comprobación incorrecta en el bloque {0}.", -length-3));
    case 128:
    case 256: break;
    default: throw invalid();
  }
  // Reacquire the shared view after the call. Never expose the WebAssembly
  // scratch area to an asynchronous file writer or keep it between sessions.
  const output = core.buffer();
  const bytes = output.slice(0,length);
  const meta = new DataView(output.buffer,output.byteOffset+length,17);
  const w = meta.getUint16(0,true), h = meta.getUint16(2,true);
  const title = String.fromCharCode(...output.subarray(length+4,length+17)).replace(/[^ -~]/g,"").trim();
  const resolution = w && h ? w + " × " + h : "";
  const summary = [title, resolution, tr("{0} bytes", length)].filter(Boolean).join(" · ");
  return {hex:hex.toUpperCase(),bytes,summary};
}
const edidHex = (bytes: Uint8Array): string =>
  Array.from(bytes, b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();

function parseEDIDFile(buffer: ArrayBuffer): Edid {
  const bytes = new Uint8Array(buffer);
  return readEDID(bytes[0] === 0 ? edidHex(bytes) : new TextDecoder().decode(bytes));
}

function validEDID(value: unknown): Edid | null {
  try {return readEDID(value);} catch {return null;}
}

function edidPresets(raw: unknown): EdidPreset[] {
  const results = new Map<string,EdidPreset>();
  function collect(data: unknown,label="",depth=0) {
    if (depth>4 || results.size>=80 || !data) return;
    if (typeof data === "string") {
      const parsed = validEDID(data);
      if (parsed && !results.has(parsed.hex)) results.set(parsed.hex, {label, ...parsed});
    } else if (Array.isArray(data)) {
      data.slice(0,100).forEach(d=>collect(d,label,depth+1));
    } else if (typeof data === "object") {
      const record = data as Record<string,unknown>;
      const name = [record.name,record.title,record.label,record.model,record.resolution]
        .filter(v=>typeof v === "string").join(" ");
      for (const [key,value] of Object.entries(record).slice(0,100)) collect(value, name || label || key, depth+1);
    }
  }
  collect(raw);
  return [...results.values()];
}
const currentEDID = async () => jet() ? rpc("getEDID") : (await gl("edid")).edid;
function editorKey(): string { return "edid."+provider+"."+addressKey(profiles[profileKey()].host); }
let changingEDID = false;
async function applyEDID(candidate: string | null, current: string) {
  if (changingEDID || !online || demo) return;
  const id=epoch, key=editorKey();
  if (!DeviceSupport.check("edid.edit") || (candidate===null && !DeviceSupport.check("edid.factory"))) return;
  const target = candidate === null ? "" : readEDID(candidate).hex;
  const old = validEDID(current);
  if (old?.hex === target) return toast(tr("Ese perfil ya está activo."));
  const customMode = target && CieloDisplays.profiles(provider).some(m =>
    m.experimental && edidHex(CieloDisplays.encode(m)) === target);
  const warning = (customMode ? tr("Experimental. El equipo o el KVM podrían rechazar esta señal.") + " " : "") + tr("El equipo y el KVM volverán a negociar la señal HDMI. Podrías perder la imagen. Asegúrate de tener otra forma de acceder al equipo.") + " " +
    (old ? tr("Cielo guardará una copia del perfil anterior en este dispositivo.") : tr("No hay ninguna copia legible del perfil anterior para restaurar.")) +
    (!jet() && target.length===256 ? " " + tr("El Comet añadirá un bloque de extensión al perfil de 128 bytes.") : "");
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
    toast(target && validEDID(actual)?.hex === target ? tr("El KVM ha confirmado el EDID.") :
      tr("Solicitud aceptada. Comprueba la señal HDMI y el perfil actual."));
  } finally { changingEDID=false; }
}
function clientPixels(): DisplaySize | null {
  // Android can expose the current output mode even in a small DeX window.
  try {
    const pixels = JSON.parse(window.CieloNative?.displayPixels?.() || "null");
    if (pixels) {
      const size = CieloDisplays.dimensions(pixels.width, pixels.height);
      if (size) return size;
    }
  } catch (_) {}
  return CieloDisplays.dimensions(screen.width, screen.height, window.devicePixelRatio || 1);
}
function displayChooser(edit: HTMLTextAreaElement, visible: () => boolean) {
  const modes = CieloDisplays.profiles(provider);
  const size = (m: DisplaySize) => m.width + " × " + m.height;
  const label = (m: DisplayMode) => size(m) + " · " + m.hz + " Hz";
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
    if (!selected) return;
    edit.value = edidHex(CieloDisplays.encode(selected));
    edit.dispatchEvent(new Event("input"));
    edit.scrollIntoView({block:"center"});
  },"secondary","edit");
  load.id = "edidLoad";
  box.append(sizes,monitor,timing,info,risk,better);
  section.append(choices,box,load);
  if (targetOS === "mac")
    p(tr("En el Mac, abre Ajustes del Sistema → Pantallas y elige la pantalla del KVM. El EDID sugiere un modo HDMI, pero macOS decide qué resolución usar y si ofrece HiDPI."));
  let selected: DisplayMode | null = null, last: string | undefined;
  function render() {
    if (!visible()) return;
    const display = clientPixels(), video = $("remote") as HTMLVideoElement;
    const state = [display?.width,display?.height,video.videoWidth,video.videoHeight,choices.value].join("/");
    if (state === last) return;
    last = state;
    const m = selected = modes.find(item => item.id === choices.value) || CieloDisplays.best(modes,display);
    if (!m) return;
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
    optional(jet() ? rpc("getEDIDPresets") : gl("edidList").then((r: {entries: unknown})=>r.entries))]);
  if (!visible()) return;
  section.replaceChildren();
  if (typeof current !== "string") {
    note(tr("No se ha podido leer el EDID"),tr("Para cambiar el EDID, Cielo necesita leer primero el perfil actual. Comprueba el firmware y los permisos."));
    row("reload",tr("Volver a intentar"),"",edidPanel);
    row("external",tr("Consola local"),tr("Ajustes de pantalla"),localConsole);
    return;
  }
  const active = validEDID(current), previous = validEDID(get(editorKey(),""));
  note(tr("Perfil actual"),active?.summary || (current ? tr("Cielo no pudo validar el perfil que envió el KVM.") : tr("El KVM no indica que tenga un EDID personalizado.")));
  if (active && DeviceSupport.check("edid.export")) row("download",tr("Guardar EDID actual"),tr("Archivo binario .bin"),()=>exportBlob(new Blob([active.bytes]),"bin"));
  if (previous && previous.hex !== active?.hex && DeviceSupport.check("edid.restore"))
    row("reload",tr("Recuperar perfil anterior"),previous.summary,()=>applyEDID(previous.hex,current));
  if (DeviceSupport.check("edid.factory")) row("reload",tr("Restaurar EDID de fábrica"),tr("Predeterminado de JetKVM"),()=>applyEDID(null,current));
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
    } catch (error) { status.textContent=edit.value ? (error instanceof Error ? error.message : String(error)) : tr("Admite 128 o 256 bytes."); }
  };
  picker.onchange=async ()=>{
    const file=picker.files?.[0];
    if (!file) return;
    edit.value="";
    edit.dispatchEvent(new Event("input"));
    try {
      if (file.size>4096) throw Error(tr("El archivo es demasiado grande para un EDID."));
      const parsed=parseEDIDFile(await file.arrayBuffer());
      if (!visible()) return;
      edit.value=parsed.hex; edit.dispatchEvent(new Event("input"));
    } catch (error) { status.textContent=(error instanceof Error ? error.message : String(error)); }
  };
  displayChooser(edit,visible);
  heading(tr("Perfil personalizado"));
  section.append(picker,btn(tr("Importar .bin, .edid o .txt"),()=>{picker.value="";picker.click();},"secondary","upload"));
  if (active) row("edit",tr("Editar el actual"),tr("Abrir los datos hexadecimales en el editor"),()=>{edit.value=active.hex;edit.dispatchEvent(new Event("input"));edit.focus();});
  section.append(edit,status,apply);
  edit.dispatchEvent(new Event("input"));
  const list=edidPresets(presets);
  if (list.length) heading(tr("Perfiles del KVM"));
  for (const item of list)
    row("monitor",item.label || "EDID", item.summary,()=>applyEDID(item.hex,current),item.hex===active?.hex);
  row("external",tr("Consola local"),tr("Más opciones de pantalla"),localConsole);
}
if (typeof module !== "undefined") module.exports={readEDID,edidHex,parseEDIDFile,edidPresets};
