"use strict";
// Per-device controls. A schedule records a preference, never permission to
// start moving a pointer after a sign-in, tab change or display hand-off.
const CieloTuning = (() => {
  const pick = (v, list, fallback) => list.includes(v) ? v : fallback;
  const time = t => typeof t === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t);
  const minutes = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const angles = [0, 90, 180, 270], fecLevels = [5, 10, 15, 20], delays = [30, 60, 120, 300, 600];
  const weekdays = [1, 2, 3, 4, 5, 6, 0];
  function clean(data = null) {
    const v = data || {}, s = v.schedule || {};
    const days = Array.isArray(s.days) ? weekdays.filter(day => s.days.includes(day)) : [];
    const valid = time(s.start) && time(s.end) && s.start !== s.end;
    return {
      angle:pick(v.angle, angles, 0), fec:pick(v.fec, fecLevels, 20),
      buffer:pick(v.buffer, [-1, 0, 100], -1), fastKeys:v.fastKeys === true,
      hideCursor:v.hideCursor === true, right:v.right === true,
      rate:Number.isInteger(v.rate) && v.rate >= 1 && v.rate <= 20 ? v.rate : 5,
      axis:pick(v.axis, ["normal","both","x","y"], "normal"),
      schedule:{days:days.length ? days : [1,2,3,4,5], start:valid ? s.start : "09:00",
        end:valid ? s.end : "17:00", idle:pick(s.idle, delays, 60)}
    };
  }
  function storageKey(item) {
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
  function wheel(axis, rate, x, y, carry=[0,0]) {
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
  function rateMbps(a,b) {
    if (!a || !b || a.id !== b.id || b.timestamp <= a.timestamp || b.bytesReceived < a.bytesReceived) return null;
    const rate = 8*(b.bytesReceived-a.bytesReceived)/(b.timestamp-a.timestamp)/1000;
    return Number.isFinite(rate) ? rate : null;
  }

  let config = clean(), key, armed, idleSince, latest, badge;
  const modifiers = new Map(), carry=[0,0];
  const turned = () => config.angle === 90 || config.angle === 270;
  const button = name => !config.right ? name : name === "left" ? "right" : name === "right" ? "left" : name;
  function activity(kind?: string, x?: number, y?: number) {
    idleSince = performance.now();
    if (kind === "absolute") latest = {x,y};
    else if (kind === "relative") latest = {relative:true};
  }
  function reset() {
    modifiers.clear();
    carry.fill(0);
    activity();
  }
  function physical(code, down) {
    activity();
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
  function input(kind, x, y) {
    activity();
    if (kind === "move") return movePointer(...inverse(config.angle,x,y));
    if (kind === "button") return hid.button(button(x),y);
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
  function buffer(receiver) {
    if (receiver?.track?.kind !== "video" || !("jitterBufferTarget" in receiver)) return;
    try {receiver.jitterBufferTarget = config.buffer === -1 ? null : config.buffer;} catch (_) {}
  }
  function store() {
    config = clean(config);
    if (key) save(key, config);
  }
  function start() {
    stop();
    const host = profiles[profileKey()]?.host;
    key = !demo && host ? storageKey({network:net,provider,host}) : null;
    config = clean(key && get(key,null) || {axis:opts.reverse ? "both" : "normal", hideCursor:!desktopClient});
    const session = hid;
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
    disarm();
    latest = key = null;
    reset();
  }
  function tick() {
    if (!armed) return;
    if (!online || armed.generation !== epoch || armed.session !== hid) return disarm();
    if (document.hidden || !document.hasFocus() || activeView || !actual.video || hid.status() !== "ready" ||
        writingText || usbBusy || changingEDID || modifiers.size || keys.held.size || keys.latched.size ||
        !hid.idle?.() || !$("track").hidden || !$("keys").hidden || !scheduled(config.schedule,new Date())) {
      activity();
      return;
    }
    if (!latest || performance.now() - idleSince < config.schedule.idle*1000) return;
    activity();
    if (latest.relative) {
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
    p(tr("Mueve el puntero una vez. Tras un rato sin actividad, se desplazará ligeramente y volverá a su sitio sin pulsar."));
    heading(tr("Días de inicio"));
    const days = new Set(s.days);
    const group = el("div",null,"tuningDays");
    for (const day of weekdays) {
      const date = new Date(2023,0,1+day);
      const label = weekday=>date.toLocaleDateString(CieloI18n.language,{weekday});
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
    function field(title,value,id) {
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
    p(tr("Solo con la sesión visible y enfocada. Se pausa al abrir un panel o perder la conexión. Al salir, vuelve a activarlo para la próxima sesión."));
    const action=btn(armed ? tr("Actualizar horario") : tr("Activar en esta sesión"),()=>{
      if (!days.size || !time(from.value) || !time(to.value) || from.value===to.value)
        throw Error(tr("Elige al menos un día y dos horas distintas."));
      config.schedule={days:[...days], start:from.value, end:to.value, idle:+interval.value};
      store();
      arm();
      dismiss();
      toast(tr("Horario activo · Mueve el puntero sobre la pantalla remota."));
    },"primary");
    action.id="jiggleApply";
    section.append(action);
  }

  function entry() {
    row("sliders",tr("Controles y ancho de banda"),
      armed ? tr("Movimiento programado activo") : tr("Ratón, teclado y vídeo"),panel).id="tuningTool";
  }
  function panel() {
    sheet(tr("Controles y ancho de banda"),"tuning");
    row("activity",tr("Ancho de banda y pantalla"),tr("Calidad, latencia y giro del vídeo"),videoPanel).id="tuneVideo";
    heading(tr("Ratón"));
    const s = config.schedule;
    row("mouse",tr("Movimiento programado"), (armed ? tr("Activo") : tr("Desactivado")) + " · " + s.start+" – "+s.end,
      schedulePanel,!!armed).id="jiggleTool";
    function toggle(id,ic,label,detail,field,negative=false) {
      const b = row(ic,label,detail,()=>{
        config[field]=!config[field];
        store();
        orient();
        const active = config[field]!==negative;
        b.lastElementChild.outerHTML=icon(active?"check":"plus");
        b.setAttribute("aria-pressed",String(active));
        sync();
      },config[field]!==negative);
      b.id=id;
      b.setAttribute("aria-pressed",String(config[field]!==negative));
    }
    toggle("localCursor","eye",tr("Mostrar cursor local"),tr("Ratón físico"),"hideCursor",true);
    toggle("primaryClick","pointer",tr("Botón principal derecho"),tr("Intercambia los clics izquierdo y derecho"),"right");
    row("mouse",tr("Ratón relativo"),tr("Panel para BIOS y equipos sin puntero absoluto"),openTrack);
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
    axis.onchange=()=>{config.axis=axis.value;store();};
    heading(tr("Teclado"));
    toggle("fastKeys","keyboard",tr("Soltar teclas al instante"),tr("Evita repeticiones con mala conexión. Impide mantener teclas pulsadas."),"fastKeys");
    row("keyboard",tr("Teclado virtual"),layoutName(),()=>{dismiss();keyboard();},!$("keys").hidden);
    if (targetOS==="mac") row("keyboard", tr("Intercambiar ⌘ y Ctrl"),tr("En el teclado físico"),()=>{
      opts.ctrl=!opts.ctrl;save("opts",opts);panel();
    },!!opts.ctrl);
  }

  function meter() {
    const pc=call?.peers?.video?.pc;
    if (!pc?.getStats) return;
    const visible=currentPanel();
    const output=el("p",tr("Midiendo el vídeo recibido…"),"tuningMeter");
    section.append(output);
    let last;
    async function sample() {
      if (!visible() || pc!==call?.peers?.video?.pc) return;
      try {
        const stats=await pc.getStats();
        if (!visible()) return;
        stats.forEach(s=>{
          if (s.type!=="inbound-rtp" || s.kind!=="video" || !Number.isFinite(s.bytesReceived)) return;
          const speed=rateMbps(last,s); last=s;
          if (speed===null) return;
          const parts=[tr("Recibido · {0} Mb/s",speed.toFixed(2))];
          if (s.framesPerSecond) parts.push(s.framesPerSecond+" fps");
          if (s.packetsReceived>0 && s.packetsLost>=0) {
            parts.push(tr("{0} % perdido",(100*s.packetsLost/(s.packetsReceived+s.packetsLost)).toFixed(1)));
          }
          output.textContent=parts.join(" · ");
        });
        setTimeout(sample,1500);
      } catch (_) {output.hidden=true;}
    }
    sample();
  }
  function display() {
    meter();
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
    if (demo) return;
    const pc=call?.peers?.video?.pc;
    const receiver=pc?.getReceivers?.().find(r=>r.track?.kind==="video");
    if (receiver && "jitterBufferTarget" in receiver) {
      heading(tr("Latencia de reproducción"));
      const select=choices([[tr("Automático"),-1],[tr("Respuesta rápida"),0],[tr("Imagen fluida"),100]],
        config.buffer,tr("Latencia de reproducción"));
      select.id="playout";
      select.onchange=()=>{
        config.buffer=+select.value;
        store();
        buffer(receiver);
      };
    }
    if (jet()) return;
    exclusive(tr("Paquetes FEC"),"gl",tr("Más redundancia reduce los efectos de la pérdida de paquetes y consume más datos."));
    const fec=choices(fecLevels.map(n=>[n+" %",n]),config.fec,tr("Paquetes FEC"));
    fec.id="fecLevel";
    const apply=btn(tr("Aplicar FEC"),async()=>{
      const value=+fec.value, generation=epoch;
      if (value===config.fec || !await ask(tr("Aplicar FEC"),
          tr("Se reiniciará el vídeo y se apagará la cámara. El audio seguirá activo."),tr("Aplicar")) ||
          !online || epoch!==generation || jet()) return;
      config.fec=value;
      store();
      want.camera=false;
      await applyMedia();
    },"secondary");
    apply.disabled=true;
    fec.onchange=()=>{apply.disabled=+fec.value===config.fec;};
    section.append(apply);
  }

  function bitrate(stream) {
    const {desired_fps,h264_bitrate}=stream.params;
    const limits=stream.limits || {};
    const min=Math.max(500,Math.ceil(limits.h264_bitrate?.min ?? 500));
    const max=Math.min(20000,Math.floor(limits.h264_bitrate?.max ?? 20000));
    const rates=[15,24,30,50,60].filter(n=>n>=(limits.desired_fps?.min ?? 0) && n<=(limits.desired_fps?.max ?? 60));
    if (!rates.length || !(min<=max) || !Number.isFinite(h264_bitrate)) return;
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
    const updateScrollLabel=()=>{rate.value=slider.value;updateRate();};
    updateRate();
    section.append(btn(tr("Aplicar calidad"),()=>{
      if (!rate.checkValidity()) throw Error(tr("Usa un valor entre {0} y {1} kb/s.",min,max));
      const values={fps:+fps.value,kbps:+rate.value};
      return confirmed(tr("Calidad de vídeo"),values.fps+" fps · "+values.kbps+" kb/s",()=>gl("video",values));
    },"secondary"));
  }

  if (typeof window !== "undefined") {
    window.addEventListener("focus",reset);
    window.addEventListener("blur",reset);
    document.addEventListener("visibilitychange",reset);
    window.addEventListener("pagehide",stop);
  }
  return {entry, panel, schedulePanel, start, stop, input, button, turned, orient, modKey, physical, reset,
    storageKey, clean, scheduled, inverse, wheel, rateMbps, buffer, display, bitrate,
    get hideCursor(){return config.hideCursor;}, get fec(){return config.fec;}};
})();
if (typeof module!=="undefined") module.exports=CieloTuning;
