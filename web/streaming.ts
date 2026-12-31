"use strict";
// Only a confirmed action in this session can change a shared encoder.
// Automatic mode owns a specific peer and checks for external edits before
// changing its last setting. No timers or permissions live in preferences.
const CieloStreaming = (() => {
  type Mode = "custom" | "auto" | "work" | "fast" | "media" | "save";
  type Quality = {kbps:number; fps:number} | {factor:number};
  interface Sample {
    id:string;
    timestamp:number;
    lastPacketReceivedTimestamp?:number;
    bytesReceived:number;
    packetsReceived?:number;
    packetsLost?:number;
    jitter?:number;
    framesPerSecond?:number;
  }
  type Evidence = {bad:number; good:number};
  type Automatic = {pc: RTCPeerConnection; quality:Quality; level:number; changed:number};
  interface Session {
    generation:number;
    timer?:number;
    peer?:RTCPeerConnection;
    previous?:Sample;
    summary?:string;
    degraded:boolean;
    mode:Mode;
    busy:boolean;
    customBuffer?:boolean;
    automatic?:Automatic;
    history:Evidence;
  }
  let session:Session | undefined;
  const peer = () => call?.peers?.video?.pc;
  const fresh = () => ({bad:0,good:0});
  function bounds(stream:CometStream) {
    const limits=stream.limits || {};
    const min=Math.max(500,Math.ceil(limits.h264_bitrate?.min ?? 500));
    const max=Math.min(20000,Math.floor(limits.h264_bitrate?.max ?? 20000));
    const rates=[15,24,30,50,60].filter(n=>n>=(limits.desired_fps?.min ?? 0) && n<=(limits.desired_fps?.max ?? 60));
    return {min,max,rates,supported:!!rates.length && min<=max && Number.isFinite(stream.params?.h264_bitrate)};
  }
  // Tier 0 through 2 maps to the three JetKVM controls. Comet has separate
  // bitrate and frame rate controls, bounded by the native and firmware limits.
  function plan(mode:Mode, level:number, stream?:CometStream): Quality | undefined {
    if (mode==="custom") return;
    const profiles = {work:[8500,24,1],fast:[3500,50,0.5],media:[12000,60,1],save:[1000,15,0.1]};
    const [rate,fps,factor]=mode==="auto" ? [[1500,15,0.1],[4500,30,0.5],[9000,50,1]][level] : profiles[mode];
    if (!stream) return {factor};
    const {min,max,rates,supported}=bounds(stream);
    if (!supported) return;
    return {kbps:Math.min(max,Math.max(min,rate)),fps:rates.filter(n=>n<=fps).at(-1) ?? rates[0]};
  }
  function same(a:Quality, b:Quality) {
    return "factor" in a ? "factor" in b && Number.isFinite(a.factor) && Math.abs(a.factor-b.factor)<0.0001 :
      "fps" in b && a.kbps===b.kbps && a.fps===b.fps;
  }
  // Never react to cumulative loss, a counter reset, a stale report following
  // sleep, or a still screen that has sent too few packets to draw conclusions.
  function packetLoss(a:Sample | undefined, b:Sample):number | undefined {
    if (!a || a.id!==b.id || !Number.isFinite(b.timestamp-a.timestamp) || b.timestamp<=a.timestamp ||
        b.timestamp-a.timestamp>6000 || b.bytesReceived<=a.bytesReceived) return;
    if (a.packetsLost==null || b.packetsLost==null || a.packetsReceived==null || b.packetsReceived==null) return;
    const lost=b.packetsLost-a.packetsLost, received=b.packetsReceived-a.packetsReceived;
    if (lost>=0 && received>=0 && Number.isFinite(lost+received) && lost+received>=30)
      return 100*lost/(lost+received);
  }
  function evidence(history:Evidence, loss:number | undefined, jitterMs:number | undefined) {
    if (loss===undefined) return fresh();
    const bad=loss>=3 || (jitterMs ?? 0)>=60;
    const good=loss<0.5 && (jitterMs ?? 0)<25;
    return {bad:bad?history.bad+1:0,good:good?history.good+1:0};
  }
  function nextLevel(level:number, history:Evidence, elapsed:number) {
    if (elapsed<14000) return level;
    if (history.bad>=2) return Math.max(0,level-1);
    if (history.good>=6) return Math.min(2,level+1);
    return level;
  }

  function labels():Record<Mode,string> {
    return {custom:tr("Personalizado"),auto:tr("Automático"),work:tr("Productividad"),
      fast:tr("Respuesta rápida"),media:tr("Multimedia"),save:tr("Ahorro de datos")};
  }
  function describe(target:Quality) {
    return "factor" in target ? target.factor===1 ? tr("Alta") : target.factor===0.5 ? tr("Media") : tr("Baja") :
      target.kbps+" kb/s · "+target.fps+" fps";
  }
  function playout(manual:number) {
    if (session?.customBuffer) return manual;
    switch (session?.mode) {
      case "fast":return 0;
      case "media":return 100;
      default:return manual;
    }
  }
  function active(s:Session) {
    return session===s && online && !demo && epoch===s.generation;
  }
  function resetMode(s:Session, mode:Mode="custom") {
    s.mode=mode;
    s.customBuffer=false;
    s.automatic=undefined;
    s.history=fresh();
    peer()?.getReceivers?.().forEach(CieloTuning.buffer);
  }
  function refresh(s:Session) {
    const status=document.getElementById("streamStatus");
    if (status) {
      const mode=s.mode==="custom" ? "" : labels()[s.mode];
      const quality=s.automatic ? describe(s.automatic.quality) : "";
      const message=peer()?.getStats ? tr("Midiendo la tasa de bits del vídeo…") : tr("Estadísticas de vídeo no disponibles");
      status.textContent=[s.summary || message,[mode,quality].filter(Boolean).join(" · ")].filter(Boolean).join("\n");
    }
    const button=$("streamHealth");
    button.title=[tr("Vídeo y pantalla"),s.summary].filter(Boolean).join(" · ");
    button.setAttribute("aria-label",[$("state").textContent,button.title].filter(Boolean).join(" · "));
    button.classList.toggle("degraded",s.degraded);
  }
  function halt(s:Session) {
    if (!active(s) || !s.automatic) return;
    resetMode(s);
    refresh(s);
    toast(tr("Se ha detenido el ajuste automático. Revisa la calidad del vídeo."));
    if (activeView==="video") void videoPanel();
  }
  function write(value:Quality) {
    return "factor" in value ? rpc("setStreamQualityFactor",value) : gl("video",value);
  }
  function canAdjust(s:Session, auto:Automatic) {
    return active(s) && s.automatic===auto && peer()===auto.pc && actual.video && !document.hidden &&
      !usbBusy && !changingEDID && !modalAction && hid?.status()==="ready";
  }
  async function adjust(s:Session, auto:Automatic, level:number) {
    if (!canAdjust(s,auto) || s.busy) return;
    s.busy=true;
    try {
      let stream:CometStream | undefined, current:Quality;
      if (jet()) current={factor:await rpc("getStreamQualityFactor")};
      else {
        stream=await gl("stream");
        current={fps:stream.params.desired_fps,kbps:stream.params.h264_bitrate};
      }
      if (!canAdjust(s,auto)) return;
      const target=plan("auto",level,stream);
      if (!same(current,auto.quality) || !target) return halt(s);
      if (!same(current,target)) await write(target);
      if (!active(s) || s.automatic!==auto) return;
      s.history=fresh();
      auto.changed=performance.now();
      auto.level=level;
      auto.quality=target;
      refresh(s);
    } catch {
      halt(s);
    } finally {s.busy=false;}
  }
  async function sample(s:Session) {
    if (!active(s)) return;
    const pc=peer();
    if (s.automatic && (pc!==s.automatic.pc || !pc.getStats)) halt(s);
    if (document.hidden || !actual.video || !pc?.getStats || pc!==s.peer) {
      s.peer=pc;
      s.previous=undefined;
      s.summary=undefined;
      s.degraded=false;
      s.history=fresh();
      refresh(s);
    }
    if (document.hidden || !actual.video || !pc?.getStats) return;
    const stats=await pc.getStats();
    if (!active(s) || pc!==peer() || document.hidden) return;
    let video:Sample | undefined;
    for (const v of stats.values()) {
      if (v.type!=="inbound-rtp" || (v.kind ?? v.mediaType)!=="video" || !Number.isFinite(v.bytesReceived)) continue;
      // Old reports may remain in the map after an SSRC switch.
      const recent=v.lastPacketReceivedTimestamp ?? 0, last=video?.lastPacketReceivedTimestamp ?? 0;
      if (!video || recent>last || (recent===last && v.bytesReceived>video.bytesReceived)) video=v;
    }
    const previous=s.previous;
    s.previous=video;
    const speed=video && CieloTuning.rateMbps(previous,video);
    if (!video || speed==null) {
      s.history=fresh();
      s.summary=video ? undefined : tr("Estadísticas de vídeo no disponibles");
      s.degraded=false;
      refresh(s);
      return;
    }
    const loss=packetLoss(previous,video);
    const jitter=video.jitter!=null && Number.isFinite(video.jitter) ? Math.round(video.jitter*1000) : undefined;
    const parts=[tr("Recibido · {0} Mb/s",speed.toFixed(2))], network=[];
    if (video.framesPerSecond) parts.push(video.framesPerSecond+" fps");
    if (loss!==undefined) network.push(tr("{0} % perdido",loss.toFixed(1)));
    if (jitter!==undefined) network.push(tr("Variación · {0} ms",jitter));
    s.summary=[parts.join(" · "),network.join(" · ")].filter(Boolean).join("\n");
    s.history=evidence(s.history,loss,jitter);
    s.degraded=s.history.bad>=2;
    refresh(s);
    const auto=s.automatic;
    if (!auto) return;
    const level=nextLevel(auto.level,s.history,performance.now()-auto.changed);
    if (level!==auto.level) await adjust(s,auto,level);
  }
  function start() {
    stop();
    $("streamHealth").onclick=()=>videoPanel().catch(err=>toast(errorText(err)));
    $("streamHealth").title=tr("Vídeo y pantalla");
    if (demo) return;
    const s:Session=session={generation:epoch,degraded:false,mode:"custom",busy:false,history:fresh()};
    const poll=async()=>{
      try {await sample(s);}
      catch {
        if (!active(s)) return;
        s.previous=undefined;
        s.history=fresh();
        s.summary=tr("Estadísticas de vídeo no disponibles");
        s.degraded=false;
        refresh(s);
        halt(s);
      }
      if (active(s)) s.timer=setTimeout(poll,2000);
    };
    s.timer=setTimeout(poll,500);
  }
  function stop() {
    if (!session) return;
    clearTimeout(session.timer);
    session=undefined;
    $("streamHealth").classList.remove("degraded");
    $("streamHealth").title="";
    $("streamHealth").removeAttribute("aria-label");
  }
  const warning=()=>tr("La calidad del KVM puede cambiar para todos y se mantendrá al salir.");
  function manualQuality(description:string, action:()=>Promise<unknown>) {
    return confirmed(tr("Calidad de vídeo"),description+". "+warning(),()=>manual(action));
  }
  async function manual(action:()=>Promise<unknown>) {
    const s=session;
    if (!s || !active(s) || s.busy) throw Error(tr("Vuelve a intentarlo en unos segundos."));
    resetMode(s);
    s.busy=true;
    try {await action();} finally {s.busy=false;}
  }
  function display() {
    if (!session) return;
    const meter=el("p",null,"tuningMeter");
    meter.id="streamStatus";
    const slot=el("div");
    slot.id="streamSettings";
    section.append(meter,slot);
    refresh(session);
    if (session.automatic) {
      const s=session;
      const cancel=btn(tr("Detener ajuste automático"),()=>{
        resetMode(s);
        return videoPanel();
      },"secondary");
      cancel.id="streamStop";
      slot.before(cancel);
    }
  }
  function controls(stream?:CometStream) {
    const s=session;
    if (!s || !active(s)) return;
    const slot=$("streamSettings");
    const names=labels();
    const modes=Object.keys(names) as Mode[];
    const canAdapt=!!peer()?.getStats && !!actual.video;
    const select=choices(modes.filter(m=>m!=="auto" || canAdapt || s.automatic).map(m=>[names[m],m]),
      s.mode,tr("Modo de transmisión"));
    select.id="streamMode";
    const preview=el("p");
    const apply=btn(tr("Aplicar modo"),async()=>{
      const mode=select.value as Mode;
      if (mode==="custom") {
        resetMode(s);
        return videoPanel();
      }
      const target=plan(mode,1,stream), pc=peer();
      if (!target || !active(s)) return;
      const adaptive=tr("Cielo ajustará la calidad según la red durante esta sesión.");
      if (!await ask(names[mode],(mode==="auto"?adaptive+" ":"")+warning(),tr("Aplicar"),describe(target)) || !active(s)) return;
      if (s.busy || (mode==="auto" && (!pc?.getStats || pc!==peer() || !actual.video)))
        throw Error(tr("Vuelve a intentarlo en unos segundos."));
      await manual(()=>write(target));
      if (!active(s)) return;
      resetMode(s,mode);
      if (mode==="auto" && pc) {
        s.automatic={pc,quality:target,level:1,changed:performance.now()};
        if (pc!==peer()) return halt(s);
      }
      toast(tr("Modo de transmisión · {0}",names[mode]));
    },"secondary");
    apply.id="streamApply";
    const update=()=>{
      const mode=select.value as Mode;
      const target=plan(mode,1,stream);
      const hints={
        auto:tr("Se adapta a la pérdida de paquetes y a la variación de la red."),
        work:tr("Prioriza la nitidez del texto."),
        fast:tr("Reduce el retardo al mover el puntero."),
        media:tr("Prioriza la fluidez del vídeo."),
        save:tr("Reduce el consumo de datos del vídeo."),
        custom:tr("Ajusta la calidad manualmente. Se conserva el último valor del KVM.")
      };
      preview.textContent=hints[mode];
      if (target && mode!==s.mode) preview.append(el("strong",describe(target)));
      apply.hidden=mode===s.mode;
    };
    select.onchange=update;
    update();
    slot.append(el("h3",tr("Modo de transmisión")),select,preview,apply);
  }
  function manualBuffer() { if (session) session.customBuffer=true; }
  return {bounds,plan,manualBuffer,labels,packetLoss,evidence,nextLevel,playout,start,stop,manualQuality,display,controls};
})();
if (typeof module!=="undefined") module.exports=CieloStreaming;
