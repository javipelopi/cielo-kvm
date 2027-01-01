"use strict";

// DeX sends physical key positions through the native bridge. Match these
// before any remote Ctrl/Command remapping, independently of sticky keys.
const clipboardModifiers=new Set<string>();
function clipboardShortcut(action: "copy"|"paste", aria=false) {
  const key=action==="paste" ? "V" : "C";
  if (window.CieloPlatform==="darwin") return (aria ? "Meta+Alt+" : "⌘⌥")+key;
  return (aria ? "Control+Alt+" : "Ctrl+Alt+")+key;
}
function handleClipboardShortcut(e: PhysicalKey, down: boolean) {
  if (e.isTrusted===false || e.isComposing) return false;
  if (/^(Alt|Control|Shift|Meta)(Left|Right)$/.test(e.code)) {
    if (down) clipboardModifiers.add(e.code);
    else clipboardModifiers.delete(e.code);
    return false;
  }
  if (!down || (e.code!=="KeyV" && e.code!=="KeyC") || clipboardModifiers.size!==2) return false;
  const mac=window.CieloPlatform==="darwin";
  const mod=mac ? "Meta" : "Control";
  // Right Alt can synthesize Ctrl+Alt when typing on international layouts.
  if (!(clipboardModifiers.has(mod+"Left") || clipboardModifiers.has(mod+"Right")) ||
      !(clipboardModifiers.has("AltLeft") || (mac && clipboardModifiers.has("AltRight"))) ||
      (!mac && e.getModifierState?.("AltGraph")) || e.shiftKey ||
      (mac ? e.ctrlKey || e.metaKey===false : e.metaKey || e.ctrlKey===false) || e.altKey===false)
    return false;
  e.stopImmediatePropagation?.();
  if (e.code==="KeyV") void keyboardPaste();
  else keyboardCopy();
  return true;
}

function keyboardCopy() {
  if (!online || activeView || document.hidden || !document.hasFocus()) return;
  localOcrPanel();
}

async function readClipboardText(): Promise<Replies["clipboardText"]> {
  return native ? request("clipboardText") : {text:await navigator.clipboard.readText()};
}

// A keyboard paste is a one-shot action. A delayed reply cannot move to a new
// field after losing focus, replacing the HID channel or switching sessions.
async function keyboardPaste() {
  if (!online || activeView || writingText || document.hidden || !document.hasFocus()) return;
  if (demo) return textPanel();
  if (!keys || !actual.video || hid?.status()!=="ready")
    return toast(tr("Espera a que estén disponibles el vídeo y los controles."));
  sheet(tr("Pegar del portapapeles"),"text");
  const visible=currentPanel(), keyboard=keys, reset=keys.resetCount, session=call;
  const os=targetOS, layout=activeLayout();
  const result=await readClipboardText().catch(()=>null);
  if (!visible()) return;
  if (document.hidden || !document.hasFocus() || session!==call || keyboard!==keys ||
      reset!==keyboard.resetCount || os!==targetOS || layout!==activeLayout() ||
      !actual.video || hid?.status()!=="ready") return dismiss();
  const limit=jet() ? 1024 : 4096;
  if (result?.tooLong || (result?.text && result.text.length>limit)) {
    textPanel();
    return toast(tr("El máximo es de {0} caracteres. Acorta el texto.",limit));
  }
  if (!result?.text) {
    textPanel();
    $("textDraft").focus();
    return toast(tr("Pega el texto directamente en el campo."));
  }
  const value=result.text.replace(/\r\n?/g,"\n");
  // Long drafts and recognizable shell commands deserve a separate review.
  // Tabs and newlines always go through the marked confirmation below.
  const command=/^\s*(?:sudo|su|doas|rm|del|rmdir|shutdown|reboot|format|cmd(?:\.exe)?|powershell|pwsh|bash|sh|curl|wget|ssh)(?:\s|$)|&&|\|\||\s\|\s/i;
  if (value.length>256 || Keys.unsupported(value,layout,os).size || (!/[\t\n]/.test(value) && command.test(value)))
    return showTextDraft(value);
  await typeRemoteText(value,layout,os,40);
}

