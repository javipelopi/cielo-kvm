"use strict";
// The same EDID editor is used by both devices. Only send complete, checked blocks.
function readEDID(value) {
  const hex = typeof value === "string" ? value.replace(/\s/g,"").toUpperCase() : "";
  if (!/^[0-9A-F]+$/.test(hex) || ![256,512].includes(hex.length))
    throw Error("Se necesitan 128 o 256 bytes en hexadecimal.");
  if (!hex.startsWith("00FFFFFFFFFFFF00")) throw Error("La cabecera EDID no es válida.");
  const bytes = Uint8Array.from(hex.match(/../g), x=>parseInt(x,16));
  if (bytes[126] !== bytes.length/128 - 1) throw Error("El número de extensiones no coincide con el archivo.");
  for (let i=0;i<bytes.length;i+=128)
    if (bytes.slice(i,i+128).reduce((sum,n)=>sum+n,0)%256)
      throw Error("Suma de comprobación incorrecta en el bloque " + (i/128+1) + ".");
  let title = "";
  for (let i=54; i<=108; i+=18)
    if (bytes[i]===0 && bytes[i+1]===0 && bytes[i+2]===0 && bytes[i+3]===252)
      title = String.fromCharCode(...bytes.slice(i+5,i+18)).replace(/[^ -~]/g,"").trim();
  const w = bytes[56] + ((bytes[58] & 240)<<4), h = bytes[59] + ((bytes[61] & 240)<<4);
  const resolution = (bytes[54] || bytes[55]) && w && h ? w + " × " + h : "";
  const summary = [title, resolution, bytes.length+" bytes"].filter(Boolean).join(" · ");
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
  if (old?.hex === target) return toast("Ese perfil ya está activo.");
  const warning = "Se renegociará la señal HDMI. Puedes perder la imagen. Ten a mano otra vía de acceso. " +
    (old ? "Se guardará una copia local del perfil anterior." : "No hay un perfil anterior legible para recuperar.") +
    (!jet() && target.length===256 ? " Comet añadirá una extensión a los 128 bytes." : "");
  if (!await ask("Cambiar EDID", warning, "Aplicar EDID",target ? readEDID(target).summary : "Perfil de fábrica") || id!==epoch) return;
  changingEDID=true;
  try {
    const latest=await currentEDID();
    if (id!==epoch) return;
    if (latest!==current) throw Error("El EDID ha cambiado en otra sesión. Vuelve a abrir el editor.");
    if (old) save(key,old.hex);
    if (jet()) await rpc("setEDID",{edid:target});
    else await gl("setEdid",{edid:target});
    if (id!==epoch) return;
    const actual=await optional(currentEDID());
    if (id!==epoch) return;
    toast(target && validEDID(actual)?.hex === target ? "EDID confirmado por el KVM." :
      "Solicitud aceptada. Comprueba la señal HDMI y el perfil actual.");
  } finally { changingEDID=false; }
}
async function edidPanel() {
  sheet("EDID del monitor","edid");
  if (previewOnly()) return;
  const visible = currentPanel();
  p("Leyendo los perfiles HDMI…");
  const [current, presets] = await Promise.all([optional(currentEDID()),
    optional(jet() ? rpc("getEDIDPresets") : gl("edidList").then(r=>r.entries))]);
  if (!visible()) return;
  section.replaceChildren();
  if (typeof current !== "string") {
    note("No se ha podido leer el EDID","Cielo necesita leer el estado actual antes de escribir. Comprueba el firmware y los permisos.");
    row("reload","Volver a intentar","",edidPanel);
    row("external","Consola local","Ajustes de pantalla",localConsole);
    return;
  }
  const active = validEDID(current), previous = validEDID(get(editorKey(),""));
  note("Perfil actual",active?.summary || (current ? "El perfil devuelto no se puede validar." : "El equipo no informa de un EDID personalizado."));
  if (active) row("download","Guardar EDID actual","Archivo binario .bin",()=>exportBlob(new Blob([active.bytes]),"bin"));
  if (previous && previous.hex !== active?.hex)
    row("reload","Recuperar perfil anterior",previous.summary,()=>applyEDID(previous.hex,current));
  if (jet()) row("reload","Restaurar EDID de fábrica","Predeterminado de JetKVM",()=>applyEDID(null,current));
  heading("Perfil personalizado");
  const picker=el("input"), edit=el("textarea",null,"toolInput");
  picker.type="file"; picker.hidden=true; picker.accept=".bin,.edid,.txt";
  edit.placeholder="Pega aquí el EDID hexadecimal";
  edit.setAttribute("aria-label","EDID hexadecimal");
  edit.spellcheck=false; edit.rows=4; edit.maxLength=4096; edit.id="edidHex";
  const status=el("p"), apply=btn("Aplicar perfil personalizado",()=>applyEDID(edit.value,current),"primary");
  status.setAttribute("role","status");
  edit.oninput=()=>{
    apply.disabled=true;
    try {
      const parsed=readEDID(edit.value);
      status.textContent=parsed.summary+" · Verificado";
      apply.disabled=parsed.hex===active?.hex;
    } catch (error) { status.textContent=edit.value ? error.message : "Admite 128 o 256 bytes."; }
  };
  picker.onchange=async ()=>{
    const file=picker.files[0];
    if (!file) return;
    edit.value="";
    edit.oninput();
    try {
      if (file.size>4096) throw Error("El archivo es demasiado grande para un EDID.");
      const parsed=parseEDIDFile(await file.arrayBuffer());
      if (!visible()) return;
      edit.value=parsed.hex; edit.oninput();
    } catch (error) { status.textContent=error.message; }
  };
  section.append(picker,btn("Importar .bin, .edid o .txt",()=>{picker.value="";picker.click();},"secondary","upload"));
  if (active) row("edit","Editar el actual","Cargar el hexadecimal en el editor",()=>{edit.value=active.hex;edit.oninput();edit.focus();});
  section.append(edit,status,apply);
  edit.oninput();
  const list=edidPresets(presets);
  if (list.length) heading("Perfiles del KVM");
  for (const item of list)
    row("monitor",item.label || "EDID", item.summary,()=>applyEDID(item.hex,current),item.hex===active?.hex);
  row("external","Consola local","Más opciones de pantalla",localConsole);
}
if (typeof module !== "undefined") module.exports={readEDID,edidHex,parseEDIDFile,edidPresets};
