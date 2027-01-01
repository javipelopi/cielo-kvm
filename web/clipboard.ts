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
  if (!down || (e.code!=="KeyV" && e.code!=="KeyC") || e.shiftKey) return false;
  if (window.CieloPlatform==="darwin") {
    // Command may already be held when the window gains focus. Opening
    // a paste sheet also resets the remote keyboard between two presses.
    if (!e.isTrusted || !e.metaKey || !e.altKey || e.ctrlKey) return false;
  } else {
    // DeX supplies key positions only. Right Alt can synthesize Ctrl+Alt.
    if (clipboardModifiers.size!==2 || !clipboardModifiers.has("AltLeft") ||
        !(clipboardModifiers.has("ControlLeft") || clipboardModifiers.has("ControlRight")) ||
        e.getModifierState?.("AltGraph") || e.metaKey || e.ctrlKey===false || e.altKey===false)
      return false;
  }
  e.stopImmediatePropagation?.();
  if (e.repeat) return true;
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
  if (LiveKeyboard.blockInteraction()) return;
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
  if (LiveKeyboard.blockInteraction()) return;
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