// More → Type text always opens an empty, editable draft. Only the keyboard
// action supplies initial text. Never save it or resume an interrupted send.
function textPanel() { showTextDraft(""); }
function showTextDraft(initial: string) {
  sheet(tr("Escribir texto"), "text");
  const visible = currentPanel(), os = targetOS;
  const limit = jet() ? 1024 : 4096;
  let layout = activeLayout();
  p(tr("Comprueba el cursor y la distribución del teclado remoto. Cada salto de línea envía Intro."));
  const text = el("textarea", null, "toolInput");
  text.id = "textDraft";
  text.value=initial;
  Object.assign(text,{rows:3, spellcheck:false, autocomplete:"off", autocapitalize:"none",
    placeholder:tr("Pega o escribe aquí…")});
  text.setAttribute("aria-label", tr("Escribir texto"));
  text.setAttribute("autocorrect", "off");
  section.append(text);
  const paste = btn(tr("Pegar del portapapeles"), async b => {
    if (!visible() || demo || document.hidden || !document.hasFocus() ||
        navigator.userActivation?.isActive===false) return;
    const original = text.value, from = text.selectionStart, to = text.selectionEnd;
    b.disabled = true;
    try {
      const result = await readClipboardText();
      if (!visible() || original !== text.value || document.hidden || !document.hasFocus()) return;
      if (result.tooLong || (result.text && original.length - (to-from) + result.text.length > limit))
        return toast(tr("El máximo es de {0} caracteres. Acorta el texto.",limit));
      if (!result.text) throw Error();
      text.setRangeText(result.text, from, to, "end");
      review();
    } catch {
      if (visible()) {
        text.focus();
        toast(tr("Pega el texto directamente en el campo."));
      }
    } finally { b.disabled = false; }
  }, "secondary","clipboard");
  paste.id = "pasteLocal";
  if (!demo) section.append(paste);
  const info = el("p");
  info.id = "textReview";
  info.setAttribute("role","status");
  section.append(info);
  layoutPicker(layout, code => { layout=code; review(); });

  const speedLabel = tr("Velocidad de escritura");
  const options=el("div");
  options.id="typingOptions";
  const rate=el("label",speedLabel);
  options.append(rate);
  section.append(options);
  const speed = choices([[tr("Lenta"),100],[tr("Normal"),40],[tr("Rápida"),24]],40,speedLabel);
  speed.id = "textSpeed";
  rate.append(speed);
  // Keep the manufacturer's keymaps available for Comet users with an
  // existing workflow. The firmware receives one job and controls its timing.
  const map = DeviceSupport.check("input.keymap") && !demo
    ? choices([["Cielo",""],["Comet","*"]],"",tr("Teclado del KVM")) : null;
  if (map) {
    const source=el("label",tr("Teclado del KVM"));
    source.append(map);
    options.append(source);
    optional(gl("keymaps")).then(r => {
      if (!visible()) return;
      if (!Array.isArray(r?.keymaps?.available)) return;
      for (const k of r.keymaps.available) {
        if (typeof k==="string" && /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,79}$/.test(k))
          map.add(new Option("Comet · "+k,k));
      }
    });
    map.onchange=review;
  }
  const warn = el("p", null, "callout");
  const send = btn(tr("Escribir en el equipo"), async () => {
    if (!visible() || paste.disabled || !text.value || writingText || demo || !review()) return;
    await typeRemoteText(text.value,layout,os,Number(speed.value),map?.value);
  }, "primary");
  send.id="textSend";
  section.append(warn);
  if (!previewOnly()) section.append(send);
  function review() {
    const firmware=!!map?.value;
    const tooLong=text.value.length>limit;
    const missing=tooLong ? new Set<string>() : firmware
      ? new Set(text.value.match(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\p{Cf}\p{Zl}\p{Zp}]/gu) || [])
      : Keys.unsupported(text.value,layout,os);
    speed.disabled=firmware;
    $("targetLayout").hidden=firmware;
    $("layoutChooser").hidden=true;
    $("targetLayout").setAttribute("aria-expanded","false");
    const invalid=missing.size>0;
    info.classList.toggle("textError",invalid || tooLong);
    const labels=Array.from(missing).slice(0,8).map(c=>
      /[\p{C}\s]/u.test(c) ? "U+"+c.codePointAt(0)!.toString(16).toUpperCase().padStart(4,"0") : c);
    info.textContent=tooLong ? tr("El máximo es de {0} caracteres. Acorta el texto.",limit) :
      invalid ? tr("Revisa la distribución. Caracteres no admitidos: {0}", labels.join("  ")) :
      text.value.length+" / "+limit;
    warn.hidden=!firmware;
    warn.textContent=tr("Cielo no puede comprobar los caracteres del mapa de Comet.")+" "+tr("Comet controla el envío. No se puede cancelar.");
    send.disabled=invalid || tooLong || !text.value;
    return !send.disabled;
  }
  // Avoid silently truncating pasted text to a valid but incomplete command.
  text.oninput=review;
  review();
}

