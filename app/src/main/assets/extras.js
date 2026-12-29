"use strict";
function usbIdle() {
  if (usbBusy || want.mic || want.camera || want.speaker)
    throw Error("Detén las transferencias, la cámara, el micrófono y el audio antes de cambiar el USB.");
}
async function glDevices() {
  sheet("Periféricos USB","ports");
  if (previewOnly()) return;
  const visible=currentPanel(), state=await request("otg");
  if (!visible()) return;
  otg=state;
  p("Los cambios vuelven a conectar los periféricos USB y afectan a todas las sesiones.");
  const names={enable_camera:"Cámara", enable_mic:"Micrófono", start_flash:"Disco virtual", start_cdrom:"Lector de imágenes"};
  for (const [key,title] of Object.entries(names)) {
    const enabled=state[key];
    if (typeof enabled!=="boolean") continue;
    row("usb",title,enabled ? "Activado" : "Desactivado",async ()=>{
      usbIdle();
      if (await confirmed((enabled ? "Desactivar " : "Activar ")+title,
          "Expulsa y desconecta las unidades antes de continuar.",async ()=>{
            usbIdle();
            if ((await request("otg"))[key]!==enabled) throw Error("La configuración ha cambiado.");
            await request("enable",{key,value:!enabled});
            otg=await request("otg");
            if (otg[key]!==!enabled) throw Error("El KVM no confirmó el cambio.");
          })) await glDevices();
    },enabled);
  }
  row("reload","Reiniciar USB","Reconectar todos los periféricos",async ()=>{
    usbIdle();
    if (await confirmed("Reiniciar USB","Se interrumpirá el control. Expulsa y desconecta primero las unidades.",()=>gl("resetUSB"))) await glDevices();
  });
  row("external","Otros periféricos","Abrir la consola local",localConsole);
}
function jetRestartRow() {
  row("reload","Reconectar USB","Restablecer la conexión de los periféricos",async ()=>{
    usbIdle();
    const session=call;
    if (await confirmed("Reconectar USB","Se interrumpirá el control durante unos segundos. Expulsa y desconecta primero las unidades.",async ()=>{
      usbIdle();
      if ((await session.rpc("getVirtualMediaState"))?.mode) throw Error("Hay una imagen conectada.");
      const enabled=await session.rpc("getUsbEmulationState");
      if (typeof enabled!=="boolean") throw Error("No se puede consultar la conexión USB.");
      if (enabled) {
        try {await session.rpc("setUsbEmulationState",{enabled:false});}
        finally {await session.rpc("setUsbEmulationState",{enabled:true});}
      } else await session.rpc("setUsbEmulationState",{enabled:true});
      if (!(await session.rpc("getUsbEmulationState"))) throw Error("Comprueba el USB en la consola de JetKVM.");
    })) await jetDevices();
  });
}
function jetDisplayOptions(idle,mode) {
  if (typeof idle?.enabled==="boolean") {
    exclusive("Monitor virtual en reposo","jet","Al finalizar la última sesión se puede retirar el monitor HDMI virtual. El sistema podría reorganizar las ventanas.");
    row("monitor",idle.enabled ? "Mantener el monitor conectado" : "Retirar el monitor al salir",
      "Se aplica al cerrar la última sesión",()=>confirmed("Cambiar el monitor virtual","El escritorio puede cambiar de resolución o de pantalla.",
        ()=>rpc("setHostDisplayIdleMode",{enabled:!idle.enabled})));
  }
  if (mode?.supported) {
    heading("Reposo del vídeo sin sesiones");
    const list=choices([["Desactivado",-1],["1 minuto",60],["5 minutos",300],["15 minutos",900]],
      mode.duration || 60,"Tiempo de reposo");
    row("monitor","Aplicar tiempo de reposo","Ahorro de energía HDMI",()=>confirmed("Reposo de vídeo",list.selectedOptions[0].text,()=>rpc("setVideoSleepMode",{duration:+list.value})));
  }
}

