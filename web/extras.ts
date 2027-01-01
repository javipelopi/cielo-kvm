"use strict";
function usbIdle() {
  if (usbBusy || want.mic || want.camera || want.speaker)
    throw Error(tr("Antes de cambiar los ajustes USB, detén las transferencias y apaga la cámara, el micrófono y el sonido."));
}
async function glDevices() {
  sheet(tr("Periféricos USB"),"ports");
  if (previewOnly()) return;
  const visible=currentPanel(), state=await request("otg");
  if (!visible()) return;
  otg=state;
  p(tr("Al aplicar los cambios se volverán a conectar los dispositivos USB en todas las sesiones."));
  const names={enable_camera:tr("Cámara"), enable_mic:tr("Micrófono"), start_flash:tr("Disco virtual"), start_cdrom:tr("Lector de imágenes")};
  for (const [key,title] of Object.entries(names)) {
    const enabled=state[key];
    if (typeof enabled!=="boolean" || !DeviceSupport.usb(key)) continue;
    row("usb",title,enabled ? tr("Activado") : tr("Desactivado"),async ()=>{
      usbIdle();
      if (await confirmed(enabled ? tr("Desactivar {0}", title) : tr("Activar {0}", title),
          tr("Expulsa y desconecta las unidades antes de continuar."),async ()=>{
            usbIdle();
            if ((await request("otg"))[key]!==enabled) throw Error(tr("La configuración ha cambiado."));
            await request("enable",{key,value:!enabled});
            otg=await request("otg");
            if (otg[key]!==!enabled) throw Error(tr("El KVM no confirmó el cambio."));
          })) await glDevices();
    },enabled);
  }
  if (DeviceSupport.check("usb.reset")) row("reload",tr("Reiniciar USB"),tr("Reconectar todos los periféricos"),async ()=>{
    usbIdle();
    if (await confirmed(tr("Reiniciar USB"),tr("Expulsa y desconecta las unidades antes de continuar. Perderás el control del equipo durante el reinicio del USB."),()=>gl("resetUSB"))) await glDevices();
  });
  row("external",tr("Otros periféricos"),tr("Abrir la consola local"),localConsole);
}
function jetRestartRow() {
  row("reload",tr("Reconectar USB"),tr("Restablecer la conexión de los periféricos"),async ()=>{
    usbIdle();
    const session=call;
    if (!isJetCall(session)) return;
    if (await confirmed(tr("Reconectar USB"),tr("Expulsa y desconecta primero las unidades. Perderás el control del equipo unos segundos."),async ()=>{
      usbIdle();
      if ((await session.rpc("getVirtualMediaState"))?.mode) throw Error(tr("Hay una imagen conectada."));
      const enabled=await session.rpc("getUsbEmulationState");
      if (typeof enabled!=="boolean") throw Error(tr("No se puede consultar la conexión USB."));
      if (enabled) {
        try {await session.rpc("setUsbEmulationState",{enabled:false});}
        finally {await session.rpc("setUsbEmulationState",{enabled:true});}
      } else await session.rpc("setUsbEmulationState",{enabled:true});
      if (!(await session.rpc("getUsbEmulationState"))) throw Error(tr("Comprueba el USB en la consola de JetKVM."));
    })) await jetDevices();
  });
}
function jetDisplayOptions(idle: JetResponses["getHostDisplayIdleMode"] | undefined,
                           mode: JetResponses["getVideoSleepMode"] | undefined) {
  if (typeof idle?.enabled==="boolean" && DeviceSupport.check("display.idle")) {
    exclusive(tr("Monitor virtual en reposo"),"jet",tr("Si desconectas el monitor HDMI virtual al cerrar la última sesión, el sistema podría reorganizar las ventanas."));
    row("monitor",idle.enabled ? tr("Mantener el monitor conectado") : tr("Retirar el monitor al salir"),
      tr("Se aplica al cerrar la última sesión"),()=>confirmed(tr("Cambiar el monitor virtual"),tr("El escritorio puede cambiar de resolución o de pantalla."),
        ()=>rpc("setHostDisplayIdleMode",{enabled:!idle.enabled})));
  }
  if (mode?.supported && DeviceSupport.check("display.sleep")) {
    heading(tr("Reposo del vídeo sin sesiones"));
    const list=choices([[tr("Desactivado"),-1],[tr("1 minuto"),60],[tr("5 minutos"),300],[tr("15 minutos"),900]],
      mode.duration || 60,tr("Tiempo de reposo"));
    row("monitor",tr("Aplicar tiempo de reposo"),tr("Ahorro de energía HDMI"),()=>confirmed(tr("Reposo de vídeo"),list.selectedOptions[0].text,()=>rpc("setVideoSleepMode",{duration:+list.value})));
  }
}

