"use strict";
// One update flow per window. Closing the sheet leaves a download alone and
// late replies can never reopen the sheet or replace another tool's contents.
const AppUpdates = (() => {
  type Action = "updateInfo" | "checkUpdate" | "downloadUpdate" | "openStore";
  let info: Replies["updateInfo"] | undefined, latest: Replies["checkUpdate"] | undefined;
  let pending: Action | undefined, failed: Action | undefined;
  let downloaded = false, percent: number | undefined;

  function entry() {
    const detail = latest?.available && !downloaded
      ? tr("Versión {0} disponible", latest.version) : "Cielo KVM " + (info?.installed || Journey.version);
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
      downloaded = false;
    }
    render();
    try {
      switch (action) {
        case "updateInfo": info = await request(action); break;
        case "checkUpdate": latest = await request(action); break;
        case "openStore": await request(action); break;
        case "downloadUpdate": {
          const result = await request(action);
          // Android only hands off to a browser. It cannot confirm the download.
          downloaded = info?.channel === "desktop" && !result.cancelled;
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
      channel === "desktop" ? "GitHub · ZIP" : "";
    note(tr("Versión instalada · {0}", installed), [target, source].filter(Boolean).join(" · "));
    if (channel === "play") {
      status(failed ? tr("Abre Google Play y busca Cielo KVM.")
        : tr("Google Play te mostrará si hay una actualización para este dispositivo."));
      if (!pending) action("openStore", tr("Abrir Google Play"), "external");
      return;
    }
    if (channel !== "apk" && channel !== "desktop") {
      status(tr("Para actualizar esta copia, usa la misma fuente desde la que la instalaste."));
      return;
    }
    if (pending) {
      if (pending === "checkUpdate") return status(tr("Buscando actualizaciones…"));
      if (channel === "desktop") {
        const bar = el("progress");
        bar.id = "updateProgress";
        bar.max = 100;
        if (percent !== undefined) bar.value = percent;
        bar.setAttribute("aria-label", tr("Descargando la actualización…"));
        section.append(bar);
        status(tr("Puedes cerrar este panel mientras se descarga y verifica el ZIP."));
      }
      return;
    }
    if (failed === "checkUpdate") {
      status(tr("No se pudo buscar la actualización. Comprueba la conexión o inténtalo más tarde."));
    } else if (downloaded) {
      status(tr("ZIP descargado y verificado. Cierra Cielo, descomprime el archivo en una carpeta nueva y abre la nueva versión."));
    } else if (latest?.available) {
      const size = latest.size ? " · " + new Intl.NumberFormat(CieloI18n.language,
        {maximumFractionDigits: 1}).format(latest.size / 1e6) + " MB" : "";
      heading(tr("Versión {0} disponible", latest.version) + size);
      if (channel === "apk") {
        status(failed ? tr("No se pudo abrir el navegador. Comprueba que tengas uno instalado.")
          : tr("El navegador descargará el APK. Termina tus sesiones y abre el archivo para confirmar la actualización en Android."));
        action("downloadUpdate", tr("Descargar APK"), "external");
      } else {
        status(failed ? tr("No se pudo guardar o verificar el ZIP. Comprueba la conexión y elige un nombre de archivo nuevo.")
          : tr("Elige dónde guardar el ZIP. Cielo comprobará la descarga antes de mostrarte el archivo."));
        action("downloadUpdate", tr("Descargar ZIP"), "download");
      }
    } else {
      status(latest ? tr("No hay una versión estable más reciente.")
        : tr("Cielo consultará la última versión estable en GitHub. No enviará datos de tus KVM."));
    }
    action("checkUpdate", tr("Buscar actualizaciones"), "reload", latest?.available ? "secondary" : "primary");
  }
  return {entry, show, progress};
})();
