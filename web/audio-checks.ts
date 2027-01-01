"use strict";
// The diagnostics watch existing tracks. Only an explicit local test can
// open another microphone, and that stream never goes to a peer connection.
const AudioChecks = (() => {
  type JetState=JetResponses["getMicrophoneState"];
  interface Options {
    mic():MediaStream | undefined;
    pc():RTCPeerConnection | undefined;
    jetState?():Promise<JetState>;
    configureSink(audio:HTMLAudioElement):Promise<void>;
    openMic():Promise<MediaStream>;
    beginTest():Promise<void>;
    endTest():void;
  }
  function text(node:HTMLElement, value:string) {
    if (node.textContent!==value) node.textContent=value;
  }
  function channel(label:string, input:boolean) {
    const box=el("div",null,"audioCheck"), meter=el("meter"), info=el("div","","sub"), packets=el("small");
    meter.setAttribute("aria-label",label);
    box.append(el("strong",label),meter,info,packets);
    let track:MediaStreamTrack | undefined, source:MediaStreamAudioSourceNode | undefined;
    let analyser:AnalyserNode | undefined, signal=0, lastCount:number | undefined, changed=0;
    const data=new Float32Array(2048);
    function detach() {
      source?.disconnect();
      source=analyser=track=undefined;
      signal=meter.value=0;
    }
    function sample(context:AudioContext | undefined, current:MediaStreamTrack | undefined, on:boolean) {
      if (track!==current) {
        detach();
        track=current;
        if (track && context && track.readyState==="live") {
          try {
            // Never connect this probe to the speakers or change the call's playback graph.
            source=context.createMediaStreamSource(new MediaStream([track]));
            analyser=context.createAnalyser();
            analyser.fftSize=data.length;
            source.connect(analyser);
          } catch { analyser=undefined; }
        }
      }
      let note="",level=0;
      if (!on) note=tr("Desactivado");
      else if (!track) note=tr("Esperando audio…");
      else if (track.readyState==="ended") note=tr("La pista de audio se ha detenido.");
      else if (track.muted || !track.enabled) note=tr("La pista está silenciada.");
      else if (!analyser || context?.state!=="running") note=tr("Medidor no disponible");
      else {
        analyser.getFloatTimeDomainData(data);
        let peak=0;
        for (const value of data) peak=Math.max(peak,Math.abs(value));
        level=Math.max(0,Math.min(1,1+Math.log10(peak)/3));
        if (level>0) signal=performance.now()+1500;
        note=signal>performance.now() ? tr("Se detecta sonido") : tr("Sin sonido");
      }
      if (!input && current?.readyState==="live" && ($("sound").paused || $("sound").muted || !$("sound").volume))
        note=tr("La reproducción está en pausa o silenciada.");
      meter.value=level;
      text(info,input && track?.label ? track.label+" · "+note : note);
    }
    function update(count?:number) {
      if (count!==lastCount) changed=performance.now();
      lastCount=count;
      if (count===undefined) return text(packets,"");
      const total=input ? tr("Paquetes enviados · {0}",count) : tr("Paquetes recibidos · {0}",count);
      text(packets,performance.now()-changed>3000 ? total+" · "+tr("Sin paquetes nuevos") : total);
    }
    return {box,sample,update,detach};
  }

  function usbStatus(state:JetState) {
    if (state.enabled===false || state.active===false) return tr("Activa el micrófono USB en JetKVM.");
    if (state.error || state.open===false) return tr("JetKVM no ha podido abrir el micrófono USB.");
    if (state.sharing===false) return tr("JetKVM no está recibiendo el audio del micrófono.");
    if (state.hostListening===false) return tr("El equipo remoto no está usando el micrófono USB. Selecciónalo en la llamada.");
    if (state.hostListening && state.muted) return tr("El equipo remoto ha silenciado el micrófono USB.");
    const lines=[];
    if (state.hostListening) {
      lines.push(tr("El equipo remoto está usando el micrófono USB."));
      if (Number.isFinite(state.volumeDb)) lines.push(state.volumeDb+" dB");
    }
    if (state.sharing && Number.isSafeInteger(state.packets)) {
      lines.push(tr("Paquetes recibidos por JetKVM · {0}",state.packets));
      if (state.lost && Number.isSafeInteger(state.lost)) lines.push(tr("Paquetes perdidos · {0}",state.lost));
    }
    return lines.join(" · ");
  }
  function guide() {
    const help=el("details");
    help.append(el("summary",tr("Si no oyes o no te oyen")),el("p",tr("Prueba con y sin los auriculares Bluetooth. Si el resultado cambia, revisa el dispositivo seleccionado y los permisos del micrófono.")));
    if (!demo) {
      help.append(el("p",jet()
        ? tr("Activa Audio y Micrófono en la configuración USB de JetKVM. En el equipo remoto y en la llamada, elige la salida y el micrófono USB de JetKVM.")
        : tr("En el equipo remoto y en la llamada, elige la salida HDMI de la pantalla del Comet y Comet Microphone. Si no aparece el micro, comprueba el cable USB de datos.")));
      if (targetOS==="mac") {
        help.append(el("p",jet()
          ? tr("En el Mac remoto, la salida USB puede llamarse «Playback Inactive».")
          : tr("En el Mac remoto, el micro puede llamarse «Capture Inactive». Si no oyes nada, cambia a los altavoces internos y vuelve a elegir HDMI.")),
          el("p",tr("Fuera de la llamada, abre QuickTime en el Mac remoto. En Archivo → Nueva grabación de audio, elige el micro USB. Graba tu voz y escucha el resultado.")));
      }
    }
    return help;
  }

  // Use an audio element for both tests so a selected speaker also receives
  // the tone on systems where AudioContext cannot choose an output device.
  function tone() {
    const rate=16000, samples=rate/2, wave=new DataView(new ArrayBuffer(44+samples*2));
    const tag=(offset:number,s:string)=>Array.from(s).forEach((c,i)=>wave.setUint8(offset+i,c.charCodeAt(0)));
    tag(0,"RIFF"); wave.setUint32(4,36+samples*2,true); tag(8,"WAVEfmt ");
    wave.setUint32(16,16,true); wave.setUint16(20,1,true); wave.setUint16(22,1,true);
    wave.setUint32(24,rate,true); wave.setUint32(28,rate*2,true); wave.setUint16(32,2,true);
    wave.setUint16(34,16,true); tag(36,"data"); wave.setUint32(40,samples*2,true);
    for (let i=0;i<samples;i++) {
      const fade=Math.min(1,i/300,(samples-i)/1800);
      wave.setInt16(44+2*i,3400*fade*Math.sin(2*Math.PI*580*i/rate),true);
    }
    return new Blob([wave],{type:"audio/wav"});
  }

  function mount(root:HTMLElement, options:Options) {
    const box=el("div",null,"audioChecks"), mic=channel(tr("Micrófono local"),true), speaker=channel(tr("Sonido del KVM"),false);
    const usb=el("div","","sub"), status=el("div","","audioCheckStatus"), privacy=el("p");
    const actions=el("div",null,"audioTestActions");
    const listen=btn("",()=>run(false),"secondary"), speak=btn("",()=>run(true),"secondary");
    listen.id="testSpeaker";
    speak.id="testMic";
    status.setAttribute("role","status");
    actions.append(listen,speak);
    box.append(mic.box);
    if (!demo) box.append(speaker.box,usb);
    box.append(actions,status,privacy,guide());
    root.append(box);

    let closed=false, context:AudioContext | undefined, local:MediaStream | undefined;
    let checking:RTCPeerConnection | undefined, polling=false;
    let cancel:(()=>void) | undefined;
    function levels() {
      const input=(local || options.mic())?.getAudioTracks()[0];
      const remote=$("sound").srcObject;
      const output=!demo && want.speaker && remote instanceof MediaStream ? remote.getAudioTracks()[0] : undefined;
      if ((input || output) && !context) {
        try { context=new AudioContext(); } catch { /* The call can still work without meters. */ }
      }
      mic.sample(context,input,!!(local || want.mic));
      speaker.sample(context,output,!!want.speaker);
      text(privacy,!demo && want.mic
        ? tr("Micro está activo. Para una prueba privada, apágalo en todas las sesiones. Oirás la grabación tras 5 segundos.")
        : tr("La grabación de 5 segundos se reproduce aquí y se descarta. Para una prueba privada, apaga Micro en las demás sesiones."));
    }
    async function stats() {
      if (demo) return;
      const pc=options.pc();
      if (pc!==checking) {
        mic.update();
        speaker.update();
        checking=pc;
      }
      if (!want.mic && !want.speaker) {
        mic.update();
        speaker.update();
        return;
      }
      if (!pc?.getStats || polling) return;
      polling=true;
      try {
        const report=await pc.getStats();
        if (closed || options.pc()!==pc) return;
        let sent:number | undefined, received:number | undefined;
        report.forEach(row=>{
          if ((row.kind ?? row.mediaType)!=="audio") return;
          if (row.type==="outbound-rtp" && Number.isFinite(row.packetsSent)) sent=(sent ?? 0)+row.packetsSent;
          if (row.type==="inbound-rtp" && Number.isFinite(row.packetsReceived)) received=(received ?? 0)+row.packetsReceived;
        });
        mic.update(want.mic ? sent : undefined);
        speaker.update(want.speaker ? received : undefined);
      } catch { mic.update(); speaker.update(); }
      finally { polling=false; }
    }
    let reading=false;
    async function host() {
      if (!want.mic || !options.jetState || !jet() || demo) return text(usb,"");
      if (reading) return;
      reading=true;
      const pc=options.pc();
      try {
        const state=await options.jetState();
        if (!closed && options.pc()===pc && want.mic) text(usb,usbStatus(state));
      } catch { text(usb,""); }
      finally { reading=false; }
    }
    function controls(recording?:boolean) {
      listen.disabled=recording===true;
      speak.disabled=recording===false || typeof MediaRecorder==="undefined";
      text(listen,recording===false ? tr("Detener") : tr("Probar altavoz"));
      text(speak,recording===true ? tr("Detener") : tr("Grabar y escuchar"));
      text(status,typeof MediaRecorder==="undefined" ? tr("Este dispositivo no permite grabar la prueba.") : "");
    }
    async function run(record:boolean) {
      if (closed) return;
      if (cancel) return cancel();
      const player=el("audio");
      let recorder:MediaRecorder | undefined, url="", duration=0, countdown=0, guard=0;
      const finish=(message="")=>{
        if (cancel!==stop) return;
        cancel=undefined;
        clearTimeout(duration);
        clearInterval(countdown);
        clearTimeout(guard);
        if (recorder?.state==="recording") recorder.stop();
        local?.getTracks().forEach(t=>t.stop());
        local=undefined;
        player.onended=player.onerror=null;
        player.pause();
        player.removeAttribute("src");
        player.load();
        if (url) URL.revokeObjectURL(url);
        options.endTest();
        controls();
        if (message) text(status,message);
      };
      const stop=()=>finish();
      cancel=stop;
      const playbackError=()=>finish(tr("Comprueba la salida de audio y vuelve a probar."));
      const recordError=()=>finish(tr("No se pudo acceder al micrófono. Comprueba el permiso de Cielo y el dispositivo de audio."));
      function play(blob:Blob) {
        if (cancel!==stop) return;
        text(status,record ? tr("Escucha tu grabación…") : tr("Reproduciendo el tono…"));
        player.onended=stop;
        player.onerror=playbackError;
        player.src=url=URL.createObjectURL(blob);
        void player.play().catch(playbackError);
      }
      controls(record);
      text(status,tr("Preparando la prueba…"));
      guard=setTimeout(()=>finish(tr("La prueba ha tardado demasiado. Vuelve a intentarlo.")),45000);
      try {
        void context?.resume().catch(()=>{});
        await options.beginTest();
        if (cancel!==stop) return;
        await options.configureSink(player);
      } catch { return playbackError(); }
      if (cancel!==stop) return;
      if (!record) return play(tone());
      try {
        let stream=options.mic();
        if (!stream) {
          stream=await options.openMic();
          if (cancel!==stop) return stream.getTracks().forEach(t=>t.stop());
          local=stream;
        }
        const track=stream.getAudioTracks()[0];
        if (!track || track.readyState!=="live") return recordError();
        const chunks:Blob[]=[];
        recorder=new MediaRecorder(new MediaStream([track]));
        recorder.ondataavailable=event=>{ if (cancel===stop && event.data.size) chunks.push(event.data); };
        recorder.onerror=recordError;
        recorder.onstop=()=>{
          if (cancel!==stop) return;
          if (!chunks.length || remaining>0) return recordError();
          play(new Blob(chunks,{type:chunks[0].type}));
        };
        recorder.start();
        let remaining=5;
        const tick=()=>text(status,tr("Habla ahora · {0} s",remaining));
        tick();
        countdown=setInterval(()=>{ if (--remaining>0) tick(); },1000);
        duration=setTimeout(()=>{
          remaining=0;
          clearInterval(countdown);
          if (recorder?.state==="recording") recorder.stop();
          local?.getTracks().forEach(t=>t.stop());
          local=undefined;
        },5000);
      } catch { recordError(); }
    }
    controls();
    levels();
    void stats();
    void host();
    const meterTimer=setInterval(levels,100), packetTimer=setInterval(stats,1000), jetTimer=setInterval(host,1500);
    return ()=>{
      closed=true;
      clearInterval(meterTimer);
      clearInterval(packetTimer);
      clearInterval(jetTimer);
      cancel?.();
      mic.detach();
      speaker.detach();
      void context?.close().catch(()=>{});
      box.remove();
    };
  }
  return {mount,tone};
})();