// Coordinates describe the decoded HDMI image, independent of the client viewport.
// Use two observed cursor hotspots to invert host scaling AND offset per axis.
const hidPosition = x => Math.round(Math.min(1,Math.max(0,x))*65535)-32768;
function fitPointer(a,b) {
  const result=[0,1].map(i=>{
    const scale=(b[i]-a[i])/.6, offset=a[i]-.2*scale;
    if (!Number.isFinite(scale) || scale<.42 || scale>1.7 || Math.abs(offset)>.48)
      throw Error("Las posiciones no son coherentes. Repite la calibración.");
    return {scale,offset};
  });
  return result;
}
function mappedPointer(fit,x,y) {
  if (!fit) return [x,y];
  return [x,y].map((n,i)=>hidPosition(((n+32768)/65535-fit[i].offset)/fit[i].scale));
}
let pointerCache;
function pointerKey() {
  const v=$("remote"), host=profiles[profileKey()]?.host;
  if (demo || !host || !v.videoWidth || !v.videoHeight) return null;
  return "pointer."+provider+"."+addressKey(host)+"@"+targetOS+"."+v.videoWidth+"x"+v.videoHeight;
}
function movePointer(x,y) {
  const key=pointerKey();
  if (pointerCache?.key!==key) {
    const saved=key && get(key,null);
    pointerCache={key,fit:saved?.items?.find(item=>item.name===saved.active)?.fit};
  }
  return hid.move(...mappedPointer(pointerCache.fit,x,y));
}
function pointerPanel() {
  sheet("Alinear el ratón","pointer");
  const key=pointerKey();
  if (!key || hid?.status()!=="ready") return p("Conecta un equipo con vídeo para calibrar el ratón.");
  const video=$("remote");
  p("Solo para un desfase que se mantiene con el ratón quieto. Cielo moverá el puntero remoto dos veces sin hacer clic. En cada imagen, toca la punta de la flecha del equipo.");
  const data=get(key,{items:[],active:""});
  note(osName()+" · "+video.videoWidth+" × "+video.videoHeight,data.active ? "Perfil activo · "+data.active : "Coordenadas originales del KVM.");
  section.append(btn("Iniciar calibración",()=>pointerStep(key,[]),"primary"));
  if (data.items.length) {
    heading("Perfiles de este KVM para "+osName());
    const select=name=>{
      save(key,{...data,active:name});pointerCache=null;dismiss();toast(name || "Coordenadas originales.");
    };
    row("reload","Sin corrección","Usar las coordenadas originales",()=>select(""), !data.active);
    for (const item of data.items) {
      const line=el("div",null,"savedRow");
      const open=row("mouse",item.name,"Aplicar a esta resolución",()=>select(item.name),item.name===data.active);
      const remove=btn("",async ()=>{
        if (await ask("Eliminar perfil",item.name,"Eliminar")) {
          data.items=data.items.filter(other=>other!==item);
          if (data.active===item.name) data.active="";
          save(key,data);pointerCache=null;pointerPanel();
        }
      },"round","trash");
      remove.setAttribute("aria-label","Eliminar "+item.name);
      line.append(open,remove);section.append(line);
    }
  }
}
function saveAlignment(key,fit,summary) {
  const data=get(key,{items:[],active:""}), id=epoch;
  sheet("Guardar alineación","save-pointer");
  p("Pon un nombre al ordenador. Si conectas otro con la misma resolución podrás elegir su perfil en Ajustes.");
  const name=inputBox("Nombre del ordenador",48);
  name.id="profileName";
  const label=matchingItem(profiles[profileKey()].host)?.name || osName();
  let suffix=1;
  name.value=label;
  while (data.items.some(item=>item.name===name.value)) name.value=label.slice(0,40)+" "+(++suffix);
  section.append(el("code",summary),btn("Guardar",async ()=>{
    const title=name.value.trim();
    if (!title) throw Error("Escribe un nombre.");
    const items=data.items.filter(item=>item.name!==title);
    if (items.length!==data.items.length && !await ask("Reemplazar perfil",title,"Reemplazar")) return;
    if (id!==epoch || key!==pointerKey()) return toast("La resolución ha cambiado.");
    save(key,{active:title,items:[{name:title,fit},...items]});
    pointerCache=null; dismiss(); toast("Alineación guardada.");
  },"primary"),btn("Cancelar",dismiss,"secondary"));
}
function pointerStep(key,points) {
  if (key!==pointerKey()) return pointerPanel();
  const v=$("remote");
  const n=points.length, pos=hidPosition(n ? .8 : .2);
  sheet("Puntero · "+(n+1)+" de 2","calibrate");
  const current=currentPanel();
  hid.releaseAll();
  if (!hid.move(pos,pos)) throw Error("No se ha podido mover el cursor.");
  p("Espera a que la flecha remota se detenga. Señala su punta en la imagen. Los clics se quedan aquí.");
  const preview=el("video");
  preview.muted=true; preview.playsInline=true; preview.autoplay=true;
  preview.srcObject=v.srcObject;
  preview.style.width="min(100%, "+(v.videoWidth/v.videoHeight * 62)+"vh)";
  preview.className="cursorPreview";
  preview.setAttribute("aria-label","Marca la punta del cursor remoto");
  section.append(preview);
  let ready=Date.now()+650;
  preview.onclick=async event=>{
    if (!current() || Date.now()<ready || !preview.videoWidth) return;
    if (key!==pointerKey()) return pointerPanel();
    const r=preview.getBoundingClientRect();
    const next=[...points,[(event.clientX-r.left)/r.width,(event.clientY-r.top)/r.height]];
    if (n===0) return pointerStep(key,next);
    try {
      const fit=fitPointer(...next);
      const summary=fit.map((axis,i)=>["X","Y"][i]+" · "+(axis.scale*100).toFixed(1)+" % · "+
        Math.round(axis.offset*(i ? v.videoHeight : v.videoWidth))+" px").join("\n");
      saveAlignment(key,fit,summary);
    } catch (error) { pointerPanel();toast(error.message); }
  };
  row("reload","Repetir este punto","Si la flecha no se ve",()=>pointerStep(key,points));
}
if (typeof module!=="undefined") module.exports={fitPointer,mappedPointer,hidPosition};
function releaseCalibration() {
  const preview=section.querySelector(".cursorPreview");
  if (preview) preview.srcObject=null;
}

