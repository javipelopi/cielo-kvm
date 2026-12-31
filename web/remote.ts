/* Cielo • USB images fetched by the KVM. This editor never opens the URL
 * on the user's phone or desktop and never stores it in the local profile.
 * JetKVM 0.5.12: usb_mass_storage.go, storage_download.go, internal/imagedownload.
 */
type ImageMode = "Disk" | "CDROM" | "save";
interface DownloadState {
  status: string;
  filename?: string;
  received?: number;
  size?: number;
  error?: string;
}
interface JetResponses {
  getVirtualMediaState: {mode?: Exclude<ImageMode, "save">; filename?: string; source?: string};
  getStorageSpace: {bytesFree: number};
  getStorageDownloadState: DownloadState;
  startStorageDownload: DownloadState;
  cancelStorageDownload: unknown;
  mountWithHTTP: unknown;
  mountWithStorage: unknown;
  unmountImage: unknown;
  deleteStorageFile: unknown;
}
type StorageFile = JetResponses["listStorageFiles"]["files"][number];
(function (host: Window) {
  "use strict";
  const tr = globalThis.tr || ((text, ...args) => text.replace(/\{(\d+)\}/g, (_, i) => String(args[i])));
  type MediaSession = JetSession | ConferenceSession;
  const supportsStorage = (session: MediaSession | null): session is JetSession =>
    !!session && "rpc" in session && typeof session.rpc === "function";
  const sameSession = (session: MediaSession, generation: number) =>
    online && !demo && epoch === generation && call === session;
  const methodUnavailable = (error: unknown) =>
    typeof error === "object" && error !== null && "code" in error && error.code === -32601;
  const partialSuffix = ".incomplete";
  async function downloadState(session: JetSession) {
    const generation=epoch;
    try {
      const state=await session.rpc("getStorageDownloadState");
      if (sameSession(session,generation) && typeof state?.status==="string")
        DeviceSupport.set("media.download",true);
      return state;
    } catch (error) {
      if (sameSession(session,generation)) DeviceSupport.set("media.download",methodUnavailable(error)?false:undefined);
      throw error;
    }
  }
  const back = () => DeviceSupport.driver().storage();

  function transferPanel(title: string, detail: string) {
    sheet(title, "transfer");
    const line = el("p", detail);
    line.id = "transfer";
    line.setAttribute("aria-live", "polite");
    section.append(line);
    return currentPanel();
  }

  // Errors returned by an HTTP client may include a signed query string.
  // Translate known failures and avoid echoing server URLs or tokens.
  function downloadError(message?: unknown) {
    const text = String(message || "");
    if (/free space|espacio/i.test(text)) return tr("No hay suficiente espacio libre en el KVM.");
    if (/already exists|ya existe/i.test(text)) return tr("Ya existe un archivo con ese nombre.");
    if (/in progress|en curso/i.test(text)) return tr("Ya hay una transferencia en curso.");
    if (/range|rango/i.test(text))
      return tr("El servidor no admite peticiones por rangos. Prueba a descargar la imagen completa.");
    if (/redirect|redirecci/i.test(text))
      return tr("El servidor redirigió la descarga. Usa la dirección HTTPS final.");
    if (/certific|TLS|x509/i.test(text)) return tr("El KVM no pudo verificar el certificado del servidor.");
    if (/another virtual media|montad|expulsa/i.test(text))
      return tr("Desconecta primero la unidad montada en el KVM.");
    const code = text.match(/HTTP\s+(\d{3})/i)?.[1];
    return (code ? "HTTP " + code + ". " : "") +
      tr("Comprueba que el KVM puede acceder al enlace directo y que su firmware admite esta operación.");
  }

  function fileHint(value: string) {
    try {
      const path = host.JetSession.imageUrl(value).pathname;
      const name = decodeURIComponent(path.slice(path.lastIndexOf("/") + 1));
      return host.JetSession.imageName(name, false);
    } catch (_) { return ""; }
  }

  async function cancelDownload(session: JetSession, job: DownloadState) {
    const generation = epoch;
    const confirmed = await ask(tr("Cancelar descarga"), tr("JetKVM borrará la parte del archivo que ya se ha descargado."),
      tr("Cancelar descarga"), job.filename);
    if (!sameSession(session, generation) || activeView) return;
    if (!confirmed) return jetStorage();
    if (usbBusy) throw Error(tr("Hay otra operación USB en curso."));
    usbBusy = true;
    const visible = transferPanel(tr("Descarga en JetKVM"), tr("Comprobando la descarga…"));
    try {
      const current = await downloadState(session);
      if (current?.status !== "downloading" || current.filename !== job.filename ||
          (current.received ?? 0) < (job.received ?? 0) || (job.size && current.size !== job.size))
        throw Error(tr("La descarga ha cambiado o ya ha terminado."));
      if (!sameSession(session,generation) || !DeviceSupport.check("media.cancel")) return;
      await session.rpc("cancelStorageDownload");
      toast(tr("Cancelación solicitada."));
    } finally {
      usbBusy = false;
      if (visible()) await jetStorage();
    }
  }

  // The download belongs to JetKVM and continues across display changes.
  // Read its state again each time the USB sheet opens, including after a
  // reconnect. Only the visible sheet polls, with one request in flight.
  function jetDownloadStatus(initial?: DownloadState) {
    if (!jet() || demo || !online || !supportsStorage(call)) return;
    const visible = currentPanel(), session = call;
    const box = el("div", null, "featureNote");
    const name = el("b"), line = el("p"), bar = el("progress");
    line.setAttribute("aria-live", "polite");
    bar.setAttribute("aria-label", tr("Descarga en JetKVM"));
    let last: DownloadState | undefined, seen = false;
    const cancel = btn(tr("Cancelar descarga"), () => last && cancelDownload(session, last), "secondary");
    const reload = btn(tr("Ver imágenes"), jetStorage, "secondary");
    box.hidden = true;
    box.append(name, line, bar, cancel, reload);
    section.append(box);
    async function poll(first?: DownloadState): Promise<void> {
      if (!visible()) return;
      let state = first;
      try {
        if (!state) state = await downloadState(session);
      } catch (_) {
        if (visible() && seen) {
          line.textContent = tr("No se ha podido actualizar el estado.");
          bar.hidden = cancel.hidden = true;
          reload.hidden = false;
        }
        return;
      }
      if (!visible() || !state || (!seen && !first && state.status !== "downloading")) return;
      seen = true;
      last = state;
      const loading = state.status === "downloading";
      box.hidden = false;
      name.textContent = state.filename || tr("Descarga en JetKVM");
      bar.hidden = !loading;
      cancel.hidden = !loading || !DeviceSupport.check("media.cancel");
      reload.hidden = loading;
      if (loading) {
        const { size: total = 0, received } = state;
        let detail = size(received || 0);
        if (total > 0) {
          bar.max = total;
          bar.value = received || 0;
          detail = tr("{0} de {1} · {2} %", detail, size(total), Math.min(100, Math.floor(bar.value * 100 / total)));
        } else bar.removeAttribute("value");
        line.textContent = tr("Descargando · {0}", detail);
        setTimeout(() => poll(), 1200);
      } else {
        line.textContent = state.status === "done" ? tr("Descarga completada · {0}", size(state.received || state.size || 0))
          : state.status === "cancelled" ? tr("Descarga cancelada.")
          : state.status === "idle" ? tr("No hay descargas en curso.") : downloadError(state.error);
      }
    }
    return poll(initial?.status ? initial : undefined);
  }

  function showJob(job: DownloadState) {
    sheet(tr("Descarga en JetKVM"), "remote-job");
    p(tr("Puedes cerrar este panel sin interrumpir la descarga en JetKVM. Consulta el progreso en USB."));
    return jetDownloadStatus(job);
  }

  class ImageError extends Error {}

  async function fetchImage(session: MediaSession, url: URL, mode: ImageMode, name: string): Promise<void> {
    const generation = epoch;
    const direct = mode !== "save";
    const capability = direct ? "media.direct" : "media.download";
    if (!DeviceSupport.check(capability)) return;
    const warning = url.protocol === "http:" ?
      tr("HTTP no cifra la conexión con el servidor. Usa solo una red y una imagen de confianza.") + " " : "";
    const operation = !direct ? tr("El archivo se guardará en el {0}. Después podrás montarlo desde USB.", family())
      : mode === "CDROM" ? tr("El equipo verá un CD/DVD virtual mientras el servidor siga disponible.")
      : tr("El equipo verá un disco USB virtual mientras el servidor siga disponible.");
    // The URL shown for confirmation intentionally omits query parameters.
    const summary = url.origin + url.pathname + (url.search ? " " + tr("(con parámetros)") : "");
    const yes = await ask(direct ? tr("Montar desde la red") : tr("Descargar en {0}", family()),
      warning + operation, direct ? tr("Montar") : tr("Descargar"), summary + (name ? "\n" + name : ""));
    if (!sameSession(session, generation) || activeView) return;
    if (!yes) return editor({ url: url.href, mode, name });
    if (usbBusy) throw Error(tr("Hay otra operación USB en curso."));
    if (!DeviceSupport.check(capability)) return;
    const isJet = jet();
    usbBusy = true;
    const visible = transferPanel(direct ? tr("Montando la imagen") : tr("Descarga en {0}", family()),
      direct ? tr("Comprobando el servidor…") : tr("Preparando la descarga…"));
    let job: DownloadState | undefined, error: string | undefined;
    try {
      if (!isJet) {
        await request("remote", { url: url.href, name });
      } else if (!supportsStorage(session)) {
        throw new ImageError(tr("Conéctate primero a un JetKVM."));
      } else if (direct) {
        if ((await session.rpc("getVirtualMediaState"))?.mode)
          throw new ImageError(tr("Desconecta primero la imagen que está montada."));
        if (!sameSession(session, generation)) return;
        await session.rpc("mountWithHTTP", { url: url.href, mode });
        const mounted = await session.rpc("getVirtualMediaState");
        if (mounted?.source !== "HTTP" || mounted.mode !== mode)
          throw new ImageError(tr("JetKVM no confirmó el montaje. Comprueba la unidad en USB."));
      } else {
        // The firmware discards an existing partial file when a remote
        // download starts. Preserve it unless explicitly deleted by the user.
        const list = await session.rpc("listStorageFiles");
        if (!Array.isArray(list?.files)) throw new ImageError(tr("No se pudo comprobar el almacenamiento."));
        if (list.files.some(f => f.filename === name || f.filename === name + partialSuffix))
          throw new ImageError(tr("Elige otro nombre. Ya hay una imagen completa o parcial con ese nombre."));
        if (!sameSession(session, generation)) return;
        job = await session.rpc("startStorageDownload", { url: url.href, filename: name });
        if (!job?.status) job = await downloadState(session);
      }
    } catch (e) {
      // Native and local messages are safe to show. Raw JetKVM HTTP errors may contain signed URLs.
      const message = typeof e === "object" && e !== null && "message" in e ? String(e.message) : String(e);
      error = !isJet || e instanceof ImageError ? message
        : methodUnavailable(e) ? tr("Esta versión de JetKVM no ofrece esa operación.") : downloadError(message);
    } finally { usbBusy = false; }
    if (!sameSession(session, generation)) return;
    if (error) {
      toast(error);
      if (visible()) return editor({ url: url.href, mode, name });
      return;
    }
    if (job) {
      if (visible()) return showJob(job);
      return toast(tr("Consulta el estado de la descarga en USB."));
    }
    toast(direct ? tr("Imagen montada en el equipo.") : tr("Archivo disponible en el Comet."));
    if (visible()) await back();
  }

  async function editor(previous: {mode?: ImageMode; url?: string; name?: string} = {}): Promise<void> {
    if (usbBusy) return toast(tr("Hay una operación USB en curso."));
    sheet(tr("Imagen desde URL"), "remote-media");
    if (previewOnly()) return;
    const session = call, visible = currentPanel(), isJet = jet();
    if (!session) return;
    let canSave = DeviceSupport.check("media.download");
    if (isJet) {
      if (!supportsStorage(session)) return toast(tr("Conéctate primero a un JetKVM."));
      const label = el("p", tr("Comprobando las descargas de JetKVM…"));
      section.append(label);
      let job: DownloadState | undefined;
      try { job = await downloadState(session); canSave = DeviceSupport.check("media.download"); }
      catch (e) {
        if (!visible()) return;
        if (!methodUnavailable(e)) {
          label.textContent = tr("No se pudieron comprobar las descargas de JetKVM.");
          row("reload", tr("Volver a intentar"), "", () => editor(previous));
          return;
        }
        canSave = false;
      }
      if (!visible()) return;
      if (job?.status === "downloading") return showJob(job);
      label.remove();
    }
    p(tr("El {0} se conectará directamente al servidor. Usa un enlace directo de confianza al que pueda acceder el KVM. No incluyas contraseñas ni datos privados.", family()));
    const url = inputBox(tr("https://servidor/imagen.iso"), 4096, "url");
    url.id = "remoteUrl";
    url.setAttribute("aria-label", tr("URL de la imagen"));
    let mode: HTMLSelectElement | undefined;
    if (isJet && DeviceSupport.check("media.direct")) {
      exclusive(tr("Conexión directa"), "jet",
        tr("JetKVM puede leer la imagen por partes mediante solicitudes HTTP por rangos sin guardarla. Mantén el servidor disponible mientras la imagen siga montada."));
      const options: [string, ImageMode][] = [[tr("Montar como CD/DVD"), "CDROM"], [tr("Montar como disco USB"), "Disk"]];
      if (canSave) options.unshift([tr("Descargar en JetKVM"), "save"]);
      const selected=previous.mode && options.some(([,value])=>value===previous.mode) ? previous.mode : options[0][1];
      mode = choices(options, selected, tr("Uso de la imagen"));
      mode.id = "remoteMode";
    } else if (!canSave) return toast(tr("Función no disponible"));
    const name = inputBox(tr("Nombre del archivo"), isJet ? 244 : 255);
    name.id = "remoteName";
    const note = el("p");
    section.append(note);
    const action = btn("", () => {
      const parsed = host.JetSession.imageUrl(url.value);
      const kind = mode?.value || "save";
      if (kind !== "save" && kind !== "CDROM" && kind !== "Disk") return;
      const filename = kind === "save" ? host.JetSession.imageName(name.value, isJet) : "";
      return fetchImage(session, parsed, kind, filename);
    }, "primary");
    action.id = "remoteAction";
    section.append(action, btn(tr("Volver al USB"), back, "secondary"));
    url.value = previous.url || "";
    name.value = previous.name || fileHint(url.value);
    let edited = !!previous.name;
    url.oninput = () => { if (!edited) name.value = fileHint(url.value); };
    name.oninput = () => { edited = !!name.value; };
    function update() {
      const direct = mode && mode.value !== "save";
      name.hidden = !!direct;
      note.textContent = direct ? tr("Usa un servidor que admita solicitudes HTTP por rangos de bytes.")
        : isJet ? tr("Guarda una imagen .iso o .img y móntala después desde USB.")
        : tr("El Comet guardará el archivo. Si es una imagen ISO, podrás montarla como CD/DVD.");
      action.textContent = direct ? tr("Montar desde la red") : tr("Descargar en {0}", family());
    }
    if (mode) mode.onchange = update;
    update();
  }

  function jetDeleteAction(item: StorageFile) {
    if (!jet() || demo || !item?.filename || !supportsStorage(call) || !DeviceSupport.check("media.delete")) return;
    const { filename, createdAt, size: bytes } = item;
    const partial = filename.endsWith(partialSuffix);
    const name = partial ? filename.slice(0, -partialSuffix.length) : filename;
    const session = call, generation = epoch;
    return row("x", partial ? tr("Eliminar archivo parcial") : tr("Eliminar imagen"), name + " · " + size(bytes), async () => {
      if (usbBusy) throw Error(tr("Hay otra operación USB en curso."));
      const yes = await ask(partial ? tr("Eliminar archivo parcial") : tr("Eliminar imagen"),
        tr("JetKVM borrará el archivo de su almacenamiento. No podrás recuperarlo."),
        tr("Eliminar"), filename + " · " + size(bytes));
      if (!sameSession(session, generation) || activeView) return;
      if (!yes) return jetStorage();
      if (usbBusy) throw Error(tr("Hay otra operación USB en curso."));
      usbBusy = true;
      const visible = transferPanel(tr("USB virtual"), tr("Comprobando la imagen…"));
      try {
        const [media, list] = await Promise.all([session.rpc("getVirtualMediaState"), session.rpc("listStorageFiles")]);
        if (media?.mode) throw Error(tr("Expulsa la unidad y desconéctala antes de borrar imágenes."));
        const found = list?.files?.find(f => f.filename === filename);
        if (!found || found.size !== bytes || found.createdAt !== createdAt)
          throw Error(tr("La imagen ha cambiado. Actualiza la lista antes de eliminarla."));
        if (partial) {
          const state = await downloadState(session);
          if (state?.status === "downloading" && state.filename === name)
            throw Error(tr("Cancela la descarga antes de borrar sus datos."));
        }
        if (!sameSession(session, generation)) return;
        await session.rpc("deleteStorageFile", { filename });
        toast(tr("Archivo eliminado de JetKVM."));
      } finally {
        usbBusy = false;
        if (visible()) await jetStorage();
      }
    });
  }

  host.remoteMedia = () => editor();
  host.jetDownloadStatus = jetDownloadStatus;
  host.jetDeleteAction = jetDeleteAction;
})(window);