// Both entry points use the same confirmation, progress and cancellation path.
async function typeRemoteText(contents:string, layout:string, os:string, delay:number, firmware?:string) {
  const session=call, keyboard=keys, generation=epoch;
  const ready=()=>online && !demo && generation===epoch && session===call && keyboard===keys &&
    targetOS===os && actual.video && hid?.status()==="ready" && !document.hidden && document.hasFocus();
  if (!keyboard || !ready() || writingText) return toast(tr("Espera a que estén disponibles el vídeo y los controles."));
  if (/[\n\r\t]/.test(contents)) {
    const marked=contents.replace(/\t/g,"⇥").replace(/\n/g,"↵\n");
    const consent=ask(tr("Hay saltos o tabulaciones"), tr("Un salto de línea o una tabulación puede confirmar un diálogo, cambiar de campo o ejecutar un comando. Comprueba el texto y dónde se va a escribir."), tr("Enviar"), marked);
    activeView="text";
    q("#contents code").style.whiteSpace="pre-wrap";
    if (!await consent || !ready() || writingText) return;
  }
  sheet(tr("Escribiendo…"),"text");
  const active=currentPanel(), reset=keyboard.resetCount;
  const label=el("p"), meter=el("progress");
  meter.id="typingProgress";
  meter.setAttribute("aria-label",tr("Escribiendo…"));
  meter.style.width="100%";
  section.append(label,meter);
  if (firmware) label.textContent=tr("Comet controla el envío. No se puede cancelar.");
  else section.append(btn(tr("Cancelar"),dismiss,"secondary"));
  const progress=(sent: number,total: number)=>{
    if (!active() || !ready() || (!jet() && reset!==keyboard.resetCount)) return false;
    meter.max=total;
    meter.value=sent;
    label.textContent=tr("{0} de {1} pulsaciones",sent,total);
    return true;
  };
  writingText=true;
  try {
    if (firmware) await gl("print",{text:contents,keymap:firmware==="*" ? "" : firmware});
    else if (jet()) {
      if (!isJetCall(session)) throw Error(tr("El teclado no está disponible."));
      await session.paste(contents,layout,os,delay,progress);
    } else {
      const plan=Keys.textPlan(contents,layout,os);
      for (let i=0; i<plan.length; ++i) {
        if (!progress(i,plan.length) || !keyboard.combo(plan[i])) throw Error(tr("Pegado interrumpido."));
        await sleep(delay);
      }
    }
    if (active()) toast(tr("Texto enviado."));
  } catch (err) {
    if (active()) toast(errorText(err));
  } finally {
    writingText=false;
    if (active()) {
      keyboard.releaseAll();
      dismiss();
    }
  }
}

function copyTextButton(text: HTMLTextAreaElement) {
  return btn(tr("Copiar"), async ()=>{
    text.focus();
    if (text.selectionStart===text.selectionEnd) text.select();
    const selected=text.value.slice(text.selectionStart,text.selectionEnd);
    if (!selected) return;
    try {
      if (!document.execCommand("copy")) await navigator.clipboard.writeText(selected);
      if (text.isConnected) toast(tr("Texto copiado."));
    } catch {
      if (text.isConnected) toast(tr("Selecciona el texto que quieras copiar."));
    }
  }, "secondary", "clipboard");
}

