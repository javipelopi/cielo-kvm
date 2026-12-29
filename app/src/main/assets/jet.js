/*
 * Cielo • JetKVM LAN transport. Protocol references:
 * https://github.com/jetkvm/kvm/tree/release/0.5.12 (web.go, webrtc.go,
 * jsonrpc.go, internal/hidrpc, camera.go, microphone.go, usb_mass_storage.go).
 * The native bridge owns the authenticated signaling socket. All input,
 * video and virtual media travel over a single direct WebRTC connection.
 */
(function (host) {
  "use strict";
  const tr = globalThis.tr || (text => text);

  // Only expose the device operations used by a local console. Image URLs
  // are validated before reaching either the UI or the data channel.
  const methods = new Set([
    "getDeviceID", "getDeviceCapabilities", "getLocalVersion", "getNetworkState", "getNetworkSettings",
    "getSupportedVideoCodecs", "getVideoCodecPreference", "setVideoCodecPreference",
    "getEDIDPresets", "getCameraState", "getMicrophoneState", "getAudioConfig", "setAudioConfig",
    "getVideoState", "getStreamQualityFactor", "setStreamQualityFactor", "getEDID", "setEDID",
    "getHostDisplayIdleMode", "setHostDisplayIdleMode", "getVideoLogStatus",
    "getVideoSleepMode", "setVideoSleepMode",
    "getDisplayRotation", "setDisplayRotation", "getBacklightSettings", "setBacklightSettings",
    "getUSBState", "getUsbConfig", "getUsbDevices", "setUsbDeviceState", "setUsbDevices", "checkUsbDevices",
    "getUsbEmulationState", "setUsbEmulationState", "getMassStorageMode", "setMassStorageMode",
    "getKeyboardLayout", "setKeyboardLayout", "getKeyboardLedState", "getKeyDownState",
    "getActiveExtension", "getSerialSettings", "getDCPowerState", "setDCPowerState",
    "setDCRestoreState", "getATXState", "setATXPowerAction",
    "getWakeOnLanDevices", "sendWOLMagicPacket", "wakeHost",
    "getVirtualMediaState", "getStorageSpace", "listStorageFiles", "startStorageFileUpload",
    "mountWithStorage", "unmountImage", "deleteStorageFile",
    "startStorageDownload", "getStorageDownloadState", "cancelStorageDownload", "mountWithHTTP",
  ]);

  // USB HID Keyboard/Keypad usage page 0x07, indexed by KeyboardEvent.code.
  const usages = new Map();
  function row(first, codes) {
    codes.forEach((code, i) => { if (code) usages.set(code, first + i); });
  }
  row(4, Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ", c => "Key" + c));
  row(30, Array.from("1234567890", c => "Digit" + c));
  row(40, ["Enter", "Escape", "Backspace", "Tab", "Space", "Minus", "Equal",
    "BracketLeft", "BracketRight", "Backslash", null, "Semicolon", "Quote",
    "Backquote", "Comma", "Period", "Slash", "CapsLock"]);
  row(58, Array.from({ length: 12 }, (_, i) => "F" + (i + 1)));
  row(70, ["PrintScreen", "ScrollLock", "Pause", "Insert", "Home", "PageUp",
    "Delete", "End", "PageDown", "ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp",
    "NumLock", "NumpadDivide", "NumpadMultiply", "NumpadSubtract", "NumpadAdd", "NumpadEnter"]);
  row(89, Array.from("1234567890", c => "Numpad" + c));
  row(99, ["NumpadDecimal", "IntlBackslash", "ContextMenu", "Power", "NumpadEqual"]);
  row(104, Array.from({ length: 12 }, (_, i) => "F" + (i + 13)));
  row(127, ["AudioVolumeMute", "AudioVolumeUp", "AudioVolumeDown"]);
  row(224, ["ControlLeft", "ShiftLeft", "AltLeft", "MetaLeft",
    "ControlRight", "ShiftRight", "AltRight", "MetaRight"]);
  const buttons = new Map([["left", 1], ["right", 2], ["middle", 4], ["up", 8], ["down", 16]]);
  const clamp = (n, min, max) => Math.round(Math.max(min, Math.min(n, max)));
  const abs = n => Math.round((clamp(n, -32768, 32767) + 32768) * 32767 / 65535);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const validName = s => typeof s === "string" && s.trim() && s !== "." && !s.includes("..") &&
    !/[\/\\\x00-\x1f\x7f]/.test(s) && !s.endsWith(".incomplete") && new TextEncoder().encode(s).length <= 244;
  function close(obj) {
    try { obj?.close(); } catch (_) { /* Already detached. */ }
  }

  // Build text from the same legends as the visible keyboard. Preflight
  // the whole input to avoid typing a truncated or substituted string.
  function textPlan(text, layout, windows) {
    if (typeof text !== "string" || !["US", "ES", "CH"].includes(layout))
      throw Error(tr("Comprueba el texto y la distribución de teclado."));
    const keys = new host.Keys({});
    const map = new Map([[" ", [["Space"]]], ["\n", [["Enter"]]], ["\t", [["Tab"]]]]);
    const accents = { "´": "\u0301", "\u0060": "\u0300", "¨": "\u0308", "^": "\u0302" };
    const dead = new Map();
    for (const mod of [null, "ShiftLeft", windows ? "AltRight" : "AltLeft"]) {
      keys.held.clear();
      if (mod) keys.held.add(mod);
      for (const [code, label] of keys.layout(layout, windows).flat()) {
        if (!usages.has(code) || !/^(Key[A-Z]|Digit[0-9]|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Backquote|Comma|Period|Slash|IntlBackslash)$/.test(code)) continue;
        if (label.length !== 1 || map.has(label)) continue;
        const chord = mod ? [mod, code] : [code];
        if (layout !== "US" && accents[label]) {
          dead.set(accents[label], chord);
          map.set(label, [chord, ["Space"]]);
        } else map.set(label, [chord]);
      }
    }
    const plan = [];
    for (const c of text.replace(/\r\n?/g, "\n").normalize("NFC")) {
      if (map.has(c)) plan.push(...map.get(c));
      else {
        const [base, accent, more] = c.normalize("NFD");
        if (more || !dead.has(accent) || !map.has(base))
          throw Error(tr("El texto contiene caracteres que este teclado no puede escribir."));
        plan.push(dead.get(accent), ...map.get(base));
      }
    }
    return plan;
  }

  class JetSession {
    // Shared by the URL editor and RPC validation. Keep query strings (some
    // image servers need them), but never copy them into the file name.
    static imageUrl(value) {
      const raw = typeof value === "string" ? value.trim() : "";
      const authority = /^https?:\/\/([^/?#]+)/i.exec(raw)?.[1];
      let parsed;
      try { parsed = new URL(raw); } catch (_) { /* Handled below. */ }
      if (!parsed?.hostname || !authority || /[@%]/.test(authority) || parsed.username || parsed.password ||
          /[#\\\s\x00-\x1f\x7f]/.test(raw) || /%(?:0[\da-f]|1[\da-f]|7f)/i.test(raw) ||
          raw.length > 4096 || parsed.href.length > 4096 || parsed.port === "0")
        throw Error(tr("Usa una URL HTTP o HTTPS sin credenciales, espacios ni fragmentos."));
      const host = parsed.hostname.replace(/^\[|\]$/g, "").replace(/\.+$/, "");
      const ipv4 = /^\d+\.\d+\.\d+\.\d+$/.test(host);
      const [first, second] = host.split(".").map(Number);
      if (!host || /(^|\.)localhost$/i.test(host) ||
          (ipv4 && (!first || first === 127 || first >= 224 || (first === 169 && second === 254))) ||
          (host.includes(":") && !/^(?:f[cd][\da-f]{2}|[23][\da-f]{3}):/i.test(host)))
        throw Error(tr("Indica un servidor de archivos accesible desde el KVM."));
      return parsed;
    }

    static imageName(value, jet = true) {
      const name = typeof value === "string" ? value.trim() : "";
      if (!name || name.startsWith(".") || name === "lost+found" || /[/\\\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name) ||
          new TextEncoder().encode(name).length > (jet ? 244 : 255))
        throw Error(tr("Elige un nombre de archivo sencillo, sin rutas."));
      if (jet && (!validName(name) || !/\.(iso|img)$/i.test(name)))
        throw Error(tr("JetKVM necesita un nombre de imagen terminado en .iso o .img."));
      return name;
    }

    constructor({ video, audio, preview, onState, onEvent, onError }) {
      this.video = video;
      this.audio = audio;
      this.preview = preview;
      this.onState = onState;
      this.onEvent = onEvent;
      this.onError = onError;
      this.settings = { mic: false, camera: false, speaker: false, quality: "auto", facing: "user" };
      this.media = {};
      this.cameraStats = null;
      this.captureQueue = Promise.resolve();
      this.peers = {};
      this.state = "idle";
      this.failures = this.serial = 0;
      this.pending = new Map();
      this.held = new Set();
      this.mask = 0;
      this.x = this.y = 16384;
      this.releaseAll = this.releaseAll.bind(this);
      this.stop = this.stop.bind(this);
      this.visibility = () => { if (document.hidden) this.releaseAll(); };
    }

    status() { return this.state; }

    notify() {
      const ready = this.state === "ready";
      this.onState?.({
        ready, video: ready && !!this.link?.playing, mic: !!this.media.mic?.live,
        camera: !!this.media.camera?.live, speaker: !!this.media.speaker?.live,
      });
    }

    async configure(options = {}) {
      if (this.state === "closed") return;
      this.settings = { ...this.settings, ...options };
      if (this.state === "ready") return this.updateMedia();
      if (this.link?.outage) {
        for (const name of ["mic", "camera", "speaker"]) {
          if (!this.settings[name]) this.stopMedia(name);
        }
        this.notify();
      }
      if (this.state !== "idle") return;
      host.addEventListener("blur", this.releaseAll);
      host.addEventListener("pagehide", this.stop);
      document.addEventListener("visibilitychange", this.visibility);
      this.connect();
    }

    // Reconcile independent media controls. The per-feature object acts as
    // a cancellation token for permission dialogs and slow device responses.
    async updateMedia() {
      const tasks = [];
      for (const name of ["speaker", "mic", "camera"]) {
        const old = this.media[name];
        const options = this.settings;
        if (!options[name]) {
          if (old) {
            this.stopMedia(name);
            this.notify();
            if (name === "speaker") {
              const link = this.link;
              tasks.push(this.rpc("setAudioConfig", { params: { enabled: false } }).catch(() => {
                if (link === this.link) this.onError?.(tr("Audio silenciado. JetKVM no confirmó la desactivación."));
              }));
            }
          }
          continue;
        }
        if (old && (name !== "camera" || ["device", "facing", "quality"].every(k => options[k] === old.options[k])))
          continue;
        if (old) this.stopMedia(name);
        const media = this.media[name] = { options };
        const current = () => this.media[name] === media;
        media.fail = reason => {
          if (!current()) return;
          this.settings[name] = false;
          this.stopMedia(name);
          this.notify();
          this.onError?.(reason);
        };
        // Android WebView can handle only one permission prompt
        // at once. Serialize capture starts, but always stop tracks immediately.
        const start = async () => {
          if (!current()) return;
          try {
            if (name === "speaker") {
              if (!this.audio?.srcObject) return media.fail(tr("JetKVM no ha negociado una pista de audio."));
              await this.rpc("setAudioConfig", { params: { enabled: true } });
              if (!current()) return;
              if (!(await this.rpc("getAudioConfig"))?.enabled)
                return media.fail(tr("Activa el audio USB en JetKVM."));
              if (!current()) return;
              this.audio.muted = false;
              await this.audio.play();
            } else {
              const camera = name === "camera";
              const state = await this.rpc(camera ? "getCameraState" : "getMicrophoneState");
              if (!current()) return;
              if (!state?.active)
                return media.fail(camera ? tr("Activa la cámara USB en JetKVM.") : tr("Activa el micrófono USB en JetKVM."));
              const constraints = camera ? { video: host.cameraConstraints(options) }
                : { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } };
              const stream = await navigator.mediaDevices.getUserMedia(constraints);
              if (!current()) {
                for (const track of stream.getTracks()) track.stop();
                return;
              }
              media.stream = stream;
              const track = stream.getTracks()[0];
              track.onended = () => media.fail(camera ? tr("La cámara se ha detenido.") : tr("El micrófono se ha detenido."));
              if (camera) {
                const facing = track.getSettings().facingMode;
                if (!options.device && facing && facing !== options.facing)
                  return media.fail(tr("Elige otra cámara en Cámara y calidad."));
                this.peers.video.track = track;
                media.feed = host.cameraFeed(stream, options);
                this.preview.muted = true;
                this.preview.srcObject = media.feed.output;
                this.preview.play().catch(() => {});
                this.startCamera(media);
                return;
              }
              await this.link.audio.sender.replaceTrack(track);
            }
            if (current()) {
              media.live = true;
              this.notify();
            }
          } catch (error) {
            const reason = error?.name === "NotAllowedError" ? tr("Revisa los permisos del dispositivo.")
              : tr("Comprueba los dispositivos USB y la versión de JetKVM.");
            const message = name === "speaker" ? tr("No se pudo iniciar el audio.")
              : name === "mic" ? tr("No se pudo iniciar el micrófono.") : tr("No se pudo iniciar la cámara.");
            media.fail(message + " " + reason);
          }
        };
        if (name === "speaker") tasks.push(start());
        else tasks.push(this.captureQueue = this.captureQueue.then(start, start));
      }
      await Promise.all(tasks);
    }

    stopMedia(name) {
      const media = this.media[name];
      if (!media) return;
      delete this.media[name];
      if (name === "speaker" && this.audio) {
        this.audio.muted = true;
        this.audio.pause();
      }
      if (name === "mic" && this.link?.audio?.sender)
        this.link.audio.sender.replaceTrack(null).catch(() => {});
      if (name === "camera") {
        this.cameraStats = null;
        clearTimeout(media.timer);
        close(media.channel);
        if (this.preview) this.preview.srcObject = null;
        if (this.peers.video) this.peers.video.track = null;
        media.feed?.close();
      }
      for (const track of media.stream?.getTracks() || []) {
        track.onended = null;
        track.stop();
      }
    }

    // JetKVM's UVC gadget requests MJPEG, with the exact frame format chosen
    // by the target. A regular WebRTC video sender cannot feed that device.
    startCamera(media) {
      const channel = media.channel = this.link.pc.createDataChannel("camera", { ordered: true });
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { alpha: false });
      const limit = { eco: 0.55, auto: 0.75, hd: 0.91 }[media.options.quality] || 0.75;
      let format, busy = false, waiting = false, quality = limit, start = 0;
      let frames = 0, length = 0, last = 0;
      const current = () => this.media.camera === media;
      const fail = () => media.fail(tr("Se interrumpió la cámara USB de JetKVM."));
      const schedule = ms => {
        if (!current() || busy || waiting || !format) return;
        clearTimeout(media.timer);
        media.timer = setTimeout(encode, Math.max(0, ms));
      };
      async function encode() {
        const frame = format;
        if (!current() || !frame || busy || waiting) return;
        const source = media.feed.canvas || media.view;
        const w = source?.videoWidth || source?.width, h = source?.videoHeight || source?.height;
        if (!w || !h || channel.bufferedAmount > 65536) return schedule(40);
        busy = true;
        start = performance.now();
        try {
          const { width, height, maxSize, budget } = frame;
          if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
          }
          const ratio = Math.min(width / w, height / h);
          ctx.fillStyle = "black";
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(source, (width - w * ratio) / 2, (height - h * ratio) / 2, w * ratio, h * ratio);
          const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
          if (!current() || frame !== format) return;
          if (!blob || blob.type !== "image/jpeg") return fail();
          const target = Math.min(maxSize, budget || maxSize) * 0.88;
          if (blob.size > target) quality = Math.max(0.18, quality * 0.82);
          else if (blob.size < target * 0.75) quality = Math.min(limit, quality + 0.025);
          if (blob.size > maxSize) {
            if (quality <= 0.18) media.fail(tr("La imagen supera el tamaño admitido por la cámara USB."));
            return;
          }
          const bytes = new Uint8Array(await blob.arrayBuffer());
          if (!current() || frame !== format) return;
          length = bytes.length;
          // The first octet marks the final chunk. Keep each SCTP packet
          // below path MTU and avoid a backlog while the USB host is slow.
          for (let offset = 0; offset < bytes.length; offset += 1099) {
            if (channel.bufferedAmount > 128 * 1024) await wait(8);
            if (!current()) return;
            const part = bytes.subarray(offset, offset + 1099);
            const message = new Uint8Array(1 + part.length);
            message[0] = offset + part.length === bytes.length ? 1 : 0;
            message.set(part, 1);
            channel.send(message);
          }
          waiting = true;
          media.timer = setTimeout(fail, 5000);
        } catch (_) { fail(); }
        finally {
          busy = false;
          schedule(35);
        }
      }
      media.view = this.preview;
      channel.binaryType = "arraybuffer";
      media.timer = setTimeout(fail, 10000);
      channel.onopen = () => {
        if (!current()) return;
        clearTimeout(media.timer);
        media.live = true;
        this.notify();
      };
      channel.onclose = channel.onerror = fail;
      channel.onmessage = ({ data }) => {
        if (!current()) return;
        if (typeof data === "string") {
          let msg;
          try { msg = JSON.parse(data); } catch (_) { return; }
          format = null;
          this.cameraStats = null;
          frames = last = 0;
          if (msg?.streaming) {
            const { width, height, fps, maxSize, budget } = msg;
            if (![width, height, maxSize].every(n => Number.isSafeInteger(n) && n > 0) ||
                width > 3840 || height > 2160 || maxSize > 8 * 1024 * 1024 || !Number.isFinite(fps))
              return fail();
            format = { width, height, fps: clamp(fps, 1, 30), maxSize, budget };
          }
          this.onEvent?.("cameraStream", format);
          schedule(0);
        } else if (waiting && data?.byteLength === 6) {
          clearTimeout(media.timer);
          waiting = false;
          if (format) {
            const now = performance.now();
            const instant = last ? 1000 / Math.max(1, now - last) : 0;
            const previous = this.cameraStats?.fps;
            this.cameraStats = { width: format.width, height: format.height,
              fps: previous ? previous * 0.8 + instant * 0.2 : instant, bytes: length, frames: ++frames };
            last = now;
            schedule(1000 / format.fps - (now - start));
          }
        }
      };
    }

    connect() {
      this.state = "connecting";
      const link = this.link = { local: [], remote: [] };
      const fail = () => this.lost(link);
      try {
        const socket = link.socket = new host.CieloSocket("/webrtc/signaling/client");
        link.deadline = setTimeout(fail, 20000);
        let messages = Promise.resolve();
        socket.onmessage = ({ data }) => {
          // Serialize description changes and trickled ICE, including Safari
          // where setRemoteDescription can take several event loop turns.
          messages = messages.then(() => {
            if (link !== this.link || data === "pong") return;
            if (data === "ping") return socket.send("pong");
            return this.signal(link, JSON.parse(data));
          }).catch(fail);
        };
        socket.onerror = socket.onclose = event => {
          if (link !== this.link) return;
          if (event?.code === 4001) return this.superseded();
          if ([4003, 401, 403].includes(event?.code)) {
            this.stop();
            this.onError?.(tr("La sesión de JetKVM ha caducado. Vuelve a conectar."));
            return;
          }
          // Once established the media and data channels operate independently.
          if (this.state !== "ready") fail();
        };
        this.notify();
      } catch (_) { fail(); }
    }

    async signal(link, { type, data }) {
      if (type === "other-session-connected") return this.superseded();
      if (type === "device-metadata" && !link.pc) {
        if (!data?.deviceVersion) {
          this.stop();
          this.onError?.(tr("Actualiza JetKVM para usar la señalización WebRTC local."));
          return;
        }
        const pc = link.pc = new RTCPeerConnection({ iceServers: [] });
        link.version = data.deviceVersion;
        this.peers.video = { pc };
        pc.addTransceiver("video", { direction: "recvonly" });
        // Negotiate the slot up front. It sends nothing until the user
        // explicitly enables the microphone and grants capture permission.
        if (this.audio) link.audio = pc.addTransceiver("audio", { direction: "sendrecv" });
        this.channels(link);
        pc.ontrack = ({ track, receiver }) => {
          if (typeof CieloTuning !== "undefined") CieloTuning.buffer(receiver);
          if (link !== this.link) return;
          if (track.kind === "audio" && this.audio) {
            this.audio.muted = true;
            this.audio.srcObject = new MediaStream([track]);
            return;
          }
          if (track.kind !== "video") return;
          link.desktop = track;
          const failed = () => { if (link.desktop === track) this.lost(link); };
          track.onended = failed;
          this.video.muted = true;
          this.video.srcObject = new MediaStream([track]);
          this.video.onplaying = () => {
            if (link !== this.link) return;
            link.playing = true;
            this.notify();
          };
          this.video.play().catch(failed);
        };
        pc.onconnectionstatechange = () => {
          if (link !== this.link) return;
          if (["failed", "closed"].includes(pc.connectionState)) this.lost(link);
          else if (pc.connectionState === "disconnected" && !link.outage) {
            this.releaseAll();
            if (link !== this.link) return;
            // Block new input while a route is changing. A click must not
            // be queued against the last frame of a disconnected desktop.
            this.state = "connecting";
            this.notify();
            link.outage = setTimeout(() => this.lost(link), 4000);
          } else if (pc.connectionState === "connected" && link.outage) {
            clearTimeout(link.outage);
            link.outage = null;
            if (link.rpc.readyState === "open") {
              link.rpc.onopen();
            }
          }
        };
        pc.onicecandidate = ({ candidate }) => {
          if (!candidate || link !== this.link || link.socket.readyState !== 1) return;
          const msg = JSON.stringify({ type: "new-ice-candidate", data: candidate });
          if (!link.offered) link.local.push(msg);
          else {
            try { link.socket.send(msg); } catch (_) { if (!link.answered) this.lost(link); }
          }
        };
        await pc.setLocalDescription(await pc.createOffer());
        if (link !== this.link) return;
        const sd = btoa(JSON.stringify(pc.localDescription));
        link.socket.send(JSON.stringify({ type: "offer", data: { sd } }));
        link.offered = true;
        for (const msg of link.local.splice(0)) link.socket.send(msg);
      } else if (type === "answer" && link.offered && !link.answered) {
        await link.pc.setRemoteDescription(JSON.parse(atob(data)));
        if (link !== this.link) return;
        link.answered = true;
        for (const ice of link.remote.splice(0)) await this.addCandidate(link, ice);
      } else if (type === "new-ice-candidate" && data?.candidate) {
        if (link.answered) await this.addCandidate(link, data);
        else if (link.remote.length < 128) link.remote.push(data);
      }
    }

    async addCandidate(link, ice) {
      // A device can advertise LAN, Tailscale and IPv6 at once. Failure of
      // one candidate must not interrupt an already working route.
      if (link !== this.link) return;
      try { await link.pc.addIceCandidate(ice); } catch (_) { /* ICE still has a deadline. */ }
    }

    superseded() {
      // Respect the new console. Reconnecting here would evict it.
      this.stop();
      this.onError?.(tr("Otra sesión ha tomado el control de JetKVM."));
      this.onEvent?.("otherSessionConnected");
    }

    channels(link) {
      const rpc = link.rpc = link.pc.createDataChannel("rpc");
      const hid = link.hid = link.pc.createDataChannel("hidrpc");
      hid.binaryType = "arraybuffer";
      hid.onopen = () => {
        if (link === this.link) this.transmit(hid, new Uint8Array([1, 1]));
      };
      hid.onmessage = ({ data }) => {
        if (link !== this.link || !(data instanceof ArrayBuffer)) return;
        const [type, value, ...keys] = new Uint8Array(data);
        if (type === 1 && value === 1) link.binary = true;
        if (type === 0x32) this.onEvent?.("keyboardLedState", {
          num_lock: !!(value & 1), caps_lock: !!(value & 2), scroll_lock: !!(value & 4),
          compose: !!(value & 8), kana: !!(value & 16), shift: !!(value & 64),
        });
        if (type === 0x33) this.onEvent?.("keysDownState", { modifier: value, keys });
      };
      hid.onclose = () => { if (link.binary) this.lost(link); };
      rpc.onopen = () => {
        if (link !== this.link || link.outage) return;
        clearTimeout(link.deadline);
        this.failures = 0;
        this.state = "ready";
        this.notify();
        this.updateMedia();
      };
      rpc.onclose = rpc.onerror = () => this.lost(link);
      rpc.onmessage = ({ data }) => {
        if (link !== this.link) return;
        let msg;
        try { msg = JSON.parse(data); } catch (_) { return; }
        if (msg?.jsonrpc !== "2.0") return;
        if (msg.method) {
          if (msg.method === "otherSessionConnected") return this.superseded();
          if (msg.method === "usbState") link.usbState = msg.params;
          this.onEvent?.(msg.method, msg.params);
          return;
        }
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.error) {
          const error = Error(msg.error.code === -32601 ? tr("Esta versión de JetKVM no ofrece esa función.")
            : String(msg.error.data || msg.error.message || tr("JetKVM rechazó la solicitud.")));
          error.code = msg.error.code;
          p.reject(error);
        } else p.resolve(msg.result);
      };
    }

    transmit(channel, data) {
      try {
        if (channel?.readyState !== "open" || channel.bufferedAmount > 32768)
          throw Error(tr("El canal no está disponible."));
        channel.send(data);
        return true;
      } catch (_) {
        if (this.link) this.lost(this.link);
        return false;
      }
    }

    rpc(method, params = {}) {
      return new Promise((resolve, reject) => {
        if (!methods.has(method)) throw Error(tr("Operación no disponible en Cielo."));
        if (this.state !== "ready") throw Error(tr("JetKVM no está conectado."));
        if (method === "getUSBState" && this.link.usbState) return resolve(this.link.usbState);
        if (["mountWithStorage", "startStorageFileUpload"].includes(method) &&
            !validName(params.filename)) throw Error(tr("Nombre de archivo no válido."));
        if (method === "deleteStorageFile" &&
            !(typeof params.filename === "string" && validName(params.filename.replace(/\.incomplete$/, ""))))
          throw Error(tr("Nombre de archivo no válido."));
        if ((method === "mountWithHTTP" || method === "startStorageDownload") &&
            params.insecure !== undefined && params.insecure !== false)
          throw Error(tr("No se puede omitir la verificación TLS."));
        if (method === "mountWithHTTP") {
          if (!["CDROM", "Disk"].includes(params.mode)) throw Error(tr("Modo USB no disponible."));
          params = { url: JetSession.imageUrl(params.url).href, mode: params.mode };
        }
        if (method === "startStorageDownload")
          params = { url: JetSession.imageUrl(params.url).href, filename: JetSession.imageName(params.filename) };
        const id = ++this.serial;
        const data = JSON.stringify({ jsonrpc: "2.0", id, method, params });
        const timer = setTimeout(() => {
          this.pending.delete(id);
          reject(Error(tr("JetKVM no ha respondido a tiempo.")));
        }, 15000);
        this.pending.set(id, { resolve, reject, timer });
        this.transmit(this.link.rpc, data);
      });
    }

    report(method, params) {
      return this.state === "ready" &&
        this.transmit(this.link.rpc, JSON.stringify({ jsonrpc: "2.0", method, params }));
    }

    lost(link) {
      if (link !== this.link) return;
      this.state = "offline";
      this.dispose();
      const ms = Math.min(10000, 600 * 2 ** Math.min(5, this.failures++));
      this.retry = setTimeout(() => this.connect(), ms);
      this.notify();
      if (this.failures === 1) this.onError?.(tr("Reconectando con JetKVM…"));
    }

    dispose() {
      const link = this.link;
      for (const name of ["camera", "mic", "speaker"]) this.stopMedia(name);
      // Do not restore private capture after a drop or device change.
      this.settings.mic = this.settings.camera = false;
      if (this.audio) this.audio.srcObject = null;
      this.link = null;
      clearTimeout(this.retry);
      clearTimeout(link?.deadline);
      clearTimeout(link?.outage);
      this.cancelUpload();
      for (const p of this.pending.values()) {
        clearTimeout(p.timer);
        p.reject(Error(tr("Se cerró la sesión de JetKVM.")));
      }
      this.pending.clear();
      this.reset();
      if (link?.pc) {
        this.video.onplaying = null;
        this.video.srcObject = null;
        this.peers = {};
        close(link.pc);
      }
      close(link?.socket);
    }

    stop() {
      if (this.state === "closed") return;
      this.releaseAll();
      this.state = "closed";
      host.removeEventListener("blur", this.releaseAll);
      host.removeEventListener("pagehide", this.stop);
      document.removeEventListener("visibilitychange", this.visibility);
      this.dispose();
      this.notify();
    }

    // Do not change transport during a chord, even when the binary handshake
    // arrives late. JetKVM has independent queues for HID and JSON RPC.
    key(code, down) {
      const usage = usages.get(code);
      this.onActivity?.();
      if (this.state !== "ready" || !usage || this.pasting) return false;
      if (this.held.has(usage) === !!down) return true;
      if (down && usage < 224 && [...this.held].filter(n => n < 224).length >= 6) return false;
      if (!this.held.size) this.binaryKeys = this.link.binary;
      down ? this.held.add(usage) : this.held.delete(usage);
      if (this.binaryKeys) {
        if (!this.held.size) {
          clearInterval(this.holdTimer);
          this.holdTimer = null;
        } else if (!this.holdTimer) {
          const link = this.link;
          this.holdTimer = setInterval(() => {
            if (link === this.link && this.held.size) this.transmit(link.hid, new Uint8Array([9]));
          }, 50);
        }
        return this.transmit(this.link.hid, new Uint8Array([5, usage, down ? 1 : 0]));
      }
      let modifier = 0;
      const keys = [];
      for (const n of this.held) {
        if (n >= 224) modifier |= 1 << (n - 224);
        else keys.push(n);
      }
      return this.report("keyboardReport", { modifier, keys });
    }

    move(x, y) {
      if (this.state !== "ready" || !Number.isFinite(x) || !Number.isFinite(y)) return false;
      this.onActivity?.("absolute",x,y);
      this.x = abs(x);
      this.y = abs(y);
      this.rel = false;
      if (this.frame == null) this.frame = requestAnimationFrame(() => this.flush());
      return true;
    }

    flush() {
      if (this.frame == null) return true;
      cancelAnimationFrame(this.frame);
      this.frame = null;
      return this.pointer();
    }

    relative(dx, dy) {
      if (this.state !== "ready" || !Number.isFinite(dx) || !Number.isFinite(dy) || !this.flush())
        return false;
      this.onActivity?.("relative");
      this.rel = true;
      dx = clamp(dx, -2048, 2048);
      dy = clamp(dy, -2048, 2048);
      // Signed 8-bit deltas on the wire. Split quick flicks without overflow.
      const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 127);
      for (let i = steps; i; i--) {
        const x = Math.round(dx / i), y = Math.round(dy / i);
        if (!this.pointer(x, y)) return false;
        dx -= x;
        dy -= y;
      }
      return true;
    }

    pointer(dx = 0, dy = 0) {
      if (this.state !== "ready") return false;
      if (this.link.binary) {
        if (this.rel) return this.transmit(this.link.hid, new Uint8Array([6, dx, dy, this.mask]));
        const data = new Uint8Array(10);
        const view = new DataView(data.buffer);
        data[0] = 3;
        view.setInt32(1, this.x);
        view.setInt32(5, this.y);
        data[9] = this.mask;
        return this.transmit(this.link.hid, data);
      }
      return this.rel ? this.report("relMouseReport", { dx, dy, buttons: this.mask }) :
        this.report("absMouseReport", { x: this.x, y: this.y, buttons: this.mask });
    }

    idle() {
      return !this.pasting && !this.mask && !this.held.size && this.frame == null;
    }

    button(name, down) {
      this.onActivity?.();
      const bit = buttons.get(name);
      if (this.state !== "ready" || !bit || !this.flush()) return false;
      if (!!(this.mask & bit) === !!down) return true;
      this.mask = down ? this.mask | bit : this.mask & ~bit;
      return this.pointer();
    }

    wheel(x, y) {
      this.onActivity?.();
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
      const wheelY = clamp(y, -127, 127), wheelX = clamp(x, -127, 127);
      return !!(wheelY || wheelX) && this.flush() && this.report("wheelReport", { wheelY, wheelX });
    }

    reset() {
      this.pasting = null;
      if (this.frame != null) cancelAnimationFrame(this.frame);
      clearInterval(this.holdTimer);
      this.frame = this.holdTimer = null;
      this.held.clear();
      this.mask = 0;
      this.rel = false;
      this.onReset?.();
    }

    releaseAll() {
      this.pasting = null;
      if (this.state === "ready") {
        this.flush();
        if (this.mask) {
          this.mask = 0;
          this.pointer();
        }
        if (this.held.size && this.state === "ready") {
          if (this.binaryKeys) {
            for (const usage of this.held) {
              if (!this.transmit(this.link.hid, new Uint8Array([5, usage, 0]))) break;
            }
          } else this.report("keyboardReport", { modifier: 0, keys: [] });
        }
      }
      this.reset();
    }

    async paste(text, layout = "ES", windows = false) {
      if (this.state !== "ready" || this.pasting) throw Error(tr("El teclado no está disponible."));
      const plan = textPlan(text, layout, windows);
      this.releaseAll();
      const task = this.pasting = {};
      try {
        for (const chord of plan) {
          if (this.pasting !== task || this.state !== "ready") throw Error(tr("Pegado interrumpido."));
          // One complete press and release per glyph. No remote macro
          // persists on the device if this window loses focus.
          const modifier = chord.length > 1 ? 1 << (usages.get(chord[0]) - 224) : 0;
          const key = usages.get(chord[chord.length - 1]);
          const send = (mod, code) => this.link.binary ?
            this.transmit(this.link.hid, new Uint8Array([2, mod, code, 0, 0, 0, 0, 0])) :
            this.report("keyboardReport", { modifier: mod, keys: code ? [code] : [] });
          if (!send(modifier, key) || !send(0, 0)) throw Error(tr("Pegado interrumpido."));
          await wait(24);
        }
      } finally {
        if (this.pasting === task) this.pasting = null;
      }
    }

    cancelUpload() {
      if (!this.uploading) return;
      this.uploading.cancelled = true;
      this.uploading.abort?.(Error(tr("Subida cancelada.")));
    }

    async upload(file, onProgress) {
      if (this.uploading) throw Error(tr("Ya hay una subida en curso."));
      if (!file || !validName(file.name) || !Number.isSafeInteger(file.size) || file.size <= 0)
        throw Error(tr("Elige una imagen de disco válida con un nombre sencillo."));
      const task = this.uploading = {};
      const filename = file.name, size = file.size;
      const check = () => {
        if (task.cancelled) throw Error(tr("Subida cancelada."));
      };
      try {
        const result = await this.rpc("startStorageFileUpload", { filename, size });
        check();
        const { alreadyUploadedBytes: offset, dataChannel } = result;
        if (!Number.isSafeInteger(offset) || offset < 0 || offset >= size ||
            !/^upload_[a-z0-9-]{1,80}$/i.test(dataChannel))
          throw Error(tr("No se puede reanudar esta imagen. Prueba con otro nombre."));
        const channel = this.link.pc.createDataChannel(dataChannel);
        await new Promise((resolve, reject) => {
          let sent = offset, received = offset, busy = false, done = false, timer;
          const finish = (error) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            task.abort = null;
            close(channel);
            if (error) reject(error);
            else resolve();
          };
          task.abort = finish;
          const refresh = () => {
            clearTimeout(timer);
            timer = setTimeout(() => finish(Error(tr("JetKVM no confirma la subida."))), 45000);
          };
          // Read one small slice at a time. Keep enough space in the SCTP
          // queue for interactive keyboard and pointer traffic.
          const pump = async () => {
            if (busy || done || channel.readyState !== "open") return;
            busy = true;
            try {
              while (!done && sent < size && channel.bufferedAmount < 512 * 1024) {
                const end = Math.min(size, sent + 16384);
                const bytes = await file.slice(sent, end).arrayBuffer();
                if (done) return;
                if (bytes.byteLength !== end - sent) throw Error(tr("No se pudo leer la imagen."));
                channel.send(bytes);
                sent = end;
              }
            } catch (err) { finish(err); }
            finally { busy = false; }
          };
          channel.bufferedAmountLowThreshold = 128 * 1024;
          channel.onopen = channel.onbufferedamountlow = pump;
          channel.onmessage = ({ data }) => {
            if (done) return;
            let msg;
            try { msg = JSON.parse(data); } catch (_) { return; }
            const n = msg?.AlreadyUploadedBytes;
            if (msg?.Size !== size || !Number.isSafeInteger(n) || n < received || n > sent) return;
            received = n;
            refresh();
            if (n < size) onProgress?.(n, size);
            else finish();
          };
          channel.onerror = () => finish(Error(tr("No se pudo subir la imagen a JetKVM.")));
          // Certain firmware revisions close before sending the last ACK.
          // Always verify the final name and byte count through listStorageFiles.
          channel.onclose = () => finish(sent < size ? Error(tr("Subida interrumpida.")) : null);
          refresh();
          onProgress?.(offset, size);
        });
        for (let attempt = 0; attempt < 6; attempt++) {
          check();
          if (attempt) await wait(250);
          check();
          const list = await this.rpc("listStorageFiles");
          check();
          if (list?.files?.some(f => f.filename === filename && f.size === size)) {
            onProgress?.(size, size);
            return filename;
          }
        }
        throw Error(tr("JetKVM no ha confirmado el archivo completo."));
      } finally {
        if (this.uploading === task) this.uploading = null;
      }
    }
  }

  host.JetSession = JetSession;
})(window);
