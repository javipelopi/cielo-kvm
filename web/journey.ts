"use strict";
const Journey = (() => {
  const version = "0.10.0";
  type Failure = "network"|"trust"|"login"|"model";
  type SessionState = Failure | "controls"|"video"|"ready"|"setup"|"demo";
  interface VideoStat {
    type: string;
    kind?: string;
    nominated?: boolean;
    currentRoundTripTime?: number;
    packetsReceived?: number;
    packetsLost?: number;
    framesPerSecond?: number;
  }
  let failure: Failure | undefined, networkTimer: number | undefined;
  let downSince=0, sessionEpoch=-1, lastAttempt=0, attempts=0;
  const canOpen = () => desktopClient || deviceFeatures().multiSession === true;
  const enabled = () => online && !demo;
  const ready = () => hid?.status() === "ready" && !!actual.video;
  function newSession() {
    dismiss();
    if (desktopClient) return post("newSession");
    return request("newSession");
  }
  function sessions() {
    if (canOpen()) row("plus",tr("Otra sesión"),tr("Abrir otro KVM en una ventana independiente"),newSession).id="newSession";
  }
  function toolRows() {
    if (!demo && DeviceSupport.availableAgent()) row("monitor",tr("Agentes y API"),desktopClient ? tr("Acceso local mediante MCP") : "JetKVM",agents).id="agents";
    if (demo) row("pointer",tr("Reto del puntero"),tr("Pulsa los cuatro objetivos"),Practice.challenge);
    else row("activity",tr("Resolver el problema"),tr("Estado de la sesión e informe"),health);
  }
  function agents() {
    sheet(tr("Agentes y API"));
    if (desktopClient && DeviceSupport.check("client.mcp") && window.openAgentSettings)
      row("sliders",tr("Acceso local mediante MCP"),tr("Solo para esta sesión"),()=>window.openAgentSettings?.());
    if (DeviceSupport.check("agent.console")) {
      exclusive(tr("Acceso del dispositivo"),"jet",tr("Requiere un firmware compatible. Se administra desde JetKVM."));
      p(tr("En la consola del JetKVM, abre Settings → Agents and API. Concede solo el acceso necesario y revócalo al terminar. Nunca pegues el token en el chat."));
      row("external",tr("Consola local"),"JetKVM",localConsole);
    }
  }
  function sessionRows() {
    sessions();
    TestAssistant.entry();
    row("shield",tr("Privacidad y datos"),tr("Cámara, micrófono y preferencias"),privacy).id="privacy";
    if (demo) row("pointer",tr("Reto del puntero"),tr("Pulsa los cuatro objetivos"),Practice.challenge);
    else row("activity",tr("Resolver el problema"),tr("Estado de la sesión e informe"),health).id="health";
    AppUpdates.entry();
  }
  function hub() {
    if (busy) return;
    sheet(tr("Sesiones y privacidad"),"hub");
    sessions();
    TestAssistant.entry();
    if (!verified) row("arrow",tr("Configurar paso a paso"),"LAN · Tailscale",setup).id="guided";
    row("shield",tr("Privacidad y datos"),tr("Cámara, micrófono y preferencias"),privacy).id="privacy";
    row("activity",tr("Resolver el problema"),tr("Estado de la sesión e informe"),health).id="health";
    if (!verified) row("monitor",tr("Mis KVM"),tr("Ver o quitar KVM guardados"),showLibrary);
    row("info",tr("Compatibilidad"),tr("Funciones y accesorios por modelo"),compatibility);
    AppUpdates.entry();
  }
  function setup() {
    if (online || busy || verified) return;
    let network: NetworkName=net, familyMode: ProviderChoice=mode;
    let addr=$("host").value.trim(), os=targetOS, layout: string=activeLayout();
    const pages=[tr("Red y dispositivo"),tr("Dirección del KVM"),tr("Equipo remoto")];
    function show(index: number): void {
      sheet(pages[index],"guided");
      const steps=el("div",null,"journeySteps");
      pages.forEach((name,i)=>{
        const step=el("span", null,i<=index?"filled":"");
        step.title=name;
        steps.append(step);
      });
      section.append(steps);
      let next: () => void;
      if (index===0) {
        p(tr("Conecta el ordenador al KVM con un cable HDMI y un cable USB de datos. Enciende el KVM y termina de configurarlo."));
        const networkChoice=choices([["LAN","lan"],["Tailscale","tail"]],network,tr("Red"));
        const model=choices([[tr("Auto"),"auto"],["Comet","gl"],["JetKVM","jet"]],familyMode,tr("Dispositivo KVM"));
        const hint=el("p");
        const change=()=>{
          network=networkChoice.value==="tail" ? "tail" : "lan";
          familyMode=model.value==="jet" ? "jet" : model.value==="gl" ? "gl" : "auto";
          hint.textContent=network==="tail" ? tr("Conéctate primero a Tailscale. Usa la IP 100.x del KVM o su nombre MagicDNS.") : tr("Conecta este dispositivo a la misma red local que el KVM.");
        };
        model.onchange=networkChoice.onchange=change;
        change(); section.append(hint);
        next=()=>show(1);
      } else if (index===1) {
        p(tr("Escribe la dirección del KVM, no la del ordenador. Omite el nombre de usuario y la contraseña."));
        const input=inputBox(network==="tail" ? "100.80.70.60" : "192.168.1.20",255);
        input.value=addr;
        input.oninput=()=>addr=input.value.trim();
        if (deviceFeatures().httpsOnly) p(tr("Esta versión requiere HTTPS."));
        if (familyMode!=="jet") note("Comet",tr("Selecciona WebRTC (FEC) en la consola del Comet para recibir vídeo."));
        next=()=>{
          addr=input.value.trim();
          if (!/^(?:https?:\/\/)?(?:[\w.-]+|\[[\da-f:]+\])(?::\d{1,5})?\/?$/i.test(addr))
            throw Error(tr("Usa solo la IP o el nombre del KVM y su puerto."));
          if (/^http:\/\//i.test(addr) && (deviceFeatures().httpsOnly || familyMode==="gl"))
            throw Error(tr("Usa HTTPS para proteger tus datos."));
          show(2);
        };
      } else {
        p(tr("Elige el sistema operativo del equipo conectado al KVM. Cielo adaptará las teclas y los atajos."));
        const system=choices(Object.entries(titles).map(([k,v])=>[v,k]),os,tr("Equipo remoto"));
        const updateLayout=layoutPicker(layout,code=>{ layout=code; });
        system.onchange=()=>{
          os=system.value;
          const key: "layout" | `${string}Layout` = os==="mac" ? "layout" : `${os}Layout`;
          layout=opts[key] || "ES";
          updateLayout(layout);
        };
        note(modelName(familyMode)+" · "+(network==="tail"?"Tailscale":"LAN"),addr);
        p(tr("Antes de iniciar sesión, compara la huella del certificado con la que aparece en un dispositivo de confianza."));
        next=()=>{
          if (online || busy || verified) return;
          dismiss();
          changeNet(network,addr);
          mode=familyMode;
          networkChosen=modelChosen=true;
          updateDraft();
          selectOS(os,true);
          setLayout(layout);
          manualSignIn=true;
          $("connect").requestSubmit();
        };
      }
      const proceed=btn(index===2?tr("Verificar y conectar"):tr("Continuar"),next,"primary","arrow");
      proceed.id="guideNext";
      section.append(proceed);
      if (index) section.append(btn(tr("Paso anterior"),()=>show(index-1),"secondary"));
    }
    show(0);
  }
  function privacy() {
    if (busy) return;
    sheet(tr("Privacidad y datos"),"privacy");
    p(tr("No necesitas una cuenta de Cielo. La aplicación se conecta al KVM que elijas y le envía tus credenciales. Tus perfiles y las huellas de los certificados de confianza se guardan en este dispositivo. Cielo no recopila estadísticas de uso."));
    p(tr("El equipo remoto solo recibe vídeo de tu cámara o sonido de tu micro cuando los activas. La práctica sin conexión es local. Tú decides cuándo enviar archivos o texto."));
    if (deviceFeatures().httpsOnly) p(tr("Esta versión requiere HTTPS."));
    else p(tr("Usa HTTPS para proteger tus datos."));
    if (online) {
      for (const k of ["camera","mic"] as const) {
        if (!DeviceSupport.media(k)) continue;
        row(k,k==="camera"?tr("Cámara"):tr("Micro"),want[k]?tr("Apagar ahora"):tr("Apagado"),async ()=>{
          if (want[k]) { want[k]=false; await applyMedia(); if (activeView==="privacy") privacy(); }
        },!!want[k]);
      }
    }
    if (online) forgetPasswordRow();
    if (canUnlock()) p(tr("Android comprueba tu identidad sin enviar tu huella a Cielo. Durante una sesión puedes borrar las contraseñas guardadas en Ajustes."));
    if (!online && !verified) row("lock",tr("Mis KVM"),tr("Ver o quitar KVM guardados"),showLibrary);
    else p(tr("Vuelve a la pantalla de conexión para importar o quitar KVM guardados."));
    heading(tr("Copia de preferencias"));
    p(tr("Guarda la copia en un lugar privado. Contiene nombres, direcciones, atajos, secuencias y perfiles de calibración. No incluye contraseñas, nombres de usuario ni certificados de confianza."));
    row("external",tr("Exportar preferencias"),"JSON",()=>CieloBackup.write(CieloBackup.collect())).id="backup";
    if (!online && !verified) row("plus",tr("Importar preferencias"),"JSON",CieloBackup.read).id="restore";
    heading(tr("Política de privacidad"));
    p(tr("Los datos locales permanecen hasta que los elimines o borres los datos de la aplicación. Los archivos exportados permanecen donde los guardes. No vendemos tus datos."));
    p(tr("El KVM recibe tus datos de conexión, las órdenes y los archivos que le envíes. Si usas HTTP, otras personas de la red podrían leerlos."));
    if (desktopClient) p(tr("Si das acceso por MCP, el cliente local podría enviar capturas de pantalla a su proveedor de IA. Puedes retirarle el acceso cuando quieras."));
    p(tr("Las consultas de privacidad en GitHub son públicas. No incluyas datos personales."));
    section.append(el("code","Cielo KVM · javipelopi\ngithub.com/javipelopi/cielo-kvm/issues"));
  }
  function failed(message: string, auth: boolean) {
    failure=/certific|huella|fingerprint|empreinte|zertifikat|identit|https|tls/i.test(message)?"trust":
      auth?"login":/modelo|model|modell|modèle/i.test(message)?"model":"network";
    $("troubleshoot").hidden=false;
  }
  function reason(): SessionState {
    if (navigator.onLine===false) return "network";
    if (!online) return $("connectMsg").hidden ? "setup" : failure || "setup";
    if (demo) return "demo";
    return hid?.status()!=="ready" ? "controls" : !actual.video ? "video" : "ready";
  }
  async function report() {
    const id=epoch;
    const data: Record<string, unknown>={
      schema:"cielo-diagnostics-v1",version,client:desktopClient?"desktop":"android",
      network:net==="tail"?"tailscale":"lan",model:!online&&!verified&&auto()?"auto":jet()?"jet":"gl",
      state:reason(),target:Object.hasOwn(titles,targetOS)?targetOS:"other",
      controls:enabled()&&hid?.status()==="ready",video:enabled()&&!!actual.video,
      resolution:enabled() ? [$("remote").videoWidth,$("remote").videoHeight] : null,
      reconnectAttempts:enabled()?attempts:0
    };
    const pc=enabled() && call && (isJetCall(call)?call.link?.pc:call.peers?.video?.pc);
    if (pc) try {
      (await pc.getStats()).forEach((stat: VideoStat)=>{
        if (stat.type==="candidate-pair" && stat.nominated && typeof stat.currentRoundTripTime==="number" && Number.isFinite(stat.currentRoundTripTime))
          data.roundTripMs=Math.round(1000*stat.currentRoundTripTime);
        if (stat.type==="inbound-rtp" && stat.kind==="video" && typeof stat.packetsReceived==="number" && stat.packetsReceived>0) {
          if (typeof stat.framesPerSecond==="number" && Number.isFinite(stat.framesPerSecond)) data.fps=Math.round(stat.framesPerSecond);
          if (typeof stat.packetsLost==="number" && Number.isFinite(stat.packetsLost)) data.lossPercent=Math.round(1000*Math.max(0,stat.packetsLost)/(stat.packetsReceived+Math.max(0,stat.packetsLost)))/10;
        }
      });
    } catch (_) { /* No active peer. */ }
    if (id===epoch) return data;
  }
  function health() {
    sheet(tr("Resolver el problema"),"health");
    const why=reason(), help={
      network:net==="tail"?tr("Comprueba que Tailscale esté conectado en ambos extremos. Revisa la IP 100.x y el acceso a la subred."):tr("Comprueba que el KVM esté encendido y en la misma red local que este dispositivo. Revisa el número de puerto."),
      trust:tr("Comprueba el nombre y la huella del certificado en otro dispositivo. Si alguno ha cambiado sin motivo, no continúes."),
      login:tr("Usa la contraseña local del KVM. Comprueba el nombre de usuario y mira si el KVM te pide que apruebes la conexión."),
      model:tr("Selecciona Comet o JetKVM en Conexión. Comprueba que la dirección sea la del KVM."),
      controls:tr("Revisa el cable USB de datos. Asegúrate de que ningún otro cliente tenga el control exclusivo."),
      video:tr("Comprueba el cable HDMI y despierta el ordenador. Verifica que tu red permita tráfico WebRTC."),
      ready:tr("El vídeo y los controles están conectados."),
      setup:tr("Escribe la dirección del KVM, no la del ordenador. Omite el nombre de usuario y la contraseña."),
      demo:tr("Prueba local · sin envío")
    };
    note((online || verified ? modelName(provider):modelName(mode))+" · "+networkName(),help[why]);
    if (why==="video"&&!jet()) p(tr("Selecciona WebRTC (FEC) en la consola del Comet para recibir vídeo."));
    if (enabled()) {
      row("reload",tr("Reconectar ahora"),tr("Apaga la cámara y el micrófono"),()=>{dismiss(); reconnect(true);}).id="recover";
      row("activity",tr("Diagnóstico"),"WebRTC · USB",DeviceSupport.driver().diagnostics);
    } else if (!verified && !online) row("arrow",tr("Configurar paso a paso"),"",setup);
    row("external",tr("Informe sin identificadores"),tr("Revisar antes de guardar"),async ()=>{
      const panel=panelNumber, data=await report();
      if (!data || panel!==panelNumber) return;
      if (await ask(tr("Informe sin identificadores"),tr("El informe no incluye direcciones, nombres, contraseñas, capturas de pantalla ni registros. Cielo no lo envía automáticamente."),tr("Guardar"),JSON.stringify(data,null,2)))
        await CieloBackup.write(data,true);
    }).id="report";
  }
  function reconnect(force=false) {
    if (!enabled() || document.hidden || (!force && (ready() || hid?.status()==="closed" || activeView || navigator.onLine===false))) return;
    if (busy || usbBusy || changingEDID || writingText || modalAction) {
      if (force) toast(tr("Espera a que termine la transferencia."));
      return;
    }
    const flags=window.detachDisplay();
    if (flags<0) return;
    lastAttempt=Date.now();
    attempts++;
    closeTrack();
    resumeDisplay(flags);
    sessionEpoch=epoch;
    downSince=0;
  }
  let checking=false, checkedAt=0;
  const canSwitch=()=>allowHandoff && !clip && enabled() && !document.hidden && navigator.onLine!==false &&
    !busy && !usbBusy && !changingEDID && !writingText && !modalAction && !activeView &&
    hid?.status()!=="ready" && !actual.video;
  async function tryAlternate() {
    const id=epoch;
    const host=profiles[profileKey()]?.host;
    const current=host && matchingItem(host);
    const other=current && partner(current,savedList());
    if (!current || !other || checking) return;
    checkedAt=Date.now();
    checking=true;
    try {
      const [here,there]=await Promise.all([routeAvailable(current),routeAvailable(other)]);
      if (id!==epoch || here || !there || !canSwitch()) return;
      const latest=matchingItem(host), peer=latest && partner(latest,savedList());
      if (!peer || !sameEndpoint(peer,other) || peer.provider!==provider) return;
      closeSession();
      chooseItem(peer,true,true);
      allowHandoff=true;
      toast(tr("Red cambiada a {0}. Vuelve a iniciar sesión.",routeLabel(peer)));
    } finally { checking=false; }
  }
  function watch() {
    if (!enabled()) return;
    if (sessionEpoch!==epoch) { sessionEpoch=epoch; lastAttempt=attempts=downSince=0; }
    if (ready()) { downSince=attempts=checkedAt=0; return; }
    const closed=hid?.status()==="closed";
    if (!downSince) downSince=Date.now();
    if (Date.now()-downSince>6500 && Date.now()-checkedAt>30000 && canSwitch())
      void tryAlternate();
    if (closed || checking) return;
    // Let the adapters try first. Recreate stuck WebRTC and HID channels at most twice.
    if (CieloCore.session_retry(attempts, Date.now()-downSince, Date.now()-lastAttempt)) reconnect();
  }
  function init() {
    window.addEventListener("storage",event=>{
      if (event.key==="library" && !busy && !online && !verified) {
        updateLibrary();
        $("firstRun").hidden=!!savedList().length;
      }
    });
    $("hub").onclick=hub;
    $("firstRun").onclick=setup;
    $("troubleshoot").onclick=health;
    const resumed=()=>{
      if (!enabled() || document.hidden) return;
      const id=epoch;
      clearTimeout(networkTimer);
      networkTimer=setTimeout(()=>{if (epoch===id && attempts<2) reconnect();},2600);
    };
    window.addEventListener("offline",()=>{if (enabled()) keys?.releaseAll();});
    window.addEventListener("online",resumed);
    navigator.connection?.addEventListener?.("change",resumed);
    document.addEventListener("visibilitychange",resumed);
    setInterval(watch,1800);
  }
  return {version,init,setup,privacy,agents,failed,sessionRows,toolRows,report,health};
})();