// Coordinates describe the decoded HDMI image, independent of the client viewport.
// Use two observed cursor hotspots to invert host scaling AND offset per axis.
interface AxisFit { scale: number; offset: number }
type Calibration = [AxisFit, AxisFit];
type Point = [number, number];
const pointerCore: CieloExports = typeof module === "undefined" ? CieloCore : require("./core.js");
const hidPosition = (unit: number) => pointerCore.pointer_position(unit);
function fitPointer(a: Point, b: Point): Calibration {
  function axis(i: number): AxisFit {
    const scale = pointerCore.pointer_fit(a[i], b[i]);
    if (!Number.isFinite(scale))
      throw Error(typeof tr === "function" ? tr("Los dos puntos no coinciden con el movimiento del puntero. Repite la calibración.") :
        "Inconsistent pointer coordinates. Repeat calibration.");
    return {scale, offset: a[i] - .2 * scale};
  }
  return [axis(0),axis(1)];
}
function mappedPointer(fit: Calibration | null | undefined, x: number, y: number): Point {
  if (!fit?.[0] || !fit[1]) return [x,y];
  return [pointerCore.pointer_map(x, fit[0].offset, fit[0].scale),
          pointerCore.pointer_map(y, fit[1].offset, fit[1].scale)];
}
interface PointerProfile {name: string; fit: Calibration}
interface PointerProfiles {active: string; items: PointerProfile[]}
let pointerCache: {key: string | null; fit?: Calibration} | null = null;

