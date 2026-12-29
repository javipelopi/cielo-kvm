/* Cielo • USB images fetched by the KVM. This editor never opens the URL
 * on the user's phone or desktop and never stores it in the local profile.
 * JetKVM 0.5.12: usb_mass_storage.go, storage_download.go, internal/imagedownload.
 */
(function (host) {
  "use strict";
  const sameSession = (session, generation) =>
    online && !demo && epoch === generation && call === session;
  const partialSuffix = ".incomplete";
  const downloadState = session => session.rpc("getStorageDownloadState");
  const back = () => jet() ? jetStorage() : drive();

  function transferPanel(title, detail) {
    sheet(title, "transfer");
    const line = el("p", detail);
    line.id = "transfer";
    line.setAttribute("aria-live", "polite");
    section.append(line);
    return currentPanel();
  }

  // Errors returned by an HTTP client may include a signed query string.
  // Translate known failures and avoid echoing server URLs or tokens.
  function downloadError(message) {
    const text = String(message || "");
    if (/free space|espacio/i.test(text)) return "No hay suficiente espacio libre en el KVM.";
    if (/already exists|ya existe/i.test(text)) return "Ya existe un archivo con ese nombre.";
    if (/in progress|en curso/i.test(text)) return "Ya hay una transferencia en curso.";
    if (/range|rango/i.test(text))
      return "El servidor no admite la lectura por rangos. Prueba a descargar la imagen.";
    if (/redirect|redirecci/i.test(text))
      return "El servidor redirigió la descarga. Usa la dirección HTTPS final.";
    if (/certific|TLS|x509/i.test(text)) return "El KVM no pudo verificar el certificado del servidor.";
    if (/another virtual media|montad|expulsa/i.test(text))
      return "Desconecta primero la unidad montada en el KVM.";
    const code = text.match(/HTTP\s+(\d{3})/i)?.[1];
    return (code ? "HTTP " + code + ". " : "") +
      "Comprueba que el KVM puede acceder al enlace directo y que su firmware admite esta operación.";
  }

  function fileHint(value) {
    try {
      const path = host.JetSession.imageUrl(value).pathname;
      const name = decodeURIComponent(path.slice(path.lastIndexOf("/") + 1));
      return host.JetSession.imageName(name, false);
    } catch (_) { return ""; }
  }

  async function cancelDownload(session, job) {
    const generation = epoch;
    const confirmed = await ask("Cancelar descarga", "El JetKVM descartará los datos de esta descarga.",
      "Cancelar descarga", job.filename);
    if (!sameSession(session, generation) || activeView) return;
    if (!confirmed) return jetStorage();
    if (usbBusy) throw Error("Hay otra operación USB en curso.");
    usbBusy = true;
    const visible = transferPanel("Descarga en JetKVM", "Comprobando la descarga…");
    try {
      const current = await downloadState(session);
      if (current?.status !== "downloading" || current.filename !== job.filename ||
          current.received < job.received || (job.size && current.size !== job.size))
        throw Error("La descarga ha cambiado o ya ha terminado.");
      await session.rpc("cancelStorageDownload");
      toast("Cancelación solicitada.");
    } finally {
      usbBusy = false;
      if (visible()) await jetStorage();
    }
  }

  // The download belongs to JetKVM and continues across display changes.
  // Read its state again each time the USB sheet opens, including after a
  // reconnect. Only the visible sheet polls, with one request in flight.
  function jetDownloadStatus(initial) {
    if (!jet() || demo || !online || !call) return;
    const visible = currentPanel(), session = call;
    const box = el("div", null, "featureNote");
    const name = el("b"), line = el("p"), bar = el("progress");
    line.setAttribute("aria-live", "polite");
    bar.setAttribute("aria-label", "Descarga en JetKVM");
    let last, seen = false;
    const cancel = btn("Cancelar descarga", () => cancelDownload(session, last), "secondary");
    const reload = btn("Ver imágenes", jetStorage, "secondary");
    box.hidden = true;
    box.append(name, line, bar, cancel, reload);
    section.append(box);
    async function poll(first) {
      if (!visible()) return;
      let state = first;
      try {
        if (!state) state = await downloadState(session);
      } catch (_) {
        if (visible() && seen) {
          line.textContent = "No se ha podido actualizar el estado.";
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
      name.textContent = state.filename || "Descarga en JetKVM";
      bar.hidden = cancel.hidden = !loading;
      reload.hidden = loading;
      if (loading) {
        const { size: total, received } = state;
        let detail = size(received || 0);
        if (total > 0) {
          bar.max = total;
          bar.value = received || 0;
          detail += " de " + size(total) + " · " + Math.min(100, Math.floor(bar.value * 100 / total)) + " %";
        } else bar.removeAttribute("value");
        line.textContent = "Descargando · " + detail;
        setTimeout(() => poll(), 1200);
      } else {
        line.textContent = state.status === "done" ? "Descarga completada · " + size(state.received || state.size)
          : state.status === "cancelled" ? "Descarga cancelada."
          : state.status === "idle" ? "No hay descargas en curso." : downloadError(state.error);
      }
    }
    return poll(initial?.status ? initial : null);
  }

  function showJob(job) {
    sheet("Descarga en JetKVM", "remote-job");
    p("Puedes cerrar este panel. El JetKVM seguirá descargando la imagen y podrás ver el progreso en USB.");
    return jetDownloadStatus(job);
  }

  async function fetchImage(session, url, mode, name) {
    const generation = epoch;
    const direct = mode !== "save";
    const kind = mode === "CDROM" ? "CD/DVD" : "disco USB";
    const warning = url.protocol === "http:" ?
      "HTTP no cifra la conexión con el servidor. Usa solo una red y una imagen de confianza. " : "";
    const operation = direct ? "El equipo verá un " + kind + " virtual mientras el servidor siga disponible."
      : "El " + family() + " guardará el archivo en su almacenamiento. Después podrás montarlo desde USB.";
    // The URL shown for confirmation intentionally omits query parameters.
    const summary = url.origin + url.pathname + (url.search ? " (con parámetros)" : "");
    const yes = await ask(direct ? "Montar desde la red" : "Descargar en " + family(),
      warning + operation, direct ? "Montar" : "Descargar", summary + (name ? "\n" + name : ""));
    if (!sameSession(session, generation) || activeView) return;
    if (!yes) return editor({ url: url.href, mode, name });
    if (usbBusy) throw Error("Hay otra operación USB en curso.");
    const isJet = jet();
    usbBusy = true;
    const visible = transferPanel(direct ? "Montando la imagen" : "Descarga en " + family(),
      direct ? "Comprobando el servidor…" : "Preparando la descarga…");
    let job, error;
    try {
      if (!isJet) {
        await request("remote", { url: url.href, name });
      } else if (direct) {
        if ((await session.rpc("getVirtualMediaState"))?.mode)
          throw Error("Desconecta primero la imagen que está montada.");
        if (!sameSession(session, generation)) return;
        await session.rpc("mountWithHTTP", { url: url.href, mode });
        const mounted = await session.rpc("getVirtualMediaState");
        if (mounted?.source !== "HTTP" || mounted.mode !== mode)
          throw Error("JetKVM no confirmó el montaje. Comprueba la unidad en USB.");
      } else {
        // The firmware discards an existing partial file when a remote
        // download starts. Preserve it unless explicitly deleted by the user.
        const list = await session.rpc("listStorageFiles");
        if (!Array.isArray(list?.files)) throw Error("No se pudo comprobar el almacenamiento.");
        if (list.files.some(f => f.filename === name || f.filename === name + partialSuffix))
          throw Error("Ya existe una imagen completa o parcial con ese nombre. Elige otro nombre.");
        if (!sameSession(session, generation)) return;
        job = await session.rpc("startStorageDownload", { url: url.href, filename: name });
        if (!job?.status) job = await downloadState(session);
      }
    } catch (e) {
      error = e.code === -32601 ? "Esta versión de JetKVM no ofrece esa operación."
        : /^(Ya existe una imagen|JetKVM no confirmó|Desconecta primero|No se pudo comprobar)/.test(e.message)
          ? e.message : downloadError(e.message);
    } finally { usbBusy = false; }
    if (!sameSession(session, generation)) return;
    if (error) {
      toast(error);
      if (visible()) return editor({ url: url.href, mode, name });
      return;
    }
    if (job) {
      if (visible()) return showJob(job);
      return toast("Consulta el estado de la descarga en USB.");
    }
    toast(direct ? "Imagen montada en el equipo." : "Archivo disponible en el Comet.");
    if (visible()) await back();
  }

  async function editor(previous = {}) {
    if (usbBusy) return toast("Hay una operación USB en curso.");
    sheet("Imagen desde URL", "remote-media");
    if (previewOnly()) return;
    const session = call, visible = currentPanel(), isJet = jet();
    let canSave = true;
    if (isJet) {
      const label = el("p", "Consultando el JetKVM…");
      section.append(label);
      let job;
      try { job = await downloadState(session); }
      catch (e) {
        if (!visible()) return;
        if (e.code !== -32601) {
          label.textContent = "No se ha podido consultar el JetKVM.";
          row("reload", "Volver a intentar", "", () => editor(previous));
          return;
        }
        canSave = false;
      }
      if (!visible()) return;
      if (job?.status === "downloading") return showJob(job);
      label.remove();
    }
    p("Usa un enlace directo de confianza al que pueda acceder el " + family() +
      ". No incluyas contraseñas ni datos privados. El KVM hará la petición al servidor.");
    const url = inputBox("https://servidor/imagen.iso", 4096, "url");
    url.id = "remoteUrl";
    url.setAttribute("aria-label", "URL de la imagen");
    let mode;
    if (isJet) {
      exclusive("Conexión directa", "jet",
        "JetKVM puede leer la imagen por rangos HTTP sin guardarla. Mantén el servidor disponible mientras esté montada.");
      const options = [["Montar como CD/DVD", "CDROM"], ["Montar como disco USB", "Disk"]];
      if (canSave) options.unshift(["Descargar en JetKVM", "save"]);
      mode = choices(options, previous.mode || (canSave ? "save" : "CDROM"), "Uso de la imagen");
      mode.id = "remoteMode";
    }
    const name = inputBox("Nombre del archivo", isJet ? 244 : 255);
    name.id = "remoteName";
    const note = el("p");
    section.append(note);
    const action = btn("", () => {
      const parsed = host.JetSession.imageUrl(url.value);
      const kind = mode?.value || "save";
      const filename = kind === "save" ? host.JetSession.imageName(name.value, isJet) : "";
      return fetchImage(session, parsed, kind, filename);
    }, "primary");
    action.id = "remoteAction";
    section.append(action, btn("Volver al USB", back, "secondary"));
    url.value = previous.url || "";
    name.value = previous.name || fileHint(url.value);
    let edited = !!previous.name;
    url.oninput = () => { if (!edited) name.value = fileHint(url.value); };
    name.oninput = () => { edited = !!name.value; };
    function update() {
      const direct = mode && mode.value !== "save";
      name.hidden = !!direct;
      note.textContent = direct ? "Usa un servidor que admita solicitudes HTTP por rangos de bytes."
        : isJet ? "Guarda una imagen .iso o .img y móntala después desde USB."
        : "El archivo se guardará en el Comet. Las imágenes ISO se pueden montar como CD/DVD.";
      action.textContent = direct ? "Montar desde la red" : "Descargar en " + family();
    }
    if (mode) mode.onchange = update;
    update();
  }

  function jetDeleteAction(item) {
    if (!jet() || demo || !item?.filename) return;
    const { filename, createdAt, size: bytes } = item;
    const partial = filename.endsWith(partialSuffix);
    const name = partial ? filename.slice(0, -partialSuffix.length) : filename;
    const session = call, generation = epoch;
    return row("x", partial ? "Eliminar archivo parcial" : "Eliminar imagen", name + " · " + size(bytes), async () => {
      if (usbBusy) throw Error("Hay otra operación USB en curso.");
      const yes = await ask(partial ? "Eliminar archivo parcial" : "Eliminar imagen",
        "Se borrará del almacenamiento de JetKVM. Esta acción no se puede deshacer.",
        "Eliminar", filename + " · " + size(bytes));
      if (!sameSession(session, generation) || activeView) return;
      if (!yes) return jetStorage();
      if (usbBusy) throw Error("Hay otra operación USB en curso.");
      usbBusy = true;
      const visible = transferPanel("USB virtual", "Comprobando la imagen…");
      try {
        const [media, list] = await Promise.all([session.rpc("getVirtualMediaState"), session.rpc("listStorageFiles")]);
        if (media?.mode) throw Error("Expulsa la unidad y desconéctala antes de borrar imágenes.");
        const found = list?.files?.find(f => f.filename === filename);
        if (!found || found.size !== bytes || found.createdAt !== createdAt)
          throw Error("La imagen ha cambiado. Actualiza la lista antes de eliminarla.");
        if (partial) {
          const state = await downloadState(session);
          if (state?.status === "downloading" && state.filename === name)
            throw Error("Cancela la descarga antes de borrar sus datos.");
        }
        if (!sameSession(session, generation)) return;
        await session.rpc("deleteStorageFile", { filename });
        toast("Archivo eliminado de JetKVM.");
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