// Explicit export through a system save dialog. Keep the clip bounded in memory.
// Only the remote video track is included, never a track from a local camera or mic.
let clip=null, sequence=0;
function stopExtras() {
  sequence++;
  if (clip) clip.stop(true);
}
async function exportBlob(blob,type) {
  if (!blob?.size || blob.size>12*1024*1024) throw Error("El archivo no cabe en el límite de 12 MiB.");
  const generation=epoch;
  const data=await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(",")[1]);
    reader.onerror=()=>reject(Error("No se ha podido crear el archivo."));
    reader.readAsDataURL(blob);
  });
  if (generation!==epoch || !online) return;
  const result=await request("export",{type,data});
  if (result?.ok) toast("Archivo guardado.");
}
function capturePanel() {
  sheet("Captura y grabación","capture");
  if (previewOnly()) return;
  const v=$("remote");
  if (clip) return row("camera","Terminar y guardar","WebM sin audio",()=>clip.stop(false));
  if (!actual.video || !v.videoWidth) return p("Espera a que el KVM reciba vídeo.");
  p("Solo se guarda la pantalla remota. La cámara, el micrófono y el sonido quedan fuera del archivo.");
  row("camera","Guardar captura PNG",v.videoWidth+" × "+v.videoHeight,async ()=>{
    const frame=el("canvas");
    frame.width=v.videoWidth;frame.height=v.videoHeight;
    frame.getContext("2d").drawImage(v,0,0);
    await exportBlob(await new Promise(resolve=>frame.toBlob(resolve,"image/png")),"png");
  });
  if (!window.MediaRecorder?.isTypeSupported("video/webm;codecs=vp8") || !v.srcObject?.getVideoTracks().length)
    return p("Este cliente no ofrece grabación WebM para esta señal.");
  row("camera","Grabar un clip","Hasta 30 segundos · WebM sin audio",async ()=>{
    const generation=epoch;
    if (!await ask("Grabar la pantalla","Guarda hasta 30 segundos o 12 MiB. Si sales de Cielo se descartará el clip.","Grabar") ||
      generation!==epoch || clip) return;
    const track=v.srcObject?.getVideoTracks()[0];
    if (!track || track.readyState!=="live") throw Error("Vídeo no disponible.");
    const recorder=new MediaRecorder(new MediaStream([track]),{mimeType:"video/webm;codecs=vp8",videoBitsPerSecond:1800000});
    const chunks=[];
    let bytes=0, discard=false;
    const control=btn("● Detener grabación",()=>handle.stop(false));
    control.id="recording";
    const handle={stop(cancel) {
      discard ||= cancel;
      if (recorder.state!=="inactive") recorder.stop();
    }};
    recorder.ondataavailable=e=>{
      if (!e.data.size) return;
      bytes+=e.data.size;
      if (bytes>12*1024*1024) { handle.stop(true); toast("Grabación demasiado grande."); return; }
      chunks.push(e.data);
      if (bytes>10*1024*1024) handle.stop(false);
    };
    recorder.onerror=()=>{handle.stop(true);toast("No se ha podido grabar el vídeo.");};
    recorder.onstop=async ()=>{
      clearTimeout(timer);
      control.remove();
      sync();
      if (clip===handle) clip=null;
      if (discard || generation!==epoch || !online) return;
      if (activeView==="capture") dismiss();
      try {await exportBlob(new Blob(chunks,{type:"video/webm"}),"webm");}
      catch (error) {toast(error.message);}
    };
    recorder.start(500);
    clip=handle;
    $("session").prepend(control);
    sync();
    const timer=setTimeout(()=>handle.stop(false),30000);
  });
}

