"use strict";
// Per-device controls. A schedule records a preference, never permission to
// start moving a pointer after a sign-in, tab change or display hand-off.
const CieloTuning = (() => {
  type Axis = "normal"|"both"|"x"|"y";
  type Toggle = "fastKeys"|"hideCursor"|"right";
  type Motion = {relative: true} | {relative: false; x: number; y: number};
  interface ArmedSchedule {session: CieloHidSession; generation: number; timer: number}
  interface VideoSample {
    id: string | number;
    timestamp: number;
    bytesReceived: number;
  }
  const pick = <T extends string | number>(v: unknown, list: readonly T[], fallback: T): T =>
    list.find(item => item===v) ?? fallback;
  const time = (t: unknown): t is string => typeof t === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t);
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const angles = [0, 90, 180, 270], fecLevels = [5, 10, 15, 20], delays = [30, 60, 120, 300, 600];
  const weekdays = [1, 2, 3, 4, 5, 6, 0];
  const axes: Axis[] = ["normal","both","x","y"];
  function record(data: unknown): Record<string,unknown> {
    return data && typeof data==="object" && !Array.isArray(data) ? data as Record<string,unknown> : {};
  }
  function clean(data: unknown = null) {
    const v = record(data), {start,end,idle,days:selection} = record(v.schedule);
    const days = Array.isArray(selection) ? weekdays.filter(day => selection.includes(day)) : [];
    const valid = time(start) && time(end) && start !== end;
    return {
      liveKeyboard:v.liveKeyboard===true, liveMask:v.liveMask===true,
      liveVisibility:pick(v.liveVisibility,["auto","always","hidden"] as const,"auto"),
      angle:pick(v.angle, angles, 0), fec:pick(v.fec, fecLevels, 20),
      buffer:pick(v.buffer, [-1, 0, 100], -1), fastKeys:v.fastKeys === true,
      hideCursor:v.hideCursor === true, right:v.right === true,
      rate:typeof v.rate==="number" && Number.isInteger(v.rate) && v.rate>=1 && v.rate<=20 ? v.rate : 5,
      axis:pick(v.axis, axes, "normal"),
      schedule:{days:days.length ? days : [1,2,3,4,5], start:valid ? start : "09:00",
        end:valid ? end : "17:00", idle:pick(idle, delays, 60)}
    };
  }
  function storageKey(item: Pick<SavedDevice,"network"|"provider"|"host">) {
    return "tuning." + item.network + "." + item.provider + "." + addressKey(item.host);
  }
  // Overnight ranges belong to the day on which they start. Use wall-clock
  // minutes for scheduling and monotonic time for inactivity.
  const core: CieloExports = typeof module === "undefined" ? CieloCore : require("./core.js");
  function scheduled(schedule: ReturnType<typeof clean>["schedule"], date: Date) {
    const days = schedule.days.reduce((mask: number, day: number) => mask | (1 << day), 0);
    return !!core.session_scheduled(days, minutes(schedule.start), minutes(schedule.end),
      date.getDay(), date.getHours() * 60 + date.getMinutes());
  }
  function inverse(angle: number, x: number, y: number): [number, number] {
    const pair = core.pointer_rotate(angle, x, y);
    return [pair >> 16, (pair << 16) >> 16];
  }
  function wheel(axis: Axis, rate: number, x: number, y: number, carry=[0,0]) {
    // Carry fifths of a tick so low speed still works with notched wheels.
    return [x,y].map((delta,i)=>{
      const inverted = axis === "both" || axis === (i ? "y" : "x");
      const ticks = (inverted ? -delta : delta) * rate + carry[i];
      carry[i] = ticks % 5;
      return Math.max(-127,Math.min(127,Math.trunc(ticks/5))) || 0;
    });
  }
  function modKey(code: string, swap: boolean) {
    if (!swap) return code;
    return code.replace(/^(Meta|Control)/, m => m === "Control" ? "Meta" : "Control");
  }
  function rateMbps(a: VideoSample | undefined, b: VideoSample): number | null {
    if (!a || !b || a.id !== b.id || b.timestamp <= a.timestamp || b.bytesReceived < a.bytesReceived) return null;
    const rate = 8*(b.bytesReceived-a.bytesReceived)/(b.timestamp-a.timestamp)/1000;
    return Number.isFinite(rate) ? rate : null;
  }

  let config=clean(), key: string | null = null, idleSince=0;
  let armed: ArmedSchedule | null = null, latest: Motion | null = null;
  let badge: HTMLButtonElement | null = null;
  const modifiers = new Map<string,boolean>(), carry=[0,0];
  const turned = () => config.angle === 90 || config.angle === 270;
  const button = (name: string) => !config.right ? name : name === "left" ? "right" : name === "right" ? "left" : name;
  function activity(kind?: string, x?: number, y?: number) {
    idleSince = performance.now();
    if (kind === "absolute" && typeof x==="number" && typeof y==="number") latest = {relative:false,x,y};
    else if (kind === "relative") latest = {relative:true};
  }
  function reset() {
    modifiers.clear();
    carry.fill(0);
    activity();
  }
  function physical(code: string, down: boolean) {
    activity();
    if (!keys) return;
    if (!config.fastKeys) return keys.physical(code, down);
    // Hold physical modifiers locally and send a complete chord with each
    // non-modifier press, so a missing key-up never leaves a key repeating.
    if (/^(Meta|Alt|Shift|Control)(Left|Right)$/.test(code)) {
      if (down) modifiers.set(code, false);
      else {
        const alone = modifiers.get(code) === false;
        modifiers.delete(code);
        if (alone) keys.combo([code]);
      }
    } else if (down) {
      for (const mod of modifiers.keys()) modifiers.set(mod, true);
      keys.combo([...modifiers.keys(),code]);
    }
  }
  function input(kind: unknown, x: unknown, y: unknown) {
    if (!hid) return false;
    activity();
    if (kind === "button" && typeof x==="string" && typeof y==="boolean")
      return hid.button(button(x),y);
    if (typeof x!=="number" || typeof y!=="number" || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (kind === "move") return movePointer(...inverse(config.angle,x,y));
    if (kind === "wheel") {
      const [dx,dy] = wheel(config.axis,config.rate,x,y,carry);
      if (dx || dy) return hid.wheel(dx,dy);
    }
  }
  function orient() {
    const area = $("screen");
    const stage = demo ? $("pad") : $("remote");
    const swap = turned();
    Object.assign(stage.style, {
      width:swap ? area.clientHeight+"px" : "", height:swap ? area.clientWidth+"px" : "",
      inset:config.angle ? "50% auto auto 50%" : "",
      transform:config.angle ? "translate(-50%, -50%) rotate("+config.angle+"deg)" : ""
    });
    area.classList.toggle("hideLocalCursor",config.hideCursor);
  }
  function buffer(receiver: RTCRtpReceiver) {
    if (receiver?.track?.kind !== "video" || !("jitterBufferTarget" in receiver)) return;
    const delay=CieloStreaming.playout(config.buffer);
    try {receiver.jitterBufferTarget = delay === -1 ? null : delay;} catch (_) {}
  }
  // Share how the computer is controlled, but keep jitter, FEC and
  // idle schedules on their original network. Never copy session consent.
  function shareInput(from:SavedDevice,to:SavedDevice) {
    const source=get(storageKey(from),null);
    if (!source) return;
    const {angle,fastKeys,hideCursor,right,rate,axis,liveKeyboard,liveMask,liveVisibility}=clean(source);
    const destination=storageKey(to);
    save(destination,{...clean(get(destination,null)),angle,fastKeys,hideCursor,right,rate,axis,liveKeyboard,liveMask,liveVisibility});
  }
  function store() {
    config = clean(config);
    if (!key) return;
    save(key, config);
    const item=matchingItem(profiles[profileKey()].host);
    const peer=item && partner(item,savedList());
    if (item && peer && key===storageKey(item)) shareInput(item,peer);
  }
  function setKeyboard(liveKeyboard:boolean, liveMask:boolean, liveVisibility:typeof config.liveVisibility) {
    config = {...config,liveKeyboard,liveMask,liveVisibility};
    store();
  }
  function start() {
    stop();
    CieloStreaming.start();
    const host = profiles[profileKey()]?.host;
    key = !demo && host ? storageKey({network:net,provider,host}) : null;
    config = clean(key && get(key,null) || {axis:opts.reverse ? "both" : "normal", hideCursor:!desktopClient});
    const session = hid;
    if (!session) return;
    session.onActivity = (...args) => { if (session === hid) activity(...args); };
    orient();
  }
  function disarm() {
    clearInterval(armed?.timer);
    armed = null;
    badge?.remove();
    badge = null;
  }
  function stop() {
    CieloStreaming.stop();
    disarm();
    latest = key = null;
    reset();
  }
  function tick() {
    if (!armed) return;
    if (!online || !keys || armed.generation !== epoch || armed.session !== hid) return disarm();
    if (document.hidden || !document.hasFocus() || activeView || !actual.video || hid.status() !== "ready" ||
        writingText || LiveKeyboard.busy || usbBusy || changingEDID || modifiers.size || keys.held.size || keys.latched.size ||
        !hid.idle?.() || !$("track").hidden || !$("keys").hidden || !scheduled(config.schedule,new Date())) {
      activity();
      return;
    }
    if (!latest || performance.now() - idleSince < config.schedule.idle*1000) return;
    activity();
    if (latest.relative === true) {
      if (jet() && !demo && !jetUSB?.relative_mouse) return;
      if (hid.relative(1,0) && armed?.session === hid) hid.relative(-1,0);
    } else {
      const {x,y} = latest;
      const width = demo ? $("pad").clientWidth : $("remote").videoWidth;
      if (!width) return;
      const nudge = Math.min(1024,Math.ceil(2*65536/width));
      // Both packets leave in the same turn. Never enqueue a stale return
      // movement after the user resumes control or changes sessions.
      if (hid.move(x + (x > 0 ? -nudge : nudge),y) !== false && hid.flush() !== false && armed?.session === hid) {
        hid.move(x,y);
        hid.flush();
        if (demo) {
          // The two synthetic packets may render on the same frame.
          $("lastKey").textContent=tr("Movimiento de prueba · sin clic");
          badge?.animate([{background:"#37a393"},{background:"#163430"}],{duration:1000});
        }
      }
    }
  }
  function arm() {
    disarm();
    if (!hid || !online) return;
    activity();
    armed = {session:hid,generation:epoch,timer:setInterval(tick,1000)};
    badge = btn("",schedulePanel,"round","mouse");
    badge.id = "jiggleStatus";
    badge.title = tr("Movimiento programado · Ajustar o detener");
    badge.setAttribute("aria-label",badge.title);
    $("live").before(badge);
  }
  function schedulePanel() {
    sheet(tr("Movimiento programado"),"jiggle");
    const s = config.schedule;
    if (armed) {
      const stopButton = btn(tr("Detener movimiento"),()=>{disarm();schedulePanel();},"secondary");
      stopButton.id = "jiggleStop";
      section.append(stopButton);
    }
    p(tr("Mueve el puntero una vez. Tras el intervalo de inactividad, Cielo lo moverá un poco y lo devolverá a su sitio sin hacer clic."));
    heading(tr("Días de inicio"));
    const days = new Set(s.days);
    const group = el("div",null,"tuningDays");
    for (const day of weekdays) {
      const date = new Date(2023,0,1+day);
      const label = (weekday: "long"|"short") =>date.toLocaleDateString(CieloI18n.language,{weekday});
      const toggle = btn(label("short"),()=>{
        if (days.has(day)) days.delete(day); else days.add(day);
        toggle.setAttribute("aria-pressed", String(days.has(day)));
      });
      toggle.dataset.day=String(day);
      toggle.setAttribute("aria-label",label("long"));
      toggle.setAttribute("aria-pressed",String(days.has(day)));
      group.append(toggle);
    }
    section.append(group);
    const times=el("div",null,"tuningTimes");
    function field(title: string, value: string, id: string) {
      const label=el("label",title),input=el("input",null,"toolInput");
      Object.assign(input,{id,type:"time",value,required:true});
      label.append(input);
      times.append(label);
      return input;
    }
    const from=field(tr("Desde"),s.start,"jiggleFrom"), to=field(tr("Hasta"),s.end,"jiggleTo");
    section.append(times);
    const hint=el("p");
    const updateTime=()=>{hint.textContent=from.value>to.value ? tr("Termina al día siguiente · hora local") : tr("Hora local");};
    from.oninput=to.oninput=updateTime;
    updateTime();
    section.append(hint);
    heading(tr("Intervalo de inactividad"));
    const interval=choices(delays.map(n=>[n<60 ? n+" s" : n/60+" min",n]),s.idle,tr("Intervalo de inactividad"));
    interval.id="jiggleInterval";
    p(tr("El puntero solo se mueve si la sesión está visible y activa. Se detiene si abres un panel o pierdes la conexión. Activa el movimiento en cada sesión nueva."));
    const action=btn(armed ? tr("Actualizar horario") : tr("Activar en esta sesión"),()=>{
      if (!days.size || !time(from.value) || !time(to.value) || from.value===to.value)
        throw Error(tr("Elige al menos un día. Las horas de inicio y fin deben ser distintas."));
      config.schedule={days:[...days], start:from.value, end:to.value, idle:+interval.value};
      store();
      arm();
      dismiss();
      toast(tr("Horario activado. Mueve el puntero por la pantalla remota."));
    },"primary");
    action.id="jiggleApply";
    section.append(action);
  }

  function entry() {
    row("sliders",tr("Controles y ancho de banda"),
      armed ? tr("Movimiento programado activado") : tr("Ratón, teclado y vídeo"),panel).id="tuningTool";
  }
  function panel() {
    sheet(tr("Controles y ancho de banda"),"tuning");
    row("activity",tr("Ancho de banda y pantalla"),tr("Calidad, latencia y giro del vídeo"),videoPanel).id="tuneVideo";
    heading(tr("Ratón"));
    const s = config.schedule;
    row("mouse",tr("Movimiento programado"), (armed ? tr("Activo") : tr("Desactivado")) + " · " + s.start+" – "+s.end,
      schedulePanel,!!armed).id="jiggleTool";
    function toggle(id: string, ic: string, label: string, detail: string, field: Toggle, negative=false) {
      const b = row(ic,label,detail,()=>{
        config[field]=!config[field];
        store();
        orient();
        const active = config[field]!==negative;
        if (b.lastElementChild) b.lastElementChild.outerHTML=icon(active?"check":"plus");
        b.setAttribute("aria-pressed",String(active));
        sync();
      },config[field]!==negative);
      b.id=id;
      b.setAttribute("aria-pressed",String(config[field]!==negative));
    }
    toggle("localCursor","eye",tr("Mostrar cursor local"),tr("Ratón físico"),"hideCursor",true);
    toggle("primaryClick","pointer",tr("Botón principal derecho"),tr("Intercambia los clics izquierdo y derecho"),"right");
    row("mouse",tr("Ratón relativo"),tr("Panel táctil para la BIOS y equipos sin ratón absoluto"),openTrack);
    const scroll=el("label",tr("Velocidad de desplazamiento"),"tuningSlider");
    const output=el("output"), slider=el("input");
    Object.assign(slider,{type:"range",min:1,max:20,value:config.rate,id:"scrollSpeed"});
    const updateScrollLabel=()=>{output.value=(+slider.value/5).toFixed(1)+"×";};
    slider.onchange=()=>{config.rate=+slider.value;store();};
    slider.oninput=updateScrollLabel;
    updateScrollLabel();
    scroll.append(output,slider);
    section.append(scroll);
    const axis=choices([[tr("Desplazamiento normal"),"normal"],[tr("Invertir vertical"),"y"],
      [tr("Invertir horizontal"),"x"],[tr("Invertir ambos ejes"),"both"]],config.axis,tr("Dirección de desplazamiento"));
    axis.id="scrollDirection";
    axis.onchange=()=>{config.axis=pick(axis.value,axes,"normal");store();};
    heading(tr("Teclado"));
    LiveKeyboard.settingsRow();
    toggle("fastKeys","keyboard",tr("Soltar teclas al instante"),tr("Evita que se repitan las teclas si la conexión falla. No podrás mantenerlas pulsadas."),"fastKeys");
    row("keyboard",tr("Teclado virtual"),layoutName(),()=>{dismiss();keyboard();},!$("keys").hidden);
    if (targetOS==="mac") row("keyboard", tr("Intercambiar ⌘ y Ctrl"),tr("En el teclado físico"),()=>{
      opts.ctrl=!opts.ctrl;save("opts",opts);panel();
    },!!opts.ctrl);
  }

  function display() {
    CieloStreaming.display();
    heading(tr("Giro de la imagen local"));
    const rotation=el("div",null,"switch");
    rotation.id="localRotation";
    for (const degrees of angles) {
      const b=btn(degrees+"°",()=>{
        config.angle=degrees;
        store();
        for (const el of rotation.children) {
          el.setAttribute("aria-pressed",String(el===b));
          el.classList.toggle("chosen",el===b);
        }
        orient();
        refitDisplay();
        sync();
      },degrees===config.angle?"chosen":"");
      b.setAttribute("aria-pressed",String(degrees===config.angle));
      rotation.append(b);
    }
    section.append(rotation);
  }

  function displayAdvanced() {
    if (demo) return;
    const pc=call?.peers?.video?.pc;
    const receiver=pc?.getReceivers?.().find(r=>r.track?.kind==="video");
    if (receiver && "jitterBufferTarget" in receiver) {
      heading(tr("Latencia de reproducción"));
      const select=choices([[tr("Automático"),-1],[tr("Respuesta rápida"),0],[tr("Imagen fluida"),100]],
        CieloStreaming.playout(config.buffer),tr("Latencia de reproducción"));
      select.id="playout";
      select.onchange=()=>{
        config.buffer=pick(+select.value,[-1,0,100],-1);
        store();
        CieloStreaming.manualBuffer();
        buffer(receiver);
      };
    }
    if (!DeviceSupport.check("video.fec")) return;
    exclusive(tr("Paquetes FEC"),"gl",tr("Más redundancia ayuda a compensar la pérdida de paquetes, pero consume más datos."));
    const fec=choices(fecLevels.map(n=>[n+" %",n]),config.fec,tr("Paquetes FEC"));
    fec.id="fecLevel";
    const apply=btn(tr("Aplicar FEC"),async()=>{
      const value=+fec.value, generation=epoch;
      if (value===config.fec || !await ask(tr("Aplicar FEC"),
          tr("Se reiniciará el vídeo y se apagará la cámara. El audio seguirá activo."),tr("Aplicar")) ||
          !online || epoch!==generation || !DeviceSupport.check("video.fec")) return;
      config.fec=value;
      store();
      want.camera=false;
      await applyMedia();
    },"secondary");
    apply.disabled=true;
    fec.onchange=()=>{apply.disabled=+fec.value===config.fec;};
    section.append(apply);
  }

  function bitrate(stream: CometStream) {
    const {desired_fps,h264_bitrate}=stream.params;
    const {min,max,rates,supported}=CieloStreaming.bounds(stream);
    DeviceSupport.set("video.bitrate",supported);
    DeviceSupport.set("video.fps",supported);
    if (!supported || !DeviceSupport.check("video.bitrate") || !DeviceSupport.check("video.fps")) return;
    CieloStreaming.controls(stream);
    exclusive(tr("Codificación H.264"),"gl",tr("Elige la tasa de bits del vídeo remoto y el máximo de fotogramas por segundo. El firmware puede imponer límites inferiores."));
    const fps=choices(rates.map(n=>[n+" fps",n]),desired_fps,tr("Fotogramas por segundo"));
    fps.id="glFPS";
    const slider=el("input"), rate=el("input",null,"toolInput");
    Object.assign(slider,{type:"range",min,max,step:1,id:"glBandwidth"});
    Object.assign(rate,{id:"glKbps",type:"number",min,max,step:1,required:true});
    slider.value=rate.value=String(Math.min(max,Math.max(min,h264_bitrate)));
    const label=el("label",tr("Tasa de bits"),"tuningSlider");
    const output=el("output");
    label.append(output,slider);
    section.append(label);
    const exact=el("label",tr("Valor exacto en kb/s"));
    exact.append(rate);
    section.append(exact);
    function updateRate() {
      output.value=rate.checkValidity() ? (+rate.value/1000).toLocaleString(CieloI18n.language)+" Mb/s" : "—";
    }
    rate.oninput=()=>{slider.value=rate.value;updateRate();};
    slider.oninput=()=>{rate.value=slider.value;updateRate();};
    updateRate();
    section.append(btn(tr("Aplicar calidad"),()=>{
      if (!rate.checkValidity()) throw Error(tr("Usa un valor entre {0} y {1} kb/s.",min,max));
      const values={fps:+fps.value,kbps:+rate.value};
      return CieloStreaming.manualQuality(values.fps+" fps · "+values.kbps+" kb/s",()=>gl("video",values));
    },"secondary"));
  }

  if (typeof window !== "undefined") {
    window.addEventListener("focus",reset);
    window.addEventListener("blur",reset);
    document.addEventListener("visibilitychange",reset);
    window.addEventListener("pagehide",stop);
  }
  return {entry, panel, schedulePanel, start, stop, input, button, turned, orient, modKey, physical, reset,
    setKeyboard, get keyboard() { return {enabled:config.liveKeyboard, masked:config.liveMask, visibility:config.liveVisibility}; },
    storageKey, shareInput, clean, scheduled, inverse, wheel, rateMbps, buffer, display, displayAdvanced, bitrate,
    get angle(){return config.angle;}, get hideCursor(){return config.hideCursor;}, get fec(){return config.fec;}};
})();
if (typeof module!=="undefined") module.exports=CieloTuning;