function readAlignments(key: string): PointerProfiles {
  const empty: PointerProfiles = {items:[],active:""};
  const saved: PointerProfiles = get(key,empty);
  if (!Array.isArray(saved?.items)) return empty;
  // Ignore malformed old entries instead of aborting all pointer input for
  // this display. The core independently bounds both scale and offset.
  const items = saved.items.filter(item => typeof item?.name==="string" &&
    Array.isArray(item.fit) && item.fit.length===2 &&
    item.fit.every(axis=>Number.isFinite(axis?.scale) && Number.isFinite(axis?.offset)));
  return {items, active: typeof saved.active==="string" ? saved.active : ""};
}
function pointerKey() {
  const v=$("remote"), host=profiles[profileKey()]?.host;
  if (demo || !host || !v.videoWidth || !v.videoHeight) return null;
  return "pointer."+provider+"."+addressKey(host)+"@"+targetOS+"."+v.videoWidth+"x"+v.videoHeight;
}
function movePointer(x: number, y: number) {
  const key=pointerKey();
  if (pointerCache?.key!==key) {
    const saved=key ? readAlignments(key) : null;
    pointerCache={key,fit:saved?.items.find(item=>item.name===saved.active)?.fit};
  }
  return hid?.move(...mappedPointer(pointerCache.fit,x,y)) ?? false;
}
function pointerPanel() {
  sheet(tr("Alinear el ratón"),"pointer");
  const key=pointerKey();
  if (!key || hid?.status()!=="ready") return p(tr("Conecta un equipo con vídeo para calibrar el ratón."));
  const video=$("remote");
  p(tr("Calibra el ratón solo si el puntero sigue desviado al dejar de moverlo. Cielo moverá el puntero remoto dos veces sin hacer clic. En cada imagen, toca la punta de la flecha."));
  const data=readAlignments(key);
  note(osName()+" · "+video.videoWidth+" × "+video.videoHeight,data.active ? tr("Perfil activo · {0}", data.active) : tr("Coordenadas originales del KVM."));
  section.append(btn(tr("Iniciar calibración"),()=>pointerStep(key,[]),"primary"));
  if (data.items.length) {
    heading(tr("Perfiles de este KVM para {0}", osName()));
    const select=(name: string)=>{
      savePointerProfiles(key,{...data,active:name});pointerCache=null;dismiss();toast(name || tr("Coordenadas originales."));
    };
    row("reload",tr("Sin corrección"),tr("Usar las coordenadas originales"),()=>select(""), !data.active);
    for (const item of data.items) {
      const line=el("div",null,"savedRow");
      const open=row("mouse",item.name,tr("Aplicar a esta resolución"),()=>select(item.name),item.name===data.active);
      const remove=btn("",async ()=>{
        if (await ask(tr("Eliminar perfil"),item.name,tr("Eliminar"))) {
          data.items=data.items.filter(other=>other!==item);
          if (data.active===item.name) data.active="";
          savePointerProfiles(key,data);pointerCache=null;pointerPanel();
        }
      },"round","trash");
      remove.setAttribute("aria-label",tr("Eliminar {0}", item.name));
      line.append(open,remove);section.append(line);
    }
  }
}
function saveAlignment(key: string, fit: Calibration, summary: string) {
  const data=readAlignments(key), id=epoch;
  sheet(tr("Guardar alineación"),"save-pointer");
  p(tr("Ponle un nombre a este ordenador. Si conectas otro con la misma resolución, podrás elegir el perfil correcto en Ajustes."));
  const name=inputBox(tr("Nombre del ordenador"),48);
  name.id="profileName";
  const label=matchingItem(profiles[profileKey()].host)?.name || osName();
  let suffix=1;
  name.value=label;
  while (data.items.some(item=>item.name===name.value)) name.value=label.slice(0,40)+" "+(++suffix);
  section.append(el("code",summary),btn(tr("Guardar"),async ()=>{
    const title=name.value.trim();
    if (!title) throw Error(tr("Escribe un nombre."));
    const items=data.items.filter(item=>item.name!==title);
    if (items.length!==data.items.length && !await ask(tr("Reemplazar perfil"),title,tr("Reemplazar"))) return;
    if (id!==epoch || key!==pointerKey()) return toast(tr("La resolución ha cambiado."));
    savePointerProfiles(key,{active:title,items:[{name:title,fit},...items]});
    pointerCache=null; dismiss(); toast(tr("Alineación guardada."));
  },"primary"),btn(tr("Cancelar"),dismiss,"secondary"));
}
function pointerStep(key: string, points: readonly Point[]): void {
  if (key!==pointerKey()) return pointerPanel();
  const v=$("remote");
  const n=points.length, pos=hidPosition(n ? .8 : .2);
  sheet(tr("Puntero · {0} de 2", n+1),"calibrate");
  const current=currentPanel();
  hid?.releaseAll();
  if (!hid?.move(pos,pos)) throw Error(tr("No se ha podido mover el cursor."));
  p(tr("Cuando se detenga la flecha, marca su punta en la imagen. Cielo no enviará ese clic al equipo remoto."));
  const preview=el("video");
  preview.muted=true; preview.playsInline=true; preview.autoplay=true;
  preview.srcObject=v.srcObject;
  preview.style.width="min(100%, "+(v.videoWidth/v.videoHeight * 62)+"vh)";
  preview.className="cursorPreview";
  preview.setAttribute("aria-label",tr("Marca la punta del cursor remoto"));
  section.append(preview);
  let ready=Date.now()+650;
  preview.onclick=async event=>{
    if (!current() || Date.now()<ready || !preview.videoWidth) return;
    if (key!==pointerKey()) return pointerPanel();
    const r=preview.getBoundingClientRect();
    const next: Point[]=[...points,[(event.clientX-r.left)/r.width,(event.clientY-r.top)/r.height]];
    if (n===0) return pointerStep(key,next);
    try {
      const fit=fitPointer(next[0], next[1]);
      const summary=fit.map((axis,i)=>["X","Y"][i]+" · "+(axis.scale*100).toFixed(1)+" % · "+
        Math.round(axis.offset*(i ? v.videoHeight : v.videoWidth))+" px").join("\n");
      saveAlignment(key,fit,summary);
    } catch (error) { pointerPanel();toast(error instanceof Error ? error.message : String(error)); }
  };
  row("reload",tr("Repetir este punto"),tr("Si la flecha no se ve"),()=>pointerStep(key,points));
}
if (typeof module!=="undefined") module.exports={fitPointer,mappedPointer,hidPosition};
function releaseCalibration() {
  const preview=section.querySelector<HTMLVideoElement>(".cursorPreview");
  if (preview) preview.srcObject=null;
}