// Capture from the incoming video only. Freeze the source before selection so
// motion, zoom, the local camera preview and tool overlays cannot alter the crop.
let stopReading: (()=>void) | undefined;
function localOcrPanel() {
  sheet(tr("Copiar texto de una zona"),"local-ocr");
  if (previewOnly()) return;
  const video=$("remote"), visible=currentPanel();
  if (!actual.video || !video.videoWidth || !video.videoHeight || video.readyState<2)
    return p(tr("Espera a que el KVM reciba vídeo."));
  const frame=el("canvas");
  const scale=Math.min(1,4096/Math.max(video.videoWidth,video.videoHeight),
    Math.sqrt(8400000/(video.videoWidth*video.videoHeight)));
  const width=Math.max(1,Math.floor(video.videoWidth*scale));
  const height=Math.max(1,Math.floor(video.videoHeight*scale));
  frame.width=CieloTuning.turned() ? height : width;
  frame.height=CieloTuning.turned() ? width : height;
  const context=frame.getContext("2d");
  if (!context) return p(tr("Vídeo no disponible."));
  context.translate(frame.width/2,frame.height/2);
  context.rotate(CieloTuning.angle*Math.PI/180);
  context.drawImage(video,-width/2,-height/2,width,height);
  frame.id="ocrPreview";
  frame.setAttribute("aria-label",tr("Copiar texto de una zona"));
  const holder=el("div"), box=el("div");
  holder.id="ocrRegion";
  holder.style.width="min(100%, "+(frame.width/frame.height*54)+"vh)";
  box.hidden=true;
  holder.append(frame,box);
  p(tr("Arrastra para seleccionar texto en inglés o lee toda la imagen. El reconocimiento se hace en este dispositivo."));
  section.append(holder);
  const status=el("p");
  status.setAttribute("role","status");
  const result=el("div");
  const scan=btn(tr("Leer imagen"),readRegion,"primary");
  scan.id="ocrScan";
  const reset=btn(tr("Toda la imagen"),clearRegion,"secondary");
  section.append(scan,reset,status,result);
  const full={x:0,y:0,w:frame.width,h:frame.height};
  let area=full, origin:{x:number;y:number;id:number}|undefined;
  function clearRegion() {
    area=full;
    box.hidden=true;
    scan.textContent=tr("Leer imagen");
    status.textContent="";
    result.replaceChildren();
    reset.hidden=true;
    scan.disabled=false;
    origin=undefined;
  }
  clearRegion();
  function point(e: PointerEvent) {
    const rect=frame.getBoundingClientRect();
    return {id:e.pointerId, x:Math.round(frame.width*Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width))),
      y:Math.round(frame.height*Math.max(0,Math.min(1,(e.clientY-rect.top)/rect.height)))};
  }
  frame.onpointerdown=e=>{
    if (e.button!==0 || !e.isPrimary || stopReading) return;
    frame.setPointerCapture(e.pointerId);
    clearRegion();
    origin=point(e);
    scan.disabled=true;
  };
  function track(e: PointerEvent) {
    if (origin?.id!==e.pointerId) return;
    const {x,y}=point(e);
    area={x:Math.min(origin.x,x),y:Math.min(origin.y,y),w:Math.abs(origin.x-x),h:Math.abs(origin.y-y)};
    Object.assign(box.style,{left:100*area.x/frame.width+"%", top:100*area.y/frame.height+"%",
      width:100*area.w/frame.width+"%",height:100*area.h/frame.height+"%"});
    box.hidden=false;
  }
  frame.onpointermove=track;
  frame.onpointercancel=frame.onlostpointercapture=()=>{if (origin) clearRegion();};
  frame.onpointerup=e=>{
    if (origin?.id!==e.pointerId) return;
    track(e);
    origin=undefined;
    if (area.w<5 || area.h<5) return clearRegion();
    reset.hidden=false;
    scan.disabled=false;
    scan.textContent=tr("Leer selección");
  };
  function readRegion() {
    if (!visible() || stopReading || origin) return;
    const {x,y,w,h}=area;
    const factor=Math.min(2,4096/Math.max(w,h),Math.sqrt(4000000/(w*h)));
    const crop=el("canvas");
    crop.width=Math.max(1,Math.floor(w*factor));
    crop.height=Math.max(1,Math.floor(h*factor));
    const ctx=crop.getContext("2d");
    if (!ctx) throw Error(tr("Vídeo no disponible."));
    ctx.drawImage(frame,x,y,w,h,0,0,crop.width,crop.height);
    const rgba=ctx.getImageData(0,0,crop.width,crop.height).data;
    const pixels=new Uint8Array(crop.width*crop.height);
    let sum=0;
    for (let i=0; i<pixels.length; i++)
      sum+=pixels[i]=(rgba[i*4]*77+rgba[i*4+1]*150+rgba[i*4+2]*29)>>8;
    if (sum<128*pixels.length) for (let i=0; i<pixels.length; i++) pixels[i]=255-pixels[i];
    result.replaceChildren();
    scan.disabled=reset.disabled=true;
    status.textContent=tr("Leyendo texto…");
    let worker: Worker;
    const timeout=setTimeout(fail,30000);
    function stop() {
      clearTimeout(timeout);
      worker?.terminate();
      scan.disabled=reset.disabled=false;
      if (stopReading===stop) stopReading=undefined;
    }
    function fail() {
      stop();
      if (visible()) status.textContent=tr("No se pudo leer la imagen. Selecciona una zona más pequeña.");
    }
    stopReading=stop;
    try {
      worker=new Worker("ocr-worker.js");
      worker.onerror=fail;
      worker.onmessage=({data})=>{
        if (typeof data?.text!=="string") return fail();
        stop();
        if (!visible()) return;
        status.textContent=data.text ? tr("Comprueba el texto antes de copiarlo.") : tr("No se ha reconocido texto.");
        if (data.text) {
          const text=el("textarea",null,"toolInput");
          text.id="ocrText";
          text.setAttribute("aria-label",tr("Copiar texto de una zona"));
          Object.assign(text,{rows:5,spellcheck:false,autocomplete:"off",value:data.text});
          result.append(text,copyTextButton(text));
          text.scrollIntoView({block:"nearest"});
        }
      };
      worker.postMessage({pixels,width:crop.width,height:crop.height},[pixels.buffer]);
    } catch { fail(); }
  }
}
