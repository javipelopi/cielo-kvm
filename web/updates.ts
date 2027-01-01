"use strict";
// One update flow per window. Closing the sheet leaves a download alone and
// late replies can never reopen the sheet or replace another tool's contents.
const AppUpdates = (() => {
  type Action = "updateInfo" | "checkUpdate" | "downloadUpdate" | "openStore";
  let info: Replies["updateInfo"] | undefined, latest: Replies["checkUpdate"] | undefined;
  let pending: Action | undefined, failed: Action | "verification" | undefined;
  let restarting = false, percent: number | undefined;

  function offer() {
    return latest?.version ? tr("Versión {0} disponible", latest.version) : tr("Actualización disponible");
  }

  function entry() {
    const detail = latest?.available && !restarting
      ? offer() : "Cielo KVM " + (info?.installed || Journey.version);
    row("download", tr("Actualizaciones de Cielo"), detail, show).id = "updates";
  }

  function show() {
    sheet(tr("Actualizaciones de Cielo"), "updates");
    if (!info && !pending) return run("updateInfo");
    render();
  }

  async function run(action: Action) {
    if (pending || activeView !== "updates") return;
    pending = action;
    failed = percent = undefined;
    if (action === "checkUpdate") {
      latest = undefined;
      restarting = false;
    }
    render();
    try {
      switch (action) {
        case "updateInfo": info = await request(action); break;
        case "checkUpdate": latest = await request(action); break;
        case "openStore": await request(action); break;
        case "downloadUpdate": {
          const result = await request(action);
          if (result.verificationFailed) {
            failed = "verification";
            latest = undefined;
            break;
          }
          restarting = !result.cancelled;
          if (result.cancelled && info?.channel === "play") latest = undefined;
          break;
        }
      }
    } catch {
      failed = action;
    } finally {
      pending = undefined;
      render();
    }
  }

  function progress(written: number, total: number) {
    if (pending !== "downloadUpdate" || !total || written < 0 || written > total) return;
    percent = Math.floor(100 * written / total);
    const bar = $("updateProgress") as HTMLProgressElement | null;
    if (bar) bar.value = percent;
    if (percent === 100) render();
  }

  function render() {
    if (activeView !== "updates") return;
    section.replaceChildren();
    const action = (op: Action, label: string, icon: string, style = "primary") => {
      const button = btn(label, () => run(op), style, icon);
      button.id = op;
      section.append(button);
    };
    const status = (text: string) => {
      const message = el("p", text);
      message.setAttribute("role", "status");
      section.append(message);
    };
    if (!info) {
      if (failed) {
        status(tr("No se pudo identificar esta instalación."));
        action("updateInfo", tr("Volver a intentar"), "reload");
      }
      return;
    }
    const {channel, target, installed} = info;
    const source = channel === "play" ? "Google Play" : channel === "apk" ? "GitHub · APK" :
      channel === "desktop" ? "GitHub" : "";
    note(tr("Versión instalada · {0}", installed), [target, source].filter(Boolean).join(" · "));
    const play = channel === "play";
    if (!play && channel !== "apk" && channel !== "desktop") {
      status(tr("Para actualizar esta copia, usa la misma fuente desde la que la instalaste."));
      return;
    }
    if (pending === "checkUpdate") return status(tr("Buscando actualizaciones…"));
    if (pending === "openStore") return;
    if (restarting) return status(tr("Reiniciando Cielo…"));
    if (pending === "downloadUpdate") {
      if (play) return status(tr("Sigue las indicaciones de Google Play."));
      const bar = el("progress");
      bar.id = "updateProgress";
      bar.max = 100;
      if (percent !== undefined) bar.value = percent;
      bar.setAttribute("aria-label", tr("Descargando la actualización…"));
      section.append(bar);
      if (percent === 100) status(tr("Verificando e instalando la actualización…"));
      else if (channel === "apk" && percent === undefined) status(tr("Si Android te pide permiso para instalar la actualización, concédelo para continuar."));
      else status(tr("Descargando la actualización…"));
      return;
    }
    if (play && (latest?.storeOnly || failed)) {
      if (failed === "openStore") status(tr("Abre Google Play y busca Cielo KVM."));
      else if (failed === "checkUpdate") status(tr("No se pudo buscar la actualización. Comprueba la conexión o inténtalo más tarde."));
      else status(tr("Google Play no puede actualizar Cielo desde aquí. Busca la actualización en la tienda."));
      if (failed !== "openStore") action("openStore", tr("Abrir Google Play"), "external");
    } else if (failed === "verification") {
      status(tr("Cielo no ha podido verificar la actualización. Sigues usando la versión instalada. Vuelve a buscar actualizaciones más tarde."));
    } else if (failed === "checkUpdate") {
      status(tr("No se pudo buscar la actualización. Comprueba la conexión o inténtalo más tarde."));
    } else if (latest?.available) {
      const size = latest.size ? " · " + new Intl.NumberFormat(CieloI18n.language,
        {maximumFractionDigits: 1}).format(latest.size / 1e6) + " MB" : "";
      heading(offer() + size);
      if (failed) status(channel === "desktop"
        ? tr("No se pudo instalar la actualización. Comprueba la conexión, el espacio libre y los permisos de la carpeta de Cielo.")
        : tr("No se pudo instalar la actualización. Comprueba la conexión y los permisos de instalación."));
      status(tr("Cielo cerrará todas las sesiones y se reiniciará. Guarda tu trabajo antes de continuar."));
      if (channel === "apk") status(tr("Android puede pedirte que confirmes la instalación o vuelvas a abrir Cielo."));
      action("downloadUpdate", tr("Actualizar y reiniciar"), "download");
    } else {
      status(latest ? tr("No hay actualizaciones disponibles.")
        : play ? tr("Cielo buscará actualizaciones para este dispositivo en Google Play.")
        : tr("Cielo consultará la última versión estable en GitHub. No enviará datos de tus KVM."));
    }
    action("checkUpdate", tr("Buscar actualizaciones"), "reload",
      latest?.available || latest?.storeOnly || (play && failed) ? "secondary" : "primary");
  }
  return {entry, show, progress};
})();
