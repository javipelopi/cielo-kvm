/*
 * Cielo • JetKVM LAN transport. Protocol references:
 * https://github.com/jetkvm/kvm/tree/release/0.5.12 (web.go, webrtc.go,
 * jsonrpc.go, internal/hidrpc, camera.go, microphone.go, usb_mass_storage.go).
 * The native bridge owns the authenticated signaling socket. All input,
 * video and virtual media travel over a single direct WebRTC connection.
 */
interface JetTargets extends Omit<MediaTargets, "audio" | "onState"> {
  audio?: HTMLAudioElement;
  onState?(state: MediaState & { ready: boolean }): void;
  onEvent?(name: string, value?: unknown): void;
}

type JetMediaKind = "speaker" | "mic" | "camera";
interface JetCapture {
  options: PlaybackSettings;
  fail(reason: string): void;
  live?: boolean;
  timer?: number;
  stream?: MediaStream;
  channel?: RTCDataChannel;
  feed?: CameraFeed;
}

interface JetFormat {
  width: number;
  height: number;
  fps: number;
  maxSize: number;
  budget?: number;
}

interface JetLink {
  local: string[];
  remote: RTCIceCandidateInit[];
  socket?: NativeSocket;
  pc?: RTCPeerConnection;
  audio?: RTCRtpTransceiver;
  desktop?: MediaStreamTrack;
  rpc?: RTCDataChannel;
  hid?: RTCDataChannel;
  version?: string;
  deadline?: number;
  outage?: number;
  playing?: boolean;
  offered?: boolean;
  answered?: boolean;
  binary?: boolean;
  usbState?: unknown;
}

interface JetUpload {
  cancelled?: boolean;
  abort?(error: Error): void;
}

interface JetResponses {
  setAudioConfig: void;
  getAudioConfig: { enabled: boolean };
  getCameraState: { active: boolean };
  getMicrophoneState: {
    active: boolean;
    enabled?: boolean; open?: boolean; sharing?: boolean;
    hostListening?: boolean; muted?: boolean; volumeDb?: number;
    packets?: number; lost?: number; error?: string;
  };
  startStorageFileUpload: { alreadyUploadedBytes: number; dataChannel: string };
  listStorageFiles: { files: Array<{ filename: string; size: number; createdAt?: string | number }> };
}
interface JetReply {
  timer: number;
  resolve(value: unknown): void;
  reject(error: Error): void;
}
type JetSignal = { type: "other-session-connected" }
  | { type: "device-metadata"; data: { deviceVersion: string } }
  | { type: "answer"; data: string }
  | { type: "new-ice-candidate"; data: RTCIceCandidateInit };

type JetSession = InstanceType<typeof JetDriver>;
declare var JetSession: typeof JetDriver;
interface Window { JetSession: typeof JetDriver }