function macroPanel() {
  sheet("Secuencias de teclas","macros");
  const key="sequences."+targetOS, list=get(key,[]);
  p("Combina los atajos de "+osName()+". Cada secuencia se ejecuta una vez, con confirmación.");
  section.append(btn("Crear secuencia",()=>composeSequence(key,list),"secondary","plus"));
  for (const item of list) row("keyboard",item.name,item.steps.map(t=>t[0]).join(" → "),()=>{
    sheet(item.name,"sequence");
    p(item.steps.map(t=>t[0]).join(" → ")+" · "+item.delay+" ms entre pasos");
    section.append(btn("Ejecutar una vez",async ()=>{
      if (writingText) throw Error("Hay otra escritura en curso.");
      const id=++sequence, generation=epoch;
      sheet("Ejecutando secuencia","running");
      const valid=currentPanel();
      const message=el("p");
      section.append(message,btn("Detener",dismiss,"secondary"));
      writingText=true;
      try {
        for (const [label,,code] of item.steps) {
          if (id!==sequence || !valid() || generation!==epoch) break;
          if ((!demo && (!actual.video || hid.status()!=="ready")) || !keys.combo(code.split(" ")))
            throw Error("Secuencia detenida. Comprueba la conexión.");
          message.textContent=label;
          await sleep(item.delay);
        }
      } finally {
        writingText=false;
        keys?.releaseAll();
        if (valid()) dismiss();
      }
    },"primary"));
    row("trash","Eliminar secuencia",item.name,async ()=>{
      if (await ask("Eliminar secuencia",item.name,"Eliminar")) {
        save(key,list.filter(x=>x!==item));macroPanel();
      }
    });
  });
}
function composeSequence(key,list) {
  sheet("Nueva secuencia","new-sequence");
  const steps=[], name=inputBox("Nombre de la secuencia",44);
  const picker=choices(actions.map(([label,hint],i)=>[label+" · "+hint,i]),0,"Atajo");
  const summary=el("p","Elige los atajos en orden.");
  const show=()=>{summary.textContent=steps.map(t=>t[0]).join(" → ");};
  section.append(btn("Añadir paso",()=>{
    if (steps.length>=16) throw Error("Máximo de 16 pasos.");
    steps.push(actions[+picker.value]); show();
  },"secondary"),summary,btn("Quitar último paso",()=>{steps.pop();show();},"secondary"));
  const delay=choices([["250 ms",250],["500 ms",500],["1 segundo",1000],["2 segundos",2000]],500,"Pausa");
  section.append(btn("Guardar secuencia",()=>{
    if (!steps.length || !name.value.trim()) throw Error("Escribe un nombre y añade un paso.");
    save(key,[...list,{name:name.value.trim(),delay:+delay.value,steps}]);
    macroPanel();
  },"primary"));
}
