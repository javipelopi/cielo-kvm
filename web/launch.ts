"use strict";

// A shortcut selects a saved profile. It still goes through normal model and
// certificate verification, including biometric confirmation when configured.
function androidShortcutRow(item: SavedDevice) {
  if (desktopClient || !deviceFeatures().pinShortcut) return;
  if (deviceFeatures().httpsOnly && /^http:\/\//i.test(item.host)) return;
  row("plus", tr("Añadir a la pantalla de inicio"), tr("Abrir este KVM en otra ventana"), () => {
    sheet(tr("Añadir a la pantalla de inicio"), "pin-shortcut");
    p(tr("Elige un nombre sin datos privados. Aparecerá en tu pantalla de inicio."));
    const label = inputBox(tr("Nombre del acceso directo"), 32);
    label.value = (item.name || "Cielo KVM").slice(0, 32);
    section.append(btn(tr("Solicitar acceso directo"), async () => {
      if (!label.value.trim()) return label.focus();
      await request("pinShortcut", {host:item.host, network:item.network, label:label.value.trim()});
      dismiss();
    }, "primary"));
  }).id = "pinShortcut";
}

function androidRecord(raw: string | null | undefined): Record<string,unknown> | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isRecord(parsed)) return parsed;
  } catch { /* Treat malformed shortcut or task data as unavailable. */ }
  return null;

  function isRecord(value: unknown): value is Record<string,unknown> {
    return !!value && typeof value==="object" && !Array.isArray(value);
  }
}

function openAndroidShortcut(raw: string) {
  if (online || verified || busy) return;
  const target = androidRecord(raw);
  const host = target?.host;
  const saved = typeof host === "string" && host && savedList().find(item =>
    item.network === target?.network && addressKey(item.host) === addressKey(host));
  if (!saved) return toast(tr("Este KVM ya no figura en Mis KVM."));
  chooseItem(saved, true);
}

// The two Android windows share preference storage. A display rebuild must
// recover the task's own endpoint, protocol and OS, even if the most recently
// used KVM in localStorage belongs to a completely different window.
window.detachAndroidDisplay = () => {
  if (!CieloCore.cielo_abi) return -1;
  const state = {provider, net, mode, os:targetOS, user:currentUser, allowHandoff,
    host:demo ? "" : profiles[profileKey()]?.host};
  const flags = window.detachDisplay();
  if (flags > 0) native?.keepDisplay?.(JSON.stringify(state));
  return flags;
};

window.restoreAndroidDisplay = flags => {
  // Android can call onPageFinished before WebAssembly finishes compiling.
  if (!CieloCore.cielo_abi && CieloCore.ready) {
    void CieloCore.ready.then(ok => { if (ok) window.restoreAndroidDisplay(flags); });
    return;
  }
  if (flags > 0) {
    if (online) return;
    const state = androidRecord(native?.takeDisplay?.());
    if (!state || (state.provider!=="jet" && state.provider!=="gl")
        || (state.net!=="lan" && state.net!=="tail")
        || (state.mode!=="auto" && state.mode!=="jet" && state.mode!=="gl")
        || typeof state.user!=="string" || typeof state.os!=="string" || !Object.hasOwn(titles,state.os)
        || typeof state.host!=="string" || (!(flags & 2) && !state.host)) {
      post("disconnect");
      return toast(tr("No se pudo restaurar esta ventana. Vuelve a conectar."));
    }
    provider = state.provider;
    mode = state.mode;
    net = state.net;
    currentUser = state.user;
    if (state.host) {
      $("host").value = state.host;
      profiles[profileKey()] = {host:state.host, user:currentUser};
    }
    allowHandoff=state.allowHandoff===true;
    draftLayout=matchingItem(state.host)?.layout;
    selectOS(state.os, false);
    refreshConnection();
    resumeDisplay(flags);
    return;
  }
  const shortcut = native?.takeShortcut?.();
  if (shortcut === null || shortcut === undefined) return;
  if (document.hasFocus()) openAndroidShortcut(shortcut);
  else window.addEventListener("focus", () => openAndroidShortcut(shortcut), {once:true});
};

window.suspendAndroidInput = () => {
  if (!online) return;
  const playing = want.speaker;
  const capturing = want.mic || want.camera;
  want.speaker = false;
  appEvent("background"); // Also stops sequences, recording and pressed keys.
  if (playing && !capturing) applyMedia();
};

// A failed core load must leave the desktop helper free to restore this build.
if (window.CieloDesktop) window.addEventListener("load", () => {
  void CieloCore.ready?.then(ok => { if (ok) post("updateReady"); });
}, {once: true});
