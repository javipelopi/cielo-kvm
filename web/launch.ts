"use strict";

// A shortcut selects a saved profile. It still goes through normal model and
// certificate verification, including biometric confirmation when configured.
function androidShortcutRow(item: SavedDevice) {
  if (desktopClient || !deviceFeatures().pinShortcut) return;
  if (deviceFeatures().httpsOnly && /^http:\/\//i.test(item.host)) return;
  row("plus", tr("Añadir a la pantalla de inicio"), tr("Abrir este KVM en otra ventana"), () => {
    sheet(tr("Añadir a la pantalla de inicio"), "pin-shortcut");
    p(tr("El nombre será visible en tu pantalla de inicio. Elige un nombre sin datos privados."));
    const label = inputBox(tr("Nombre del acceso directo"), 32);
    label.value = (item.name || "Cielo KVM").slice(0, 32);
    section.append(btn(tr("Solicitar acceso directo"), async () => {
      if (!label.value.trim()) return label.focus();
      await request("pinShortcut", {host:item.host, network:item.network, label:label.value.trim()});
      dismiss();
    }, "primary"));
  }).id = "pinShortcut";
}

function openAndroidShortcut(raw: string) {
  if (online || verified || busy) return;
  let target;
  try { target = JSON.parse(raw); } catch (_) {}
  const saved = target?.host && savedList().find(item => item.network === target.network
    && addressKey(item.host) === addressKey(target.host));
  if (!saved) return toast(tr("Este acceso ya no está en Mis KVM."));
  chooseItem(saved, true);
}

// The two Android windows share preference storage. A display rebuild must
// recover the task's own endpoint, protocol and OS, even if the most recently
// used KVM in localStorage belongs to a completely different window.
window.detachAndroidDisplay = () => {
  const state = {provider, net, mode, os:targetOS, user:currentUser,
    host:demo ? "" : profiles[profileKey()]?.host};
  const flags = window.detachDisplay();
  if (flags > 0) native.keepDisplay(JSON.stringify(state));
  return flags;
};

window.restoreAndroidDisplay = flags => {
  if (flags > 0) {
    if (online) return;
    let state;
    try { state = JSON.parse(native.takeDisplay()); } catch (_) {}
    if (!state || !providers.includes(state.provider) || !["lan","tail"].includes(state.net)
        || (!(flags & 2) && !state.host)) {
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
    selectOS(state.os, false);
    refreshConnection();
    resumeDisplay(flags);
    return;
  }
  const shortcut = native.takeShortcut();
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
