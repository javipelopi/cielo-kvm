"use strict";

// The browser owns the local layout, dead keys and IME. Only committed text
// enters the queue. Keep the editor mounted while collapsed so the next
// keystroke can start a composition even when no overlay is visible.
const LiveKeyboard = (() => {
  type Visibility = "auto" | "always" | "hidden";
  let enabled = false, masked = false, visibility:Visibility = "auto";
  let available = false, expanded = false, composing = false, editing = false;
  let focusPending = false;
  let idleTimer = 0, generation = 0;
  // Android IMEs can delete surrounding text without issuing a keydown.
  // An empty WebView editor gives them nothing to delete, even when the HID
  // queue is full. Keep one invisible, local character ahead of the caret.
  const guard = window.CieloDesktop ? "" : "\u200b";
  function resetInput() {
    const field=$("liveInput");
    field.value=enabled ? guard : "";
    if (guard && enabled) field.setSelectionRange(1,1);
  }
  function localText(value:string) {
    return guard && value.startsWith(guard) ? value.slice(guard.length) : value;
  }
  let queue: LiveQueue | undefined;
  const busy = () => composing || !!queue?.busy || !!queue?.paused;
  const ready = () => enabled && online && !activeView && !writingText &&
    !document.hidden && document.hasFocus() && (demo || !!actual.video) && hid?.status() === "ready";
  const title = () => tr("Traducción de teclado en directo");

  function labels() {
    const mask=$("liveMask");
    mask.setAttribute("aria-pressed",String(masked));
    mask.setAttribute("aria-label",masked ? tr("Mostrar texto") : tr("Ocultar texto"));
    mask.innerHTML=icon(masked ? "lock" : "eye");
    for (const id of ["liveToggle","liveDirect","liveMask","liveSettings"])
      $(id).title=$(id).getAttribute("aria-label") || "";
    for (const field of [$("liveInput"),$("liveReplacement")]) {
      field.type=masked ? "password" : "text";
      field.setAttribute("autocorrect",field.id==="liveInput" || masked ? "off" : "on");
    }
    $("liveTarget").textContent=localDevice()+" → "+osName()+" · "+activeLayout();
  }

  function render() {
    const bar=$("liveBar"), input=$("liveInput");
    const paused=!!queue?.paused;
    const visible=available && (paused || visibility==="always" || (visibility==="auto" && expanded));
    bar.hidden=!available;
    bar.classList.toggle("collapsed",!visible);
    bar.classList.toggle("paused",paused);
    // Nothing inside an invisible bar may be clickable or reachable by Tab,
    // except for the input itself. It is still the active keyboard target.
    for (const b of bar.querySelectorAll("button")) b.tabIndex=visible ? 0 : -1;
    const show=visible && !masked;
    const pending=queue?.pending || 0;
    const blocked=queue?.blocked || "";
    const preview=show ? queue?.preview || "" : "•".repeat(Math.min(pending,40));
    const pendingLine=$("livePending");
    if (blocked && show) {
      const mark=el("mark",blocked);
      pendingLine.replaceChildren(mark,document.createTextNode(preview.slice(blocked.length)));
    } else pendingLine.textContent=preview;
    $("liveComposition").textContent=composing && show ? localText(input.value) : "";
    const line=$("livePreview");
    line.classList.toggle("empty",!preview && !composing);
    line.dataset.hint=masked ? tr("Texto oculto") : tr("Escribe aquí…");
    // Keep the blocked character visible. Otherwise follow the typing caret.
    line.scrollLeft=paused ? 0 : line.scrollWidth;
    $("liveCount").textContent=tr("Enviados · {0}   Pendientes · {1}",queue?.sent || 0,pending);
    $("liveAlert").hidden=!paused;
    const suspended=queue?.suspended || queue?.failed;
    $("liveResume").hidden=!suspended;
    $("liveReplace").hidden=$("liveSkip").hidden=!blocked || !!suspended;
    $("liveActions").hidden=editing;
    $("liveEdit").hidden=!editing;
    const error=!paused ? "" : queue?.failed
      ? tr("Envío interrumpido. Revisa el último carácter y el cursor antes de reanudar.")
      : suspended ? tr("En pausa. Comprueba el cursor remoto antes de reanudar.")
      : masked || /[\p{C}\s]/u.test(blocked) ? tr("La traducción en directo no admite este carácter.")
      : tr("La traducción en directo no admite «{0}» en este teclado.",blocked);
    if ($("liveError").textContent!==error) $("liveError").textContent=error;
  }

  function changed() {
    expanded=true;
    clearTimeout(idleTimer);
    if (!busy()) idleTimer=setTimeout(()=>{
      expanded=false;
      queue?.resetCount();
      render();
    },1800);
    render();
  }

  function focusInput() {
    if (!ready()) return;
    // Readiness can change before the next video resize or status update.
    // Unhide the editor before focusing it, including on the first keydown.
    if (!available) sync();
    const field=editing ? $("liveReplacement") : $("liveInput");
    if (document.activeElement!==field) field.focus({preventScroll:true});
    if (document.activeElement===field) focusPending=false;
  }

  function refresh() {
    if (!enabled) return;
    if (ready()!==available) sync();
    // The desktop window may gain focus after the session is ready, or a
    // toolbar redraw may leave the editor unfocused. On Android retry only
    // an outstanding focus request, so dismissing the IME does not reopen it.
    if (focusPending || (window.CieloDesktop && !composing)) focusInput();
  }
  function clearEditor() {
    generation++;
    composing=editing=false;
    resetInput();
    $("liveReplacement").value="";
  }
  function interrupt() {
    if (!enabled) return;
    const unfinished=composing;
    clearEditor();
    queue?.resetCount();
    if (queue?.busy || unfinished) queue?.pause();
    render();
  }
  function stop() {
    enabled=available=focusPending=false;
    clearEditor();
    queue?.cancel();
    queue=undefined;
    clearTimeout(idleTimer);
    expanded=false;
    $("liveInput").blur();
    $("liveReplacement").blur();
    render();
  }
  function attach() {
    const owner=keys, session=epoch;
    enabled=true;
    resetInput();
    queue=new LiveQueue({
      layout:activeLayout, target:()=>targetOS,
      emit:chord=>!!owner && session===epoch && keys===owner && ready() &&
        !owner.held.size && !owner.latched.size && owner.combo(chord),
      changed
    });
    labels();
    changed();
    renderTools();
    focusInput();
  }
  function start() {
    const prefs=CieloTuning.keyboard;
    masked=prefs.masked;
    visibility=prefs.visibility;
    if (prefs.enabled) attach();
  }
  function persist() {
    try { CieloTuning.setKeyboard(enabled,masked,visibility); }
    catch { toast(tr("No se han podido guardar los ajustes del teclado.")); }
  }
  function activate() {
    if (activeView) dismiss();
    if (!enabled) {
      closeTrack();
      keyboard(false);
      attach();
      persist();
    }
    changed();
    focusInput();
  }
  function direct() {
    if (activeView) dismiss();
    if (blockInteraction()) return false;
    stop();
    keys?.releaseAll();
    persist();
    renderTools();
    return true;
  }
  function cancel() {
    clearEditor();
    queue?.cancel();
    focusInput();
  }
  function back() {
    if (busy()) cancel();
    else direct();
  }

  // Android places a native touch surface over the video. Pass it only
  // geometry, never the input text or any part of the queue.
  function layout(screen:DOMRect) {
    if (!enabled) return {};
    const next=ready();
    if (next!==available) {
      available=next;
      focusPending=next;
      if (!available) interrupt();
      else {
        labels();
        render();
        // Post the live layout to Android before focus creates the IME connection.
        queueMicrotask(()=>{ if (available) focusInput(); });
      }
    }
    const bar=$("liveBar");
    if (!available || bar.classList.contains("collapsed")) return {liveKeyboard:true};
    const r=bar.getBoundingClientRect();
    return {liveKeyboard:true,liveX:r.left-screen.left,liveY:r.top-screen.top,liveW:r.width,liveH:r.height};
  }
  function blockInteraction() {
    if (!enabled) return false;
    if (!busy()) {
      focusInput();
      return false;
    }
    toast(tr("Espera a que termine el envío o cancela el texto pendiente."));
    return true;
  }

  function check(accepted:boolean) {
    if (accepted) return;
    queue?.pause();
    toast(tr("No se ha añadido la última entrada. El límite es de 4096 caracteres pendientes."));
  }
  function command(codes:string[]) {
    if (!queue || !ready()) return;
    check(codes.length===1 && codes[0]==="Backspace" ? queue.backspace() : queue.chord(codes));
    focusInput();
  }
  function physical(e:PhysicalKey,down:boolean) {
    if (editing) {
      if (down && e.code==="Escape" && !e.isComposing) {
        e.preventDefault();
        edit(false);
      }
      return true;
    }
    if (!ready()) { e.preventDefault(); return true; }
    if (!down && /^(Alt|Control|Shift|Meta)(Left|Right)$/.test(e.code)) clipboardModifiers.delete(e.code);
    if (composing || e.isComposing || e.key==="Process") return true;
    // Soft keyboards can omit code and report 229 for every edit. Ordinary
    // text is committed by input, but Enter on a single-line field may only
    // arrive as a key event. Prevent double handling in beforeinput.
    if (!e.code || e.keyCode===229) {
      if (down && queue && (e.key==="Enter" || e.key==="Backspace" || e.key==="Tab")) {
        e.preventDefault();
        command([e.key]);
      }
      return true;
    }
    if (handleClipboardShortcut(e,down)) { e.preventDefault(); return true; }
    if (!down || !queue) return true;
    if (e.code==="Escape") {
      if (busy()) { e.preventDefault(); cancel(); return true; }
      if (full) return false;
    }
    focusInput();
    const apple=window.CieloPlatform==="darwin";
    const codes=LiveQueue.shortcut(e,apple,targetOS,activeLayout(),clipboardModifiers.has("AltRight"));
    if (!codes) return true;
    e.preventDefault();
    const letter=e.key && /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : e.code==="KeyZ" ? "z" : "";
    const undo=(apple ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) &&
      !e.altKey && !e.shiftKey && letter==="z";
    if (undo) { if (!e.repeat) check(queue.undo(codes)); }
    else if (!e.repeat || /^(Arrow|Backspace|Delete|Page)/.test(e.code)) command(codes);
    return true;
  }

  function commit(value:string) {
    if (!queue || !ready() || editing || !value) return;
    check(queue.text(value));
  }
  function edit(show:boolean) {
    editing=show;
    $("liveReplacement").value="";
    render();
    focusInput();
  }
  function apply() {
    const value=$("liveReplacement").value;
    if (!ready() || !editing || !value || !queue?.blocked) return;
    if (!queue.replace(value)) return check(false);
    edit(false);
  }
  function toggleMask() {
    masked=!masked;
    queue?.resetCount();
    persist();
    labels();
    changed();
    focusInput();
  }

  function settingsRow() {
    row("liveKeyboard",title(),enabled ? tr("En directo") : tr("Teclado directo"),settings).id="liveKeyboardRow";
  }
  function settings() {
    sheet(title(),"liveKeyboard");
    p(tr("Usa tu teclado habitual. Comprueba que la distribución seleccionada coincide con la del equipo remoto."));
    row("liveKeyboard",tr("Traducción en directo"),localDevice()+" → "+osName()+" · "+activeLayout(),activate,enabled).id="liveEnable";
    row("keyboard",tr("Teclado directo"),tr("Envía las teclas físicas sin traducir."),direct,!enabled).id="liveDirectMode";
    row("keyboard",tr("Teclado virtual"),"",()=>{
      dismiss();
      if (full) focusMode(false);
      keyboard(true);
    }).id="liveVirtual";
    heading(tr("Barra de escritura"));
    const select=choices([[tr("Automática"),"auto"],[tr("Siempre visible"),"always"],[tr("Oculta salvo avisos"),"hidden"]],
      visibility,tr("Barra de escritura"));
    select.id="liveVisibility";
    select.onchange=()=>{
      visibility=select.value==="always" || select.value==="hidden" ? select.value : "auto";
      queue?.resetCount();
      persist();
      changed();
    };
    const mask=row("eye",tr("Ocultar texto"),tr("Oculta también los caracteres no admitidos."),()=>{
      toggleMask();
      mask.setAttribute("aria-pressed",String(masked));
      mask.lastElementChild!.outerHTML=icon(masked ? "check" : "plus");
    },masked);
    mask.setAttribute("aria-pressed",String(masked));
    section.append(btn(tr("Listo"),dismiss,"primary"));
  }
  function toolbar() {
    if (visibility!=="hidden" && $("liveBar").classList.contains("collapsed")) {
      changed();
      focusInput();
      return;
    }
    settings();
  }

  function init() {
    const input=$("liveInput"), bar=$("liveBar");
    $("liveToggle").onclick=activate;
    $("liveSettings").onclick=settings;
    $("liveDirect").onclick=direct;
    $("liveMask").onclick=toggleMask;
    $("liveCancel").onclick=cancel;
    $("liveResume").onclick=()=>{
      if (ready()) queue?.resume();
      focusInput();
    };
    $("liveSkip").onclick=()=>{
      if (ready()) queue?.skip();
      focusInput();
    };
    $("liveReplace").onclick=()=>edit(true);
    $("liveBack").onclick=()=>edit(false);
    $("liveApply").onclick=apply;
    $("liveInput").onfocus=()=>{ if (available && !expanded && visibility==="auto") changed(); };
    $("liveReplacement").onkeydown=e=>{
      if (e.key==="Enter" && !e.isComposing) { e.preventDefault(); apply(); }
    };
    // Let the IME commit or cancel locally. Never transmit pre-edit updates.
    // Chromium finishes with compositionend. Use the committed data once,
    // and invalidate a pending commit if focus or session changes first.
    input.addEventListener("compositionstart",()=>{
      composing=true;
      changed();
    });
    input.addEventListener("compositionend",e=>{
      if (!composing) return;
      const id=++generation;
      queueMicrotask(()=>{
        if (generation!==id) return;
        composing=false;
        resetInput();
        commit(e.data);
        changed();
      });
    });
    input.addEventListener("input",e=>{
      const event=e as InputEvent;
      if (composing || event.isComposing) { changed(); return; }
      const value=localText(input.value);
      resetInput();
      if (event.inputType==="deleteContentBackward") command(["Backspace"]);
      else commit(value);
    });
    input.addEventListener("beforeinput",e=>{
      if (composing || e.isComposing) return;
      if (!ready() || !queue) { e.preventDefault(); return; }
      if (e.inputType==="deleteContentBackward") {
        // For a non-cancelable edit, let the IME remove the guard and
        // handle the resulting input event. Never process both events.
        if (!e.cancelable) return;
        e.preventDefault();
        command(["Backspace"]);
      } else if (e.inputType==="insertLineBreak" || e.inputType==="insertParagraph") {
        e.preventDefault();
        command(["Enter"]);
      } else if (e.inputType==="historyUndo") {
        e.preventDefault();
        const codes=LiveQueue.shortcut({code:"KeyZ",key:"z",ctrlKey:true,preventDefault(){}},false,targetOS,activeLayout());
        if (codes) check(queue.undo(codes));
      } else if (e.inputType==="insertFromDrop" || e.inputType==="insertFromPaste") e.preventDefault();
    });
    // Local paste retains the existing preview, command and newline checks.
    input.onpaste=e=>{
      e.preventDefault();
      if (e.isTrusted && ready() && !blockInteraction()) showTextDraft(e.clipboardData?.getData("text/plain") || "");
    };
    input.ondrop=e=>e.preventDefault();
    input.onclick=()=>{
      // A tap near the left edge can place the caret before the guard.
      if (guard && !composing) input.setSelectionRange(input.value.length,input.value.length);
      changed();
    };
    bar.addEventListener("pointerdown",e=>{
      if ((e.target as Element).closest("button")) e.preventDefault();
    });
    new ResizeObserver(()=>{ if (enabled) sync(); }).observe(bar);
    window.addEventListener("blur",()=>{ if (enabled) { interrupt(); sync(); } });
    window.addEventListener("focus",()=>{ if (enabled) { sync(); focusInput(); } });
    document.addEventListener("visibilitychange",()=>{
      if (!enabled) return;
      if (document.hidden) interrupt();
      sync();
    });
    window.addEventListener("pagehide",stop);
  }
  return {init, labels, layout, refresh, start, stop, physical, toolbar, direct, back, command, interrupt,
    blockInteraction, settings, settingsRow, get enabled(){return enabled;}, get busy(){return busy();}};
})();