const JetDriver = (function (host: Window) {
  "use strict";
  const tr = globalThis.tr || ((text: string) => text);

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

  const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
  const validName = (s: unknown): s is string => typeof s === "string" && !!s.trim() && s !== "." && !s.includes("..") &&
    !/[\/\\\x00-\x1f\x7f]/.test(s) && !s.endsWith(".incomplete") && new TextEncoder().encode(s).length <= 244;
  function close(obj?: {close(): void}) {
    try { obj?.close(); } catch (_) { /* Already detached. */ }
  }

  class JetSession implements CieloHidSession, ConferenceSession {
    // Shared by the URL editor and RPC validation. Keep query strings (some
    // image servers need them), but never copy them into the file name.
    static imageUrl(value: unknown): URL {
      const raw = typeof value === "string" ? value.trim() : "";
      const authority = /^https?:\/\/([^/?#]+)/i.exec(raw)?.[1];
      let parsed: URL | undefined;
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

    static imageName(value: unknown, jet = true): string {
      const name = typeof value === "string" ? value.trim() : "";
      if (!name || name.startsWith(".") || name === "lost+found" || /[/\\\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name) ||
          new TextEncoder().encode(name).length > (jet ? 244 : 255))
        throw Error(tr("Elige un nombre de archivo sencillo, sin rutas."));
      if (jet && (!validName(name) || !/\.(iso|img)$/i.test(name)))
        throw Error(tr("Para usar la imagen con JetKVM, su nombre debe terminar en .iso o .img."));
      return name;
    }

    readonly video: HTMLVideoElement;
    readonly audio?: HTMLAudioElement;
    readonly preview?: HTMLVideoElement;
    readonly beforeMicSend?: MediaTargets["beforeMicSend"];
    readonly onState?: JetTargets["onState"];
    readonly onError?: JetTargets["onError"];
    readonly onEvent?: JetTargets["onEvent"];
    onActivity?: InputActivity;
    onReset?: () => void;

    settings: PlaybackSettings = {mic: false, camera: false, speaker: false, quality: "auto", facing: "user"};
    cameraStats: { width: number; height: number; fps: number; bytes: number; frames: number } | null = null;
    peers: { video?: { pc: RTCPeerConnection; track?: MediaStreamTrack } } = {};
    link: JetLink | null = null;

    private state: InputState = "idle";
    private readonly media: Partial<Record<JetMediaKind, JetCapture>> = {};
    private captureQueue: Promise<void> = Promise.resolve();
    private failures = 0;
    private serial = 0;
    private readonly pending = new Map<number, JetReply>();
    private readonly held = new Set<number>();
    private mask = 0;
    private x = 0;
    private y = 0;
    private rel = false;
    private binaryKeys = false;
    private frame?: number;
    private retry?: number;
    private holdTimer?: number;
    private pasting: object | null = null;
    private uploading: JetUpload | null = null;
    private readonly visibility = () => { if (document.hidden) this.releaseAll(); };

    constructor({ video, audio, preview, beforeMicSend, onState, onEvent, onError }: JetTargets) {
      this.video = video;
      this.audio = audio;
      this.preview = preview;
      this.beforeMicSend = beforeMicSend;
      this.onState = onState;
      this.onEvent = onEvent;
      this.onError = onError;
      this.releaseAll = this.releaseAll.bind(this);
      this.stop = this.stop.bind(this);
    }

    status(): InputState { return this.state; }

    audioInfo(): SessionAudioInfo {
      return { mic: this.media.mic?.stream, pc: this.link?.pc };
    }

    async refreshMicrophone(): Promise<void> {
      if (this.state === "ready" && this.settings.mic) await this.updateMedia("mic");
    }

    async repairAudio(): Promise<void> {
      if (this.state === "ready" && (this.settings.mic || this.settings.speaker)) await this.updateMedia("audio");
    }

    private notify(): void {
      const ready = this.state === "ready";
      this.onState?.({
        ready, video: ready && !!this.link?.playing, mic: !!this.media.mic?.live,
        camera: !!this.media.camera?.live, speaker: !!this.media.speaker?.live,
      });
    }

    async configure(options: Partial<PlaybackSettings> = {}): Promise<void> {
      if (this.state === "closed") return;
      this.settings = { ...this.settings, ...options };
      if (this.state === "ready") return this.updateMedia();
      if (this.link?.outage) {
        for (const name of ["mic", "camera", "speaker"] as const) {
          if (!this.settings[name] || (name === "mic" && this.media.mic?.options.micDevice !== this.settings.micDevice))
            this.stopMedia(name);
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
    private async updateMedia(restart?: "mic" | "audio"): Promise<void> {
      const tasks: Promise<void>[] = [];
      for (const name of ["speaker", "mic", "camera"] as const) {
        const old = this.media[name];
        const options = this.settings;
        if (!options[name]) {
          if (old) {
            this.stopMedia(name);
            this.notify();
            if (name === "speaker") {
              const link = this.link;
              tasks.push(this.rpc("setAudioConfig", { params: { enabled: false } }).catch(() => {
                if (link === this.link) this.onError?.(tr("Cielo ha silenciado el audio, pero JetKVM no ha confirmado que haya dejado de enviarlo."));
              }));
            }
          }
          continue;
        }
        if (old) {
          const changed = name === "camera"
            ? (["device", "facing", "quality"] as const).some(k => options[k] !== old.options[k])
            : name === "mic" ? !!restart || options.micDevice !== old.options.micDevice : restart === "audio";
          if (!changed) continue;
          this.stopMedia(name);
        }
        const current = () => this.media[name] === media;
        const media: JetCapture = {
          options,
          fail: reason => {
            if (!current()) return;
            this.settings[name] = false;
            this.stopMedia(name);
            this.notify();
            this.onError?.(reason);
          },
        };
        this.media[name] = media;
        if (old) this.notify();
        // Android WebView can handle only one permission prompt
        // at once. Serialize capture starts, but always stop tracks immediately.
        const start = async () => {
          if (!current()) return;
          try {
            if (name === "speaker") {
              if (!this.audio?.srcObject) return media.fail(tr("La sesión de JetKVM no tiene pista de audio."));
              // JetKVM 0.5.12 ignores a repeated "enabled: true". Cycle
              // only its sound capture, leaving the shared peer connected.
              if (restart === "audio" && old) {
                await this.rpc("setAudioConfig", { params: { enabled: false } });
                if (!current()) return;
              }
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
                : { audio: microphoneConstraints(options.micDevice) };
              const stream = await navigator.mediaDevices.getUserMedia(constraints);
              if (!current()) {
                for (const track of stream.getTracks()) track.stop();
                return;
              }
              media.stream = stream;
              const track = camera ? stream.getVideoTracks()[0] : stream.getAudioTracks()[0];
              if (!track || track.readyState !== "live") return media.fail(tr("Falta una pista multimedia."));
              track.onended = () => media.fail(camera ? tr("La cámara se ha detenido.") : tr("El micrófono se ha detenido."));
              if (camera) {
                const facing = track.getSettings().facingMode;
                if (!options.device && facing && facing !== options.facing)
                  return media.fail(tr("Elige otra cámara en Cámara y calidad."));
                if (!this.peers.video || !this.preview) return media.fail(tr("No se pudo iniciar la cámara."));
                this.peers.video.track = track;
                media.feed = host.cameraFeed(stream, options);
                this.preview.muted = true;
                this.preview.srcObject = media.feed.output;
                this.preview.play().catch(() => {});
                this.startCamera(media, this.peers.video.pc, media.feed, this.preview);
                return;
              }
              const audio = this.link?.audio;
              if (!audio || (audio.currentDirection && !["sendrecv", "sendonly"].includes(audio.currentDirection)))
                return media.fail(tr("Activa el micrófono USB en JetKVM."));
              this.beforeMicSend?.(track);
              await audio.sender.replaceTrack(track);
            }
            if (current()) {
              media.live = true;
              this.notify();
            }
          } catch (error) {
            const reason = error instanceof Error && error.name === "NotAllowedError" ? tr("Revisa los permisos del dispositivo.")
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

    private stopMedia(name: JetMediaKind): void {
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
        if (this.peers.video) delete this.peers.video.track;
        media.feed?.close();
      }
      for (const track of media.stream?.getTracks() || []) {
        track.onended = null;
        track.stop();
      }
    }

    // JetKVM's UVC gadget requests MJPEG, with the exact frame format chosen
    // by the target. A regular WebRTC video sender cannot feed that device.
    private startCamera(media: JetCapture, pc: RTCPeerConnection, feed: CameraFeed, preview: HTMLVideoElement): void {
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) return media.fail(tr("No se pudo iniciar la cámara."));
      const ctx = context;
      const channel = media.channel = pc.createDataChannel("camera", { ordered: true });
      const limit = media.options.quality === "eco" ? 0.55 : media.options.quality === "hd" ? 0.91 : 0.75;
      let format: JetFormat | null, busy = false, waiting = false, quality = limit, start = 0;
      let frames = 0, length = 0, last = 0;
      const current = () => this.media.camera === media;
      const fail = () => media.fail(tr("Se interrumpió la cámara USB de JetKVM."));
      const schedule = (ms: number) => {
        if (!current() || busy || waiting || !format) return;
        clearTimeout(media.timer);
        media.timer = setTimeout(encode, Math.max(0, ms));
      };
      async function encode() {
        const frame = format;
        if (!current() || !frame || busy || waiting) return;
        const source = feed.canvas || preview;
        const w = feed.canvas?.width || preview.videoWidth || source.width;
        const h = feed.canvas?.height || preview.videoHeight || source.height;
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
          const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
          if (!current() || frame !== format) return;
          if (!blob || blob.type !== "image/jpeg") return fail();
          const target = Math.min(maxSize, budget || maxSize) * 0.88;
          if (blob.size > target) quality = Math.max(0.18, quality * 0.82);
          else if (blob.size < target * 0.75) quality = Math.min(limit, quality + 0.025);
          if (blob.size > maxSize) {
            if (quality <= 0.18) media.fail(tr("La imagen es demasiado grande para la cámara USB."));
            return;
          }
          const bytes = new Uint8Array(await blob.arrayBuffer());
          if (!current() || frame !== format) return;
          length = bytes.length;
          // The first octet marks the final chunk. Keep each SCTP packet
          // below path MTU and avoid a backlog while the USB host is slow.
          for (let offset = 0; offset < bytes.length; offset += 1099) {
            while (channel.bufferedAmount > 128 * 1024) {
              if (!current()) return;
              if (performance.now() - start > 5000) return fail();
              await wait(8);
            }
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
          let msg: JetFormat & {streaming?: boolean};
          try { msg = JSON.parse(data); } catch (_) { return; }
          format = null;
          this.cameraStats = null;
          frames = last = 0;
          if (msg?.streaming) {
            const { width, height, fps, maxSize, budget } = msg;
            if (![width, height, maxSize].every(n => Number.isSafeInteger(n) && n > 0) ||
                width > 3840 || height > 2160 || maxSize > 8 * 1024 * 1024 || !Number.isFinite(fps))
              return fail();
            format = { width, height, fps: Math.round(Math.max(1, Math.min(fps, 30))), maxSize,
              budget: typeof budget === "number" && Number.isFinite(budget) && budget > 0 ? budget : undefined };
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

    private connect(): void {
      this.state = "connecting";
      const link: JetLink = { local: [], remote: [] };
      this.link = link;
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
            if (typeof data === "string") return this.signal(link, JSON.parse(data));
          }).catch(fail);
        };
        socket.onerror = socket.onclose = event => {
          if (link !== this.link) return;
          if (event?.code === 4001) return this.superseded();
          if (typeof event?.code === "number" && [4003, 401, 403].includes(event.code)) {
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

    private async signal(link: JetLink, message: JetSignal): Promise<void> {
      const socket = link.socket;
      if (!socket || link !== this.link) return;
      const {type} = message;
      if (type === "other-session-connected") return this.superseded();
      if (type === "device-metadata" && !link.pc) {
        const {data} = message;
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
        this.channels(link, pc);
        pc.ontrack = ({ track, receiver }) => {
          if (typeof CieloTuning !== "undefined") CieloTuning.buffer(receiver);
          if (link !== this.link) return;
          if (track.kind === "audio" && this.audio) {
            const stream = new MediaStream([track]);
            this.audio.muted = !this.media.speaker?.live;
            this.audio.srcObject = stream;
            track.onended = () => {
              if (this.link !== link || this.audio?.srcObject !== stream) return;
              this.audio.srcObject = null;
              this.media.speaker?.fail(tr("La sesión de JetKVM no tiene pista de audio."));
            };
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
            delete link.outage;
            if (link.rpc?.readyState === "open") {
              this.ready(link);
            }
          }
        };
        pc.onicecandidate = ({ candidate }) => {
          if (!candidate || link !== this.link || socket.readyState !== 1) return;
          const msg = JSON.stringify({ type: "new-ice-candidate", data: candidate });
          if (!link.offered) link.local.push(msg);
          else {
            try { socket.send(msg); } catch (_) { if (!link.answered) this.lost(link); }
          }
        };
        await pc.setLocalDescription(await pc.createOffer());
        if (link !== this.link) return;
        const sd = btoa(JSON.stringify(pc.localDescription));
        socket.send(JSON.stringify({ type: "offer", data: { sd } }));
        link.offered = true;
        for (const msg of link.local.splice(0)) socket.send(msg);
      } else if (type === "answer" && link.pc && link.offered && !link.answered) {
        await link.pc.setRemoteDescription(JSON.parse(atob(message.data)));
        if (link !== this.link) return;
        link.answered = true;
        for (const ice of link.remote.splice(0)) await this.addCandidate(link, ice);
      } else if (type === "new-ice-candidate" && message.data?.candidate) {
        const {data} = message;
        if (link.answered) await this.addCandidate(link, data);
        else if (link.remote.length < 128) link.remote.push(data);
      }
    }

    private async addCandidate(link: JetLink, ice: RTCIceCandidateInit) {
      // A device can advertise LAN, Tailscale and IPv6 at once. Failure of
      // one candidate must not interrupt an already working route.
      if (link !== this.link) return;
      try { await link.pc?.addIceCandidate(ice); } catch (_) { /* ICE still has a deadline. */ }
    }

    private superseded(): void {
      // Respect the new console. Reconnecting here would evict it.
      this.stop();
      this.onError?.(tr("Otra sesión ha tomado el control de JetKVM."));
      this.onEvent?.("otherSessionConnected");
    }

    private ready(link: JetLink): void {
      if (link !== this.link || link.outage) return;
      clearTimeout(link.deadline);
      this.failures = 0;
      this.state = "ready";
      this.notify();
      void this.updateMedia();
    }

    private channels(link: JetLink, pc: RTCPeerConnection): void {
      const rpc = link.rpc = pc.createDataChannel("rpc");
      const hid = link.hid = pc.createDataChannel("hidrpc");
      hid.binaryType = "arraybuffer";
      hid.onopen = () => {
        if (link === this.link) this.transmit(hid, new Uint8Array([1, 1]));
      };
      hid.onmessage = ({ data }) => {
        if (link !== this.link || !(data instanceof ArrayBuffer) || data.byteLength < 2 || data.byteLength > 258) return;
        const [type, value, ...keys] = new Uint8Array(data);
        if (type === 1 && value === 1) link.binary = true;
        if (type === 0x32) this.onEvent?.("keyboardLedState", {
          num_lock: !!(value & 1), caps_lock: !!(value & 2), scroll_lock: !!(value & 4),
          compose: !!(value & 8), kana: !!(value & 16), shift: !!(value & 64),
        });
        if (type === 0x33) this.onEvent?.("keysDownState", { modifier: value, keys });
      };
      hid.onclose = () => { if (link.binary) this.lost(link); };
      rpc.onopen = () => this.ready(link);
      rpc.onclose = rpc.onerror = () => this.lost(link);
      rpc.onmessage = ({ data }) => {
        if (link !== this.link) return;
        let msg: {
          jsonrpc: string; method?: string; params?: unknown; result?: unknown; id?: number;
          error?: { code?: number; data?: unknown; message?: string };
        };
        try { msg = JSON.parse(data); } catch (_) { return; }
        if (msg?.jsonrpc !== "2.0") return;
        if (typeof msg.method === "string" && msg.method) {
          if (msg.method === "otherSessionConnected") return this.superseded();
          if (msg.method === "usbState") link.usbState = msg.params;
          this.onEvent?.(msg.method, msg.params);
          return;
        }
        if (typeof msg.id !== "number") return;
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.error) {
          const error = Error(msg.error.code === -32601 ? tr("Esta versión de JetKVM no ofrece esa función.")
            : String(msg.error.data || msg.error.message || tr("JetKVM rechazó la solicitud.")));
          Object.assign(error, {code: msg.error.code});
          p.reject(error);
        } else p.resolve(msg.result);
      };
    }

    private transmit(channel: RTCDataChannel | undefined, data: string | InputFrame): boolean {
      try {
        if (channel?.readyState !== "open" || channel.bufferedAmount > 32768)
          throw Error(tr("El canal no está disponible."));
        // RTCDataChannel.send has separate string and ArrayBufferView overloads.
        if (typeof data === "string") channel.send(data);
        else channel.send(data);
        return true;
      } catch (_) {
        if (this.link) this.lost(this.link);
        return false;
      }
    }

    rpc<K extends keyof JetResponses>(method: K, params?: Record<string, unknown>): Promise<JetResponses[K]>;
    rpc(method: string, params?: Record<string, unknown>): Promise<unknown>;
    rpc(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
      return new Promise((resolve, reject) => {
        if (!methods.has(method)) throw Error(tr("Opción no disponible en Cielo."));
        if (this.state !== "ready" || !this.link?.rpc) throw Error(tr("JetKVM no está conectado."));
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
          if (params.mode !== "CDROM" && params.mode !== "Disk") throw Error(tr("Modo USB no disponible."));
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

    private report(method: "absMouseReport" | "relMouseReport" | "keyboardReport" | "wheelReport", params: object): boolean {
      return this.state === "ready" &&
        this.transmit(this.link?.rpc, JSON.stringify({ jsonrpc: "2.0", method, params }));
    }

    private lost(link: JetLink): void {
      if (link !== this.link) return;
      this.state = "offline";
      this.dispose();
      const ms = CieloInput.retry("jet", this.failures++);
      this.retry = setTimeout(() => this.connect(), ms);
      this.notify();
      if (this.failures === 1) this.onError?.(tr("Reconectando con JetKVM…"));
    }

    private dispose(): void {
      const link = this.link;
      for (const name of ["camera", "mic", "speaker"] as const) this.stopMedia(name);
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

    stop(): void {
      if (this.state === "closed") return;
      this.releaseAll();
      this.state = "closed";
      host.removeEventListener("blur", this.releaseAll);
      host.removeEventListener("pagehide", this.stop);
      document.removeEventListener("visibilitychange", this.visibility);
      this.dispose();
      this.notify();
    }

    // During a chord keep using the transport chosen by the first key.
    // JetKVM has separate queues for HID and JSON RPC.
    key(code: string, down: boolean): boolean {
      const usage = CieloInput.usage(code);
      this.onActivity?.();
      if (this.state !== "ready" || !usage || this.pasting || !this.link) return false;
      if (this.held.has(usage) === !!down) return true;
      const chord = CieloInput.jetChord(down
        ? [...this.held, usage]
        : [...this.held].filter(n => n !== usage));
      if (!chord) return false;
      if (!this.held.size) this.binaryKeys = !!this.link.binary;
      down ? this.held.add(usage) : this.held.delete(usage);
      if (!this.binaryKeys) return this.reportChord(chord);
      if (!this.held.size) {
        clearInterval(this.holdTimer);
        this.holdTimer = undefined;
      } else if (!this.holdTimer) {
        const link = this.link;
        this.holdTimer = setInterval(() => {
          if (link === this.link && this.held.size) this.transmit(link.hid, new Uint8Array([9]));
        }, 50);
      }
      return this.transmit(this.link.hid, CieloInput.jetKey(usage, !!down));
    }

    private reportChord(frame: InputFrame): boolean {
      const modifier = frame[1];
      const keys = Array.from(frame.subarray(2)).filter(n => n !== 0);
      return this.report("keyboardReport", { modifier, keys });
    }

    move(x: number, y: number): boolean {
      if (this.state !== "ready" || !Number.isFinite(x) || !Number.isFinite(y)) return false;
      this.onActivity?.("absolute", x, y);
      // Keep signed coordinates until the frame is actually transmitted.
      this.x = x;
      this.y = y;
      this.rel = false;
      if (this.frame == null) this.frame = requestAnimationFrame(() => this.flush());
      return true;
    }

    flush(): boolean {
      if (this.frame == null) return true;
      cancelAnimationFrame(this.frame);
      this.frame = undefined;
      return this.pointer();
    }

    relative(dx: number, dy: number): boolean {
      if (this.state !== "ready" || !Number.isFinite(dx) || !Number.isFinite(dy) || !this.flush())
        return false;
      this.onActivity?.("relative");
      this.rel = true;
      return this.pointer(dx, dy, false);
    }

    private pointer(dx = 0, dy = 0, buttonEdge = true): boolean {
      const link = this.link;
      if (this.state !== "ready" || !link) return false;
      const buttons = this.mask;
      if (this.rel) {
        return CieloInput.relative("jet", dx, dy, buttons, (frame, dx, dy) => {
          if (this.link !== link || this.state !== "ready") return false;
          return link.binary ? this.transmit(link.hid, frame)
            : this.report("relMouseReport", { dx, dy, buttons });
        }, buttonEdge);
      }
      const position = CieloInput.absolute("jet", this.x, this.y, buttons);
      if (!position) return false;
      const { frame, x, y } = position;
      return link.binary ? this.transmit(link.hid, frame)
        : this.report("absMouseReport", { x, y, buttons });
    }

    idle(): boolean {
      return !this.pasting && !this.mask && !this.held.size && this.frame == null;
    }

    button(name: string, down: boolean): boolean {
      this.onActivity?.();
      const bit = CieloInput.button(name);
      if (this.state !== "ready" || !bit || !this.flush()) return false;
      if (!!(this.mask & bit) === !!down) return true;
      this.mask = down ? this.mask | bit : this.mask & ~bit;
      return this.pointer();
    }

    wheel(x: number, y: number): boolean {
      this.onActivity?.();
      const delta = CieloInput.wheel(x, y);
      if (!delta || !this.flush()) return false;
      return this.report("wheelReport", { wheelY: delta.y, wheelX: delta.x });
    }

    private reset(): void {
      this.pasting = null;
      if (this.frame != null) cancelAnimationFrame(this.frame);
      clearInterval(this.holdTimer);
      this.frame = this.holdTimer = undefined;
      this.held.clear();
      this.mask = 0;
      this.rel = false;
      this.onReset?.();
    }

    releaseAll(): void {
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
              if (!this.transmit(this.link?.hid, CieloInput.jetKey(usage, false))) break;
            }
          } else this.report("keyboardReport", { modifier: 0, keys: [] });
        }
      }
      this.reset();
    }

    async paste(text: string, layout = "ES", target: string | boolean = "mac",
                delay = 24, progress?: (sent: number, total: number) => boolean): Promise<void> {
      if (this.state !== "ready" || this.pasting) throw Error(tr("El teclado no está disponible."));
      const os = typeof target === "boolean" ? (target ? "win" : "mac") : target;
      const plan: readonly (readonly string[])[] = host.Keys.textPlan(text, layout, os);
      // Reject a layout containing an unknown usage before typing any glyph.
      const frames = plan.map(chord => {
        const frame = CieloInput.jetChord(chord.map(CieloInput.usage));
        if (!frame) throw Error(tr("Comprueba el texto y la distribución de teclado."));
        return frame;
      });
      const release = CieloInput.jetChord([]);
      if (!release) throw Error(tr("El teclado no está disponible."));
      this.releaseAll();
      const task = this.pasting = {};
      try {
        for (const [sent,frame] of frames.entries()) {
          if (this.pasting !== task || this.state !== "ready" || !this.link ||
              (progress && !progress(sent, frames.length)))
            throw Error(tr("Pegado interrumpido."));
          // A single complete report and release per glyph, including dead
          // keys. No remote macro persists if the window loses focus.
          const link = this.link;
          const send = (packet: InputFrame) => link.binary
            ? this.transmit(link.hid, packet)
            : this.reportChord(packet);
          if (!send(frame) || !send(release)) throw Error(tr("Pegado interrumpido."));
          await wait(delay);
        }
      } finally {
        for (const frame of frames) frame.fill(0);
        if (this.pasting === task) this.pasting = null;
      }
    }

    cancelUpload(): void {
      if (!this.uploading) return;
      this.uploading.cancelled = true;
      this.uploading.abort?.(Error(tr("Subida cancelada.")));
    }

    async upload(file: File, onProgress?: (offset: number, total: number) => void): Promise<string> {
      if (this.uploading) throw Error(tr("Ya hay una subida en curso."));
      if (!file || !validName(file.name) || !Number.isSafeInteger(file.size) || file.size <= 0)
        throw Error(tr("Elige una imagen de disco válida con un nombre sencillo."));
      const task: JetUpload = {};
      this.uploading = task;
      const filename = file.name, size = file.size;
      const check = () => {
        if (task.cancelled) throw Error(tr("Subida cancelada."));
      };
      try {
        const result = await this.rpc("startStorageFileUpload", { filename, size });
        check();
        const { alreadyUploadedBytes: offset, dataChannel } = result ?? {};
        if (!this.link?.pc || !Number.isSafeInteger(offset) || offset < 0 || offset >= size ||
            typeof dataChannel !== "string" || !/^upload_[a-z0-9-]{1,80}$/i.test(dataChannel))
          throw Error(tr("No se puede reanudar la subida de esta imagen. Prueba con otro nombre."));
        const channel = this.link.pc.createDataChannel(dataChannel);
        await new Promise<void>((resolve, reject) => {
          let sent = offset, received = offset, busy = false, done = false, timer: number;
          const finish = (error?: Error) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            delete task.abort;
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
            } catch (err) { finish(err instanceof Error ? err : Error(tr("No se pudo leer la imagen."))); }
            finally { busy = false; }
          };
          channel.bufferedAmountLowThreshold = 128 * 1024;
          channel.onopen = channel.onbufferedamountlow = pump;
          channel.onmessage = ({ data }) => {
            if (done) return;
            let msg: { Size: number; AlreadyUploadedBytes: number };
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
          channel.onclose = () => finish(sent < size ? Error(tr("Subida interrumpida.")) : undefined);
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
        throw Error(tr("JetKVM no ha confirmado que haya recibido todo el archivo."));
      } finally {
        if (this.uploading === task) this.uploading = null;
      }
    }
  }

  return JetSession;
})(window);
window.JetSession = JetDriver;