// Explicit export through a system save dialog. Keep the clip bounded in memory.
// Only the remote video track is included, never a track from a local camera or mic.
interface ClipControl {stop(cancel: boolean): void}
let clip: ClipControl | null = null, sequence=0;
function stopExtras() {
  sequence++;
  if (clip) clip.stop(true);
}
async function exportBlob(blob: Blob | null, type: "png"|"webm"|"bin") {
  if (!blob?.size || blob.size>12*1024*1024) throw Error(tr("El archivo está vacío o supera el límite de 12 MiB."));
  const generation=epoch;
  const data=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(",")[1]);
    reader.onerror=()=>reject(Error(tr("No se ha podido crear el archivo.")));
    reader.readAsDataURL(blob);
  });
  if (generation!==epoch || !online) return;
  const result=await request("export",{type,data});
  if (result?.ok) toast(tr("Archivo guardado."));
}
function capturePanel() {
  sheet(tr("Captura y grabación"),"capture");
  if (previewOnly()) return;
  const v=$("remote");
  if (clip) return row("camera",tr("Terminar y guardar"),tr("WebM sin audio"),()=>clip?.stop(false));
  if (!actual.video || !v.videoWidth) return p(tr("Espera a que el KVM reciba vídeo."));
  p(tr("Cielo solo guarda la pantalla remota. No graba la cámara, el micrófono ni el sonido del equipo."));
  if (DeviceSupport.check("video.screenshot")) row("camera",tr("Guardar captura PNG"),v.videoWidth+" × "+v.videoHeight,async ()=>{
    const frame=el("canvas");
    frame.width=v.videoWidth;frame.height=v.videoHeight;
    const context=frame.getContext("2d");
    if (!context) throw Error(tr("Vídeo no disponible."));
    context.drawImage(v,0,0);
    await exportBlob(await new Promise<Blob | null>(resolve=>frame.toBlob(resolve,"image/png")),"png");
  });
  DeviceSupport.set("video.record",!!window.MediaRecorder?.isTypeSupported("video/webm;codecs=vp8"));
  if (!DeviceSupport.check("video.record") || !(v.srcObject instanceof MediaStream) || !v.srcObject.getVideoTracks().length)
    return p(tr("Cielo no puede grabar este vídeo en formato WebM."));
  row("camera",tr("Grabar un clip"),tr("Hasta 30 segundos · WebM sin audio"),async ()=>{
    const generation=epoch;
    if (!await ask(tr("Grabar la pantalla"),tr("El límite es de 30 segundos o 12 MiB. Si sales de Cielo antes de guardar el vídeo, lo perderás."),tr("Grabar")) ||
      generation!==epoch || clip) return;
    const track=v.srcObject instanceof MediaStream ? v.srcObject.getVideoTracks()[0] : null;
    if (!track || track.readyState!=="live") throw Error(tr("Vídeo no disponible."));
    const recorder=new MediaRecorder(new MediaStream([track]),{mimeType:"video/webm;codecs=vp8",videoBitsPerSecond:1800000});
    const chunks: Blob[]=[];
    let bytes=0, discard=false;
    const control=btn(tr("● Detener grabación"),()=>handle.stop(false));
    control.id="recording";
    const handle: ClipControl={stop(cancel) {
      discard ||= cancel;
      if (recorder.state!=="inactive") recorder.stop();
    }};
    recorder.ondataavailable=e=>{
      if (!e.data.size) return;
      bytes+=e.data.size;
      if (bytes>12*1024*1024) { handle.stop(true); toast(tr("Grabación demasiado grande.")); return; }
      chunks.push(e.data);
      if (bytes>10*1024*1024) handle.stop(false);
    };
    recorder.onerror=()=>{handle.stop(true);toast(tr("No se ha podido grabar el vídeo."));};
    recorder.onstop=async ()=>{
      clearTimeout(timer);
      control.remove();
      sync();
      if (clip===handle) clip=null;
      if (discard || generation!==epoch || !online) return;
      if (activeView==="capture") dismiss();
      try {await exportBlob(new Blob(chunks,{type:"video/webm"}),"webm");}
      catch (error) {toast(error instanceof Error ? error.message : String(error));}
    };
    recorder.start(500);
    clip=handle;
    $("session").prepend(control);
    sync();
    const timer=setTimeout(()=>handle.stop(false),30000);
  });
}

