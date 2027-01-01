"use strict";
// Audio choices belong to this window only. Android exposes paired call
// devices. Chromium on desktop exposes independent input and output IDs.
interface CallDevice {
  id: string;
  kind: "bluetooth"|"speaker"|"earpiece"|"wired"|"usb"|"other";
  label: string;
}
interface AudioRouteState {
  supported: boolean;
  devices: CallDevice[];
  selected: string;
  current: string;
  status: "auto"|"pending"|"active"|"missing"|"busy"|"error";
}
const AudioDevices = (() => {
  type Channel = "mic"|"speaker";
  const hasNative = () => !desktopClient && deviceFeatures().audioRoutes === true;
  const mic = () => demo ? testStreams.mic : call?.audioInfo?.().mic;
  let revision=0, selection=0, lookup=0, held=false, testing=false;
  let output="", route="", routes:AudioRouteState | undefined;
  let panelUpdate:(()=>void) | undefined, removeChecks:(()=>void) | undefined;
  let stopTone:(()=>void) | undefined, probe:MediaStream | undefined;
  const selecting=new Map<Channel,object>();
  let attaching:Promise<boolean> | undefined, waiting:((ok:boolean)=>void) | undefined;
  let blocked=false, unavailable=false, watching=false, reconnect=false, pendingFocus=false, sinkChange=0;
  const requested = () => !!(want.mic || want.speaker || testing || selecting.size);
  const ready = () => !route || (routes?.status==="active" && routes.current===route && routes.selected===route);
  const description = () => {
    if (routes?.status==="busy") return tr("Otra llamada o ventana controla el audio de Android.");
    if (routes?.status==="missing" || unavailable) return tr("Dispositivo desconectado. Vuelve a conectarlo o elige otro.");
    if (routes?.status==="pending") return tr("Conectando el dispositivo de audio…");
    return tr("No se pudo cambiar el dispositivo de audio. Vuelve a intentarlo.");
  };
  function label(d:CallDevice) {
    const kinds = {bluetooth:"Bluetooth",speaker:tr("Altavoz"),earpiece:tr("Auricular del teléfono"),
      wired:tr("Auriculares con cable"),usb:"USB",other:tr("Audio")};
    return [kinds[d.kind],d.label].filter(Boolean).join(" · ");
  }
  function guardTrack(track:MediaStreamTrack) {
    if (blocked || pendingFocus) track.enabled=false;
  }
  function gate(value:boolean, interrupted=false) {
    if (value===blocked) return;
    blocked=value;
    const track=mic()?.getAudioTracks()[0];
    if (track && value) track.enabled=false;
    // A Bluetooth disconnection must not turn the phone into a speakerphone.
    $("sound").volume=value || unavailable ? 0 : 1;
    if (want.mic || want.speaker) queueMicrotask(renderTools);
    if (value && interrupted) {
      stopTone?.();
      if (testing && panelUpdate) restartChecks();
    }
  }
  function changed(state:AudioRouteState) {
    if (!online || !Array.isArray(state?.devices) || (!held && !panelUpdate)) return;
    routes=state;
    if (route && held) {
      const ok=ready();
      const lost=!blocked && !ok;
      // The device can disappear during the initial handshake, when the
      // old microphone is already gated. Retry that recorder on recovery too.
      if (lost || (!ok && state.status!=="pending" && want.mic)) reconnect=true;
      gate(!ok,lost);
      if (ok && reconnect) {
        reconnect=false;
        void refreshInput();
      }
      if (lost && state.status!=="pending") toast(description());
      if (ok || state.status!=="pending") waiting?.(ok);
    }
    panelUpdate?.();
  }
  function release() {
    if (!held && !watching) return;
    post("releaseAudioRoute");
    cancelConnection();
    held=watching=reconnect=pendingFocus=false;
    routes=undefined;
    gate(false);
    if (panelUpdate && hasNative()) void loadRoutes();
  }
  function sync() {
    if (!want.mic) pendingFocus=false;
    if (blocked || pendingFocus) {
      const track=mic()?.getAudioTracks()[0];
      if (track) guardTrack(track);
    }
    if (!requested() && (held || (watching && !panelUpdate))) release();
  }
  function cancelPending(k:Channel) {
    if (!selecting.delete(k)) return false;
    if (!requested()) cancelConnection();
    renderTools();
    return true;
  }
  function cancelConnection() {
    ++selection;
    attaching=undefined;
    waiting?.(false);
  }
  function acquire():Promise<boolean> {
    if (!route || !hasNative() || (held && ready())) return Promise.resolve(true);
    // A single asynchronous SCO connection may serve two quick taps.
    if (attaching) return attaching;
    const token=++selection;
    attaching=connect(token).finally(()=>{ if (token===selection) attaching=undefined; });
    return attaching;
  }
  async function connect(token:number):Promise<boolean> {
    held=true;
    gate(true);
    try {
      const state=await request("selectAudioRoute",{device:route});
      if (token!==selection) return false;
      changed(state);
      if (state.status==="pending") {
        return await new Promise<boolean>(resolve=>{
          const timeout=setTimeout(()=>waiting?.(false),31000);
          waiting=ok=>{clearTimeout(timeout); waiting=undefined; resolve(ok);};
        });
      }
      return ready();
    } catch {
      if (token===selection) routes=undefined;
      return false;
    }
  }
  async function prepare(k:Channel) {
    const token=revision, attempt={};
    selecting.set(k,attempt);
    if (route) renderTools();
    const ok=await acquire();
    if (selecting.get(k)!==attempt || token!==revision) return false;
    selecting.delete(k);
    if (!ok || (unavailable && k==="speaker")) {
      toast(description());
      renderTools();
      return false;
    }
    return true;
  }
  async function configureSink(audio:HTMLAudioElement) {
    if (unavailable || (route && !ready())) throw Error(description());
    if (output || audio.sinkId) await audio.setSinkId(output);
  }
  async function practiceTone() {
    stopTone?.();
    const player=el("audio"), url=URL.createObjectURL(AudioChecks.tone());
    await new Promise<void>((resolve,reject)=>{
      function finish(error=false) {
        if (stopTone!==cancel) return;
        stopTone=undefined;
        clearTimeout(timeout);
        player.onended=player.onerror=null;
        player.pause();
        player.removeAttribute("src");
        URL.revokeObjectURL(url);
        if (error) reject(Error(tr("No se pudo reproducir el tono.")));
        else resolve();
      }
      const cancel=stopTone=()=>finish();
      const timeout=setTimeout(()=>finish(true),5000);
      player.onended=cancel;
      player.onerror=()=>finish(true);
      void configureSink(player).then(()=>{
        if (stopTone!==cancel) return;
        player.src=url;
        return player.play();
      }).catch(()=>finish(true));
    });
  }
  function split(k:JetMediaKind, toggle:HTMLButtonElement) {
    const group=el("div",null,"mediaPair");
    const arrow=btn("",()=>k==="camera" ? cameraSettings(true) : panel(k),"deviceArrow","down");
    arrow.id="pick-"+k;
    arrow.title=k==="camera" ? tr("Elegir cámara") : k==="speaker" ? tr("Elegir altavoz") : tr("Elegir micrófono");
    arrow.setAttribute("aria-label",arrow.title);
    arrow.setAttribute("aria-haspopup","dialog");
    if (k!=="camera" && (selecting.has(k) || (want[k] && paused(k)))) toggle.classList.add("pending");
    group.append(toggle,arrow);
    return group;
  }
  function closePanel() {
    ++lookup;
    panelUpdate=undefined;
    removeChecks?.();
    removeChecks=undefined;
    probe?.getTracks().forEach(t=>t.stop());
    probe=undefined;
    if (!requested() || !held) release();
  }
  function suspend() {
    ++revision;
    selecting.clear();
    cancelConnection();
    closePanel();
    stopTone?.();
    release();
  }
  function reset() {
    suspend();
    ++sinkChange;
    route=output="";
    unavailable=false;
    $("sound").volume=1;
    if ($("sound").sinkId) void $("sound").setSinkId("").catch(()=>{});
  }
  function restartChecks() {
    removeChecks?.();
    const root=$("audioTests");
    if (!root || !panelUpdate) return;
    const session=call;
    removeChecks=AudioChecks.mount(root,{
      mic, pc:()=>call?.audioInfo?.().pc,
      jetState:isJetCall(session) ? ()=>session.rpc("getMicrophoneState") : undefined,
      configureSink,
      openMic:()=>navigator.mediaDevices.getUserMedia({audio:microphoneConstraints(want.micDevice)}),
      async beginTest() {
        testing=true;
        if (!await acquire()) throw Error(description());
      },
      endTest() {
        testing=false;
        if (!requested()) {
          cancelConnection();
          if (held) release();
        }
      }
    });
  }
  function choices(title:string,k:Channel,items:{id:string;label:string}[],chosen:string,
                   select:(id:string)=>Promise<void>) {
    const list=el("div",null,"soundChoices");
    list.setAttribute("role","group");
    list.setAttribute("aria-label",title);
    list.append(el("h3",title));
    const options=[{id:"",label:tr("Predeterminado del sistema")},...items];
    if (chosen && !options.some(o=>o.id===chosen)) options.push({id:chosen,label:tr("Dispositivo desconectado")});
    for (const item of options) {
      const button=btn("",async()=>{
        if (button.disabled || selecting.size) return;
        button.disabled=true;
        try { await select(item.id); }
        finally { button.disabled=false; }
      },"deviceOption",k);
      button.append(el("span",item.label,"grow"));
      button.setAttribute("aria-pressed",String(item.id===chosen));
      if (item.id===chosen) button.insertAdjacentHTML("beforeend",icon("check"));
      button.disabled=!!item.id && !items.includes(item);
      list.append(button);
    }
    return list;
  }
  const paused=(k:Channel)=>blocked || (k==="speaker" ? unavailable : pendingFocus);
  window.addEventListener("focus",()=>{
    if (pendingFocus && ready()) void refreshInput();
  });
  async function refreshInput() {
    // WebView can retain a recorder opened on the previous device. Never
    // unmute the old track while waiting for the replacement.
    if (!online || !want.mic) return;
    // Reopening a recorder requires a focused Android window. An ordinary
    // focus change never touches a working recorder.
    pendingFocus=!document.hasFocus();
    if (pendingFocus) {
      renderTools();
      toast(tr("Vuelve a esta ventana para reanudar el micro de los auriculares."));
      return;
    }
    if (demo) {
      testStreams.mic?.getTracks().forEach(t=>t.stop());
      delete testStreams.mic;
      await applyMedia();
    } else await call?.refreshMicrophone();
  }
  async function changeRoute(id:string) {
    restartChecks();
    const token=revision;
    cancelConnection();
    reconnect=false;
    route=id;
    if (requested()) {
      if (id) {
        if (!await acquire()) { if (token===revision && route===id) toast(description()); return; }
      } else {
        release();
      }
      if (token!==revision) return;
      if (route===id) await refreshInput();
    }
    panelUpdate?.();
  }
  async function loadRoutes() {
    const token=lookup;
    if (!hasNative()) return;
    watching=true;
    try {
      const info=await request("audioRoutes");
      if (token===lookup) changed(info);
    } catch { if (token===lookup) toast(description()); }
  }
  async function chooseSink(id:string) {
    restartChecks();
    const token=++sinkChange;
    try {
      await $("sound").setSinkId(id);
      if (sinkChange!==token) {
        if ($("sound").sinkId!==output) await $("sound").setSinkId(output);
        return;
      }
      output=id;
      unavailable=false;
      $("sound").volume=1;
      renderTools();
    } catch { if (token===sinkChange) toast(description()); }
    panelUpdate?.();
  }
  async function deviceChange() {
    if (!online) return;
    if (desktopClient && output) {
      const token=revision, previous=output;
      try {
        const items=await navigator.mediaDevices.enumerateDevices();
        if (token!==revision || previous!==output) return;
        const missing=!items.some(d=>d.kind==="audiooutput" && d.deviceId===output);
        if (missing!==unavailable) {
          unavailable=missing;
          if (missing) {
            $("sound").volume=0;
            renderTools();
            if (testing) restartChecks();
            stopTone?.();
            toast(description());
          } else await chooseSink(previous);
        }
      } catch { /* Device access may have been revoked. */ }
    }
    panelUpdate?.();
  }
  navigator.mediaDevices?.addEventListener?.("devicechange",deviceChange);

  function panel(primary:Channel="speaker") {
    sheet(tr("Sonido y micrófono"),"audioDevices");
    const token=lookup;
    const here=()=>token===lookup && activeView==="audioDevices" && online;
    const picker=el("div"), info=el("div","","routeNote"), tests=el("div");
    picker.id="audioPicker";
    tests.id="audioTests";
    info.setAttribute("role","status");
    section.append(picker,info,tests);
    let refresh=0;
    async function devices() {
      const read=++refresh;
      if (!here()) return;
      if (routes?.supported) {
        picker.replaceChildren(choices(tr("Audio de la llamada"),primary,routes.devices.map(d=>({id:d.id,label:label(d)})),route,changeRoute));
        const current=routes.devices.find(d=>d.id===routes?.current);
        const status=held && !ready() || routes.status==="busy" ? description() :
          current && (held || requested()) ? tr("En uso · {0}",label(current)) : "";
        info.replaceChildren(el("p",tr("Android elige el micrófono y el altavoz juntos. El cambio se aplica a las llamadas de Cielo en este dispositivo.")));
        if (status) info.append(el("strong",status));
        return;
      }
      let all:MediaDeviceInfo[]=[];
      try { all=await navigator.mediaDevices.enumerateDevices(); } catch {}
      if (!here() || read!==refresh) return;
      const items=(kind:MediaDeviceKind)=>all.filter(d=>d.kind===kind && d.label && d.deviceId && d.deviceId!=="default")
        .map(d=>({id:d.deviceId,label:d.label}));
      const canSwitch=typeof $("sound").setSinkId==="function";
      const inputs=items("audioinput"), outputs=canSwitch ? items("audiooutput") : [];
      const speakers=choices(tr("Altavoz"),"speaker",outputs,output,chooseSink);
      const microphones=choices(tr("Micrófono"),"mic",inputs,want.micDevice || "",async id=>{
        restartChecks();
        want.micDevice=id;
        if (want.mic) await applyMedia();
        panelUpdate?.();
      });
      picker.replaceChildren(...(primary==="speaker" ? [speakers,microphones] : [microphones,speakers]));
      info.replaceChildren();
      if (unavailable) info.append(el("strong",description()));
      if (!canSwitch || !desktopClient) info.append(el("p",tr("Si faltan dispositivos, elige la salida en los ajustes de sonido del sistema.")));
      if (!inputs.length && !want.mic) {
        info.append(btn(tr("Detectar dispositivos"),async b=>{
          b.disabled=true;
          let stream:MediaStream|undefined;
          try {
            stream=await navigator.mediaDevices.getUserMedia({audio:true});
            if (!here()) return;
            probe=stream;
            await devices();
          } catch { if (here()) toast(tr("No se pudo acceder al micrófono. Comprueba el permiso de Cielo y el dispositivo de audio.")); }
          finally {
            stream?.getTracks().forEach(t=>t.stop());
            if (probe===stream) probe=undefined;
            b.disabled=false;
          }
        },"secondary"),el("p",tr("Para mostrar los nombres, Cielo abre el micro un momento. No envía el sonido.")));
      }
    }
    panelUpdate=()=>void devices();
    if (hasNative()) void loadRoutes().then(panelUpdate);
    else panelUpdate();
    restartChecks();
    if (!demo) {
      const repair=btn(tr("Reparar audio"),async b=>{
        if (!want.mic && !want.speaker) return toast(tr("Activa Audio o Micro antes de reparar la conexión."));
        const session=call, generation=revision;
        restartChecks();
        b.disabled=true;
        try {
          if (!await acquire()) return toast(description());
          if (!here() || session!==call || generation!==revision) return;
          await configureSink($("sound"));
          if (here() && session===call && generation===revision) await session?.repairAudio();
        } catch { if (here()) toast(tr("No se pudo iniciar el audio.")); }
        finally { b.disabled=false; }
      },"secondary","reload");
      repair.id="repairAudio";
      section.append(repair,el("p",tr("Vuelve a conectar los canales de audio activos. La imagen y la cámara siguen funcionando.")));
    }
  }
  return {paused,defaultOutput:()=>!route && !output,generation:()=>revision,reset,suspend,closePanel,panel,split,changed,prepare,cancelPending,sync,guardTrack,practiceTone};
})();