interface KeySequence {name: string; delay: number; steps: PersonalAction[]}
function macroPanel() {
  sheet(tr("Secuencias de teclas"),"macros");
  const key="sequences."+targetOS, list: KeySequence[]=get(key,[]);
  p(tr("Combina los atajos de {0}. Cuando confirmes, Cielo ejecutará la secuencia una sola vez.", osName()));
  section.append(btn(tr("Crear secuencia"),()=>composeSequence(key,list),"secondary","plus"));
  for (const item of list) row("keyboard",item.name,item.steps.map(t=>t[0]).join(" → "),()=>{
    sheet(item.name,"sequence");
    p(tr("{0} · {1} ms entre pasos", item.steps.map(t=>t[0]).join(" → "), item.delay));
    section.append(btn(tr("Ejecutar una vez"),async ()=>{
      if (writingText) throw Error(tr("Cielo ya está enviando texto o una secuencia de teclas."));
      if (LiveKeyboard.blockInteraction()) return;
      const id=++sequence, generation=epoch;
      sheet(tr("Ejecutando secuencia"),"running");
      const valid=currentPanel();
      const message=el("p");
      section.append(message,btn(tr("Detener"),dismiss,"secondary"));
      writingText=true;
      try {
        for (const [label,,code] of item.steps) {
          if (id!==sequence || !valid() || generation!==epoch) break;
          if ((!demo && (!actual.video || hid?.status()!=="ready")) || !keys?.combo(code.split(" ")))
            throw Error(tr("Secuencia detenida. Comprueba la conexión."));
          message.textContent=label;
          await sleep(item.delay);
        }
      } finally {
        writingText=false;
        keys?.releaseAll();
        if (valid()) dismiss();
      }
    },"primary"));
    row("trash",tr("Eliminar secuencia"),item.name,async ()=>{
      if (await ask(tr("Eliminar secuencia"),item.name,tr("Eliminar"))) {
        save(key,list.filter(x=>x!==item));macroPanel();
      }
    });
  });
}
function composeSequence(key: string, list: readonly KeySequence[]) {
  sheet(tr("Nueva secuencia"),"new-sequence");
  const steps: PersonalAction[]=[], name=inputBox(tr("Nombre de la secuencia"),44);
  const picker=choices(actions.map(([label,hint],i)=>[label+" · "+hint,i]),0,tr("Atajo"));
  const summary=el("p",tr("Elige los atajos en orden."));
  const show=()=>{summary.textContent=steps.map(t=>t[0]).join(" → ");};
  section.append(btn(tr("Añadir paso"),()=>{
    if (steps.length>=16) throw Error(tr("Máximo de 16 pasos."));
    const [label,hint,codes]=actions[+picker.value];
    steps.push([label,hint,codes]); show();
  },"secondary"),summary,btn(tr("Quitar último paso"),()=>{steps.pop();show();},"secondary"));
  const delay=choices([["250 ms",250],["500 ms",500],[tr("1 segundo"),1000],[tr("2 segundos"),2000]],500,tr("Pausa"));
  section.append(btn(tr("Guardar secuencia"),()=>{
    if (!steps.length || !name.value.trim()) throw Error(tr("Escribe un nombre y añade un paso."));
    save(key,[...list,{name:name.value.trim(),delay:+delay.value,steps}]);
    macroPanel();
  },"primary"));
}
