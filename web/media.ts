/*
 * Cielo • GL.iNet Comet Pro WebRTC (FEC) client.
 * Video and the USB camera share a peer; HDMI audio and USB microphone
 * use a second peer. Each peer offers separate receive and send sections.
 */
interface CieloExports {
  memory: WebAssembly.Memory;
  sdp_buffer(length: number): number;
  sdp_rewrite(length: number, offer: number): number;
}
interface MediaState { video: boolean; speaker: boolean; mic: boolean; camera: boolean }
interface PlaybackSettings extends CameraOptions {
  camera: boolean; mic: boolean; speaker: boolean; fec?: number; lensName?: string;
  micDevice?: string;
}
interface SessionAudioInfo {
  mic?: MediaStream;
  pc?: RTCPeerConnection;
}
interface MediaTargets {
  video: HTMLVideoElement; audio: HTMLAudioElement; preview?: HTMLVideoElement;
  beforeMicSend?(track: MediaStreamTrack): void;
  onState?(state: MediaState): void;
  onError?(reason: string): void;
}
type MediaKind = "video" | "audio";
interface ConferenceSession {
  settings: PlaybackSettings;
  configure(options: Partial<PlaybackSettings>): Promise<void>;
  audioInfo(): SessionAudioInfo;
  refreshMicrophone(): Promise<void>;
  repairAudio(): Promise<void>;
  stop(): void;
}
// An explicit choice must never silently fall back to another microphone.
// A Bluetooth headset can supply a different sample rate from the encoder.
function microphoneConstraints(device?: string): MediaTrackConstraints {
  return {
    ...(device ? { deviceId: { exact: device } } : {}),
    sampleRate: { ideal: 48000 },
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  };
}
declare var Conference: new (targets: MediaTargets) => ConferenceSession;
interface Window { Conference: typeof Conference }
(function (root: Window) {
  "use strict";
  const tr = globalThis.tr || (text => text);

  const encoder = new TextEncoder();
  const decoder = new TextDecoder("utf-8", {fatal:true});

  function encode(description: RTCSessionDescriptionInit): string {
    const bytes = encoder.encode(JSON.stringify({ type: description.type, sdp: description.sdp }));
    let binary = "";
    for (let i=0; i<bytes.length; i+=8192)
      binary += String.fromCharCode(...bytes.subarray(i, i+8192));
    return btoa(binary);
  }
  function decode(message: {sdp: string; type: RTCSdpType}): RTCSessionDescriptionInit {
    const bytes = Uint8Array.from(atob(message.sdp), c => c.charCodeAt(0));
    const desc: unknown = JSON.parse(decoder.decode(bytes));
    if (!desc || typeof desc !== "object" || !("type" in desc) || desc.type !== message.type ||
        !("sdp" in desc) || typeof desc.sdp !== "string") throw Error(tr("Descripción SDP no válida."));
    return {type: message.type, sdp: desc.sdp};
  }

  // SDP can exceed a page when the browser includes many ICE candidates.
  // Reserve before taking views because growing Wasm memory detaches them.
  function mediaSDP(sdp: string, offer: boolean): string {
    if (!sdp || /[\ud800-\udfff]/u.test(sdp)) return sdp;
    const input = encoder.encode(sdp);
    try {
      const offset = CieloCore.sdp_buffer(input.length) >>> 0;
      if (!offset) return sdp;
      new Uint8Array(CieloCore.memory.buffer, offset, input.length).set(input);
      const length = CieloCore.sdp_rewrite(input.length,Number(offer));
      if (length <= 0) return sdp;
      return decoder.decode(new Uint8Array(CieloCore.memory.buffer, offset, length));
    } finally {
      input.fill(0);
      CieloCore.sdp_buffer(0);
    }
  }

  function stopTracks(stream?: HTMLMediaElement["srcObject"]) {
    if (stream && "getTracks" in stream) for (const track of stream.getTracks()) track.stop();
  }

  // These are capture preferences. The negotiated encoder may send less.
  const profiles: Record<string, readonly [width: number, height: number, fps: number, bitrate: number]> = {
    eco: [640, 480, 24, 850000],
    auto: [960, 720, 30, 0],
    hd: [1920, 1080, 30, 0],
  };
  function cameraProfile(opts: CameraOptions) {
    return opts.quality && Object.hasOwn(profiles,opts.quality) ? profiles[opts.quality] : profiles.auto;
  }
  function cameraConstraints(opts: CameraOptions): MediaTrackConstraints {
    const [width, height, fps] = cameraProfile(opts);
    const source = opts.device ? { deviceId: { exact: opts.device } }
      : { facingMode: { ideal: opts.facing || "user" } };
    return { ...source, width: { ideal: width }, height: { ideal: height },
      frameRate: { ideal: fps, max: fps } };
  }
  root.cameraConstraints = cameraConstraints;

  // Android reports the device angle clockwise, but Display.getRotation()
  // measures the opposite direction. WebView already orients to its display.
  let physical = 0, display = 0, correction = 0;
  root.cameraAngle = (phone, screen) => { physical = phone; display = screen; };
  root.cameraTrim = n => { correction = n & 3; };
  function turns(front: boolean) {
    return (correction + (physical + display) * (front ? -1 : 1)) & 3;
  }

  // Burn the orientation into the actual sent pixels. A USB receiver may
  // ignore RTP orientation metadata. The local mirror stays exclusively in CSS.
  root.cameraFeed = function(stream, opts) {
    const video = document.createElement("video");
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", {alpha:false});
    if (!ctx || !canvas.captureStream) return { output:stream, close(){} };
    const info = stream.getVideoTracks()[0].getSettings();
    canvas.width = info.width || 640;
    canvas.height = info.height || 480;
    const output = canvas.captureStream((cameraProfile(opts))[2]);
    let stopped = false, cb: number, front: boolean;
    const frame = typeof video.requestVideoFrameCallback === "function";
    const tick = () => {
      if (stopped) return;
      const w = video.videoWidth, h = video.videoHeight;
      if (w && h && video.readyState >= 2) {
        const r = turns(front), width = r % 2 ? h : w, height = r % 2 ? w : h;
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        ctx.setTransform(1, 0, 0, 1, width/2, height/2);
        ctx.rotate(r * Math.PI/2);
        ctx.drawImage(video, -w/2, -h/2, w, h);
      }
      cb = frame ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
    };
    function source(next: MediaStream, settings: CameraOptions) {
      front = (next.getVideoTracks()[0].getSettings().facingMode || settings.facing) === "user";
      video.srcObject = next;
      video.play().catch(() => {});
    }
    video.muted = true;
    video.playsInline = true;
    source(stream, opts);
    tick();
    // JetKVM takes JPEG frames at the USB host's requested resolution.
    // Reuse these oriented pixels without decoding the preview a second time.
    return { output, source, canvas, close() {
      stopped = true;
      if (frame) video.cancelVideoFrameCallback(cb);
      else cancelAnimationFrame(cb);
      video.srcObject = null;
      stopTracks(output);
      canvas.width = canvas.height = 0;
    }};
  };

  class Peer {
    readonly screen: boolean;
    readonly element: HTMLMediaElement;
    readonly send: boolean;
    readonly receive: boolean;
    readonly capture: "camera" | "mic";
    closed = false;
    candidates: RTCIceCandidateInit[] = [];
    playing = false;
    connected = false;
    transmitting = false;
    queue = Promise.resolve();
    pc?: RTCPeerConnection;
    ws?: NativeSocket;
    channel?: RTCDataChannel;
    sender?: RTCRtpTransceiver;
    local?: MediaStream;
    outStream?: MediaStream;
    track?: MediaStreamTrack;
    outTrack?: MediaStreamTrack;
    feed?: CameraFeed;
    timeout?: number;
    offline?: number;
    constructor(readonly owner: Conference, readonly kind: MediaKind, public opts: PlaybackSettings) {
      this.screen = kind === "video";
      this.element = owner[kind];
      this.send = this.screen ? opts.camera : opts.mic;
      this.receive = this.screen || opts.speaker;
      this.capture = this.screen ? "camera" : "mic";
    }
    valid(pc: RTCPeerConnection) {
      return !this.closed && this.pc === pc;
    }
    error(reason: string) {
      if (!this.closed) this.owner.fault(this, reason);
    }
    async start() {
      if (this.send) {
        const constraints = this.screen
          ? { video: cameraConstraints(this.opts) }
          : { audio: microphoneConstraints(this.opts.micDevice) };
        try {
          // Android WebChromeClient can own only one runtime permission
          // request at a time. Serialize first-use camera and microphone.
          const request = this.owner.captureQueue.then(() =>
            this.closed ? null : navigator.mediaDevices.getUserMedia(constraints),
          );
          this.owner.captureQueue = request.then(
            () => {},
            () => {},
          );
          const stream = await request;
          if (!stream || this.closed) {
            stopTracks(stream);
            return;
          }
          this.local = stream;
          this.track = stream.getTracks().find((t) => t.kind === this.kind && t.readyState === "live");
          if (!this.track) throw Error(tr("Falta una pista multimedia."));
          if (!this.screen) this.owner.beforeMicSend?.(this.track);
          if (this.screen && !this.opts.device) {
            const facing = this.track.getSettings().facingMode;
            if (facing && facing !== this.opts.facing) {
              this.error(tr("No se encontró esa cámara. Selecciona un objetivo en Cámara y calidad."));
              return;
            }
          }
          this.track.onended = () =>
            this.error(this.screen ? tr("La cámara se ha detenido.") : tr("El micrófono se ha detenido."));
          if (this.screen) this.feed = root.cameraFeed(stream, this.opts);
          this.outStream = this.feed?.output || stream;
          this.outTrack = this.feed ? this.outStream.getTracks()[0] : this.track;
          if (this.screen && this.owner.preview) {
            const view = this.owner.preview;
            view.muted = true;
            view.srcObject = this.outStream;
            view.play().catch(() => {});
          }
        } catch (err) {
          this.error(
            this.screen
              ? (this.opts.device ? tr("Cámara no disponible. Elige otra en Ajustes → Cámara y calidad.")
                 : tr("No se pudo abrir la cámara. Comprueba si Cielo tiene permiso para usarla y si otra app la está usando."))
              : tr("No se pudo acceder al micrófono. Comprueba el permiso de Cielo y el dispositivo de audio."),
          );
          return;
        }
      }
      if (this.closed) return;
      try {
        this.timeout = setTimeout(
          () => this.error(tr("No llega el vídeo o el audio del Comet. Comprueba la conexión de red y el modo WebRTC (FEC).")),
          17500,
        );
        const ws = (this.ws = new root.CieloSocket("/pion/ws"));
        ws.onopen = () => {
          if (this.closed) return;
          try {
            const config = {
              type: "config",
              video: this.screen,
              speaker: !this.screen && this.receive,
              mic: !this.screen && this.send,
              hid: this.screen,
              offerer: true,
            };
            if (this.screen) Object.assign(config, {
              flexfecLevel: this.opts.fec && [5,10,15,20].includes(this.opts.fec) ? this.opts.fec : 20,
              orientation: 0, camera: this.send
            });
            this.write(config);
            this.offer().catch(() => this.error(tr("Cielo no pudo establecer una conexión WebRTC (FEC) con el Comet.")));
          } catch (e) {
            this.error(tr("No se pudo iniciar la sesión multimedia."));
          }
        };
        ws.onmessage = (event) => {
          this.queue = this.queue
            .then(() => this.handle(event.data))
            .catch(() =>
              this.error(
                tr("El Comet no aceptó la sesión multimedia. Revisa el firmware y los dispositivos USB."),
              ),
            );
        };
        ws.onerror = ws.onclose = () =>
          this.error(tr("Se ha interrumpido la conexión multimedia con el Comet."));
      } catch (err) {
        this.error(tr("No se pudo conectar al servicio WebRTC (FEC) del Comet."));
      }
    }
    write(object: object) {
      if (!this.closed && this.ws?.readyState === 1) this.ws.send(JSON.stringify(object));
    }
    newPC() {
      if (this.pc) {
        const previous = this.pc;
        this.pc = undefined;
        previous.close();
      }
      // LAN / Tailscale only. No public STUN or TURN servers.
      const pc = (this.pc = new RTCPeerConnection({ iceServers: [] }));
      if (this.screen)
        this.channel = pc.createDataChannel("hid", { negotiated: true, id: 1, ordered: true });
      pc.onicecandidate = (event) => {
        if (!this.valid(pc)) return;
        const c = event.candidate;
        if (c && c.candidate)
          this.write({
            type: "candidate",
            candidate: c.candidate,
            sdpMid: c.sdpMid,
            sdpMLineIndex: c.sdpMLineIndex,
          });
      };
      pc.onicegatheringstatechange = () => {
        if (this.valid(pc) && pc.iceGatheringState === "complete")
          this.write({ type: "client-ice-complete" });
      };
      pc.ontrack = (event) => {
        if (!this.valid(pc) || event.track.kind !== this.kind || !this.receive) return;
        if (this.screen && typeof CieloTuning !== "undefined") CieloTuning.buffer(event.receiver);
        const stream = new MediaStream([event.track]);
        this.element.muted = this.screen;
        this.element.srcObject = stream;
        event.track.onended = () => {
          if (this.valid(pc) && this.element.srcObject === stream)
            this.error(tr("El Comet ha finalizado la transmisión."));
        };
        this.element
          .play()
          .then(() => {
            if (!this.valid(pc) || this.element.srcObject !== stream) return;
            this.playing = true;
            this.report();
          })
          .catch(() => {
            if (this.valid(pc) && this.element.srcObject === stream)
              this.error(tr("Android no pudo reproducir la transmisión del Comet."));
          });
      };
      pc.onconnectionstatechange = () => {
        if (!this.valid(pc)) return;
        clearTimeout(this.offline);
        this.connected = pc.connectionState === "connected";
        if (pc.connectionState === "failed" || pc.connectionState === "closed") {
          this.error(tr("Se ha perdido el enlace WebRTC con el Comet."));
          return;
        }
        if (pc.connectionState === "disconnected") {
          this.offline = setTimeout(() => this.error(tr("La sesión multimedia ha perdido la conexión.")), 4500);
        }
        this.report();
      };
      return pc;
    }
    report() {
      if (this.closed) return;
      const dir = this.sender && this.sender.currentDirection;
      this.transmitting = !!(
        this.connected &&
        this.track &&
        this.track.readyState === "live" &&
        (dir === "sendonly" || dir === "sendrecv")
      );
      if (this.connected && (!this.send || this.transmitting) && (!this.receive || this.playing)) {
        clearTimeout(this.timeout);
        this.owner.attempts[this.kind] = 0;
      }
      this.owner.notify();
    }
    async describe(pc: RTCPeerConnection, desc: RTCSessionDescriptionInit) {
      try {
        await pc.setLocalDescription(desc.sdp ? { type: desc.type, sdp: mediaSDP(desc.sdp, desc.type === "offer") } : desc);
      } catch (e) {
        // Some WebView builds only accept their unmodified SDP.
        if (this.valid(pc)) await pc.setLocalDescription(desc);
      }
      if (this.valid(pc)) {
        if (!pc.localDescription) throw Error(tr("Descripción SDP no válida."));
        this.write({ type: desc.type, sdp: encode(pc.localDescription) });
      }
    }
    async offer() {
      const pc = this.newPC();
      if (this.receive) pc.addTransceiver(this.kind, { direction: "recvonly" });
      if (this.send) {
        if (!this.outTrack || !this.outStream) throw Error(tr("Falta una pista multimedia."));
        this.sender = pc.addTransceiver(this.outTrack, { direction: "sendonly", streams: [this.outStream] });
      }
      try {
        const desc = await pc.createOffer();
        if (this.valid(pc)) await this.describe(pc, desc);
      } catch (e) {
        if (this.valid(pc)) throw e;
      }
    }
    async handle(raw: string | ArrayBuffer) {
      if (this.closed) return;
      if (typeof raw !== "string") return;
      const msg = JSON.parse(raw);
      let pc = this.pc;
      if (msg.type === "candidate" && msg.candidate) {
        const c = { candidate: msg.candidate, sdpMid: msg.sdpMid, sdpMLineIndex: msg.sdpMLineIndex };
        if (!pc || !pc.remoteDescription) {
          if (this.candidates.length < 128) this.candidates.push(c);
        } else await pc.addIceCandidate(c).catch(() => {});
        return;
      }
      if (msg.type === "error") throw Error(tr("Cielo y el equipo remoto no pudieron acordar los parámetros de conexión."));
      if (msg.type !== "offer" && msg.type !== "answer") return;
      const offer = msg.type === "offer";
      if (offer) pc = this.newPC(); // Compatibility with server-initiated negotiation.
      if (!pc) return;
      await pc.setRemoteDescription(decode(msg));
      if (!this.valid(pc)) return;
      for (const c of this.candidates.splice(0)) await pc.addIceCandidate(c).catch(() => {});
      if (!this.valid(pc)) return;
      if (offer) {
        if (this.send) {
          if (!this.outTrack || !this.outStream) throw Error(tr("Falta una pista multimedia."));
          const sender = pc.addTrack(this.outTrack, this.outStream);
          this.sender = pc.getTransceivers().find((t) => t.sender === sender);
        }
        await this.describe(pc, await pc.createAnswer());
      }
      if (!this.valid(pc)) return;
      if (this.send && !["sendonly", "sendrecv"].includes(this.sender?.currentDirection ?? "")) {
        this.error(
          this.screen
            ? tr("El Comet no aceptó la cámara. Activa Camera en USB Devices.")
            : tr("El Comet no aceptó el micrófono. Activa Microphone en USB Devices."),
        );
        return;
      }
      if (this.screen && this.send && this.sender && this.valid(pc)) {
        const [,,fps,limit] = cameraProfile(this.opts);
        // Restrict only our camera, leaving incoming desktop video untouched.
        if (limit) {
          try {
            const tx = this.sender.sender;
            const params = tx.getParameters();
            if (params.encodings?.length) {
              params.encodings[0].maxBitrate = limit;
              params.encodings[0].maxFramerate = fps;
              await tx.setParameters(params);
            }
          } catch (_) {
            // A WebView without sender controls still uses the lower capture target.
          }
        }
      }
      if (this.valid(pc)) this.report();
    }
    async changeMicrophone(next: PlaybackSettings, sender: RTCRtpSender) {
      // Keep the receive section and HDMI playback alive. Release the old
      // capture before opening another device, including on single-input phones.
      const selection = this.opts = { ...next };
      const current = () => !this.closed && this.opts === selection;
      if (this.track) this.track.onended = null;
      stopTracks(this.local);
      this.local = this.outStream = this.track = this.outTrack = undefined;
      this.report();
      const change = async () => {
        if (!current()) return;
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: microphoneConstraints(selection.micDevice) });
          if (!current()) { stopTracks(stream); return; }
          this.local = stream;
          const track = stream.getAudioTracks().find(t => t.readyState === "live");
          if (!track) throw Error(tr("Falta una pista multimedia."));
          this.owner.beforeMicSend?.(track);
          track.onended = () => { if (current()) this.error(tr("El micrófono se ha detenido.")); };
          await sender.replaceTrack(track);
          if (!current()) return;
          this.outStream = stream;
          this.track = this.outTrack = track;
          this.report();
        } catch (_) {
          if (current()) this.error(tr("No se pudo acceder al micrófono. Comprueba el permiso de Cielo y el dispositivo de audio."));
        }
      };
      this.owner.captureQueue = this.owner.captureQueue.then(change, change);
      await this.owner.captureQueue;
    }
    async changeLens(next: PlaybackSettings) {
      // Only the camera changes. Keep the canvas track, desktop and microphone alive.
      this.opts = next;
      stopTracks(this.local);
      const request = this.owner.captureQueue.then(() => this.closed || this.opts !== next
        ? null : navigator.mediaDevices.getUserMedia({video:cameraConstraints(next)}));
      this.owner.captureQueue = request.then(() => {}, () => {});
      try {
        const stream = await request;
        if (!stream || this.closed || this.opts !== next) { stopTracks(stream); return; }
        this.local = stream;
        this.track = stream.getVideoTracks()[0];
        const side = this.track.getSettings().facingMode;
        if (!next.device && side && side !== next.facing) throw Error(tr("Objetivo no disponible."));
        this.track.onended = () => this.error(tr("La cámara se ha detenido."));
        if (!this.feed?.source) throw Error(tr("Objetivo no disponible."));
        this.feed.source(stream, next);
        this.report();
      } catch (_) {
        if (!this.closed && this.opts === next)
          this.error(tr("No se pudo cambiar de cámara. Selecciona otra en Ajustes."));
      }
    }
    stop() {
      if (this.closed) return;
      this.closed = true;
      clearTimeout(this.timeout);
      clearTimeout(this.offline);
      this.feed?.close();
      stopTracks(this.local);
      if (this.pc) this.pc.close();
      if (this.ws) {
        this.ws.onmessage = this.ws.onopen = this.ws.onerror = this.ws.onclose = undefined;
        this.ws.close();
      }
      stopTracks(this.element.srcObject);
      this.element.srcObject = null;
      if (this.screen && this.owner.preview) this.owner.preview.srcObject = null;
      this.candidates.length = 0;
    }
  }

  class Conference implements ConferenceSession {
    readonly video: HTMLVideoElement;
    readonly audio: HTMLAudioElement;
    readonly preview?: HTMLVideoElement;
    readonly beforeMicSend?: MediaTargets["beforeMicSend"];
    readonly onState: (state: MediaState) => void;
    readonly onError: (reason: string) => void;
    readonly peers: Partial<Record<MediaKind, Peer>> = {};
    captureQueue = Promise.resolve();
    readonly retry: Partial<Record<MediaKind, number>> = {};
    readonly attempts = { video: 0, audio: 0 };
    settings: PlaybackSettings = { camera: false, mic: false, speaker: false, facing: "user" };
    lastState?: string;
    constructor({ video, audio, preview, beforeMicSend, onState, onError }: MediaTargets) {
      this.video = video;
      this.audio = audio;
      this.preview = preview;
      this.beforeMicSend = beforeMicSend;
      this.onState = onState || (() => {});
      this.onError = onError || (() => {});
    }
    notify() {
      const { video: v, audio: a } = this.peers;
      const state = {
        video: !!(v?.connected && v.playing),
        camera: !!v?.transmitting,
        mic: !!a?.transmitting,
        speaker: !!(a?.connected && a.playing),
      };
      const signature = JSON.stringify(state);
      if (signature !== this.lastState) {
        this.lastState = signature;
        this.onState(state);
      }
    }
    async configure(options: Partial<PlaybackSettings> = {}) {
      const last = this.settings;
      const opts = (this.settings = { ...last, ...options });
      const tasks: Promise<void>[] = [];
      if (
        !this.peers.video ||
        opts.camera !== last.camera || opts.fec !== last.fec ||
        (opts.camera && (opts.facing !== last.facing || opts.device !== last.device || opts.quality !== last.quality))
      ) {
        const peer = this.peers.video;
        if (opts.camera && last.camera && opts.fec === last.fec && opts.quality === last.quality && peer?.feed?.source)
          tasks.push(peer.changeLens(opts));
        else tasks.push(this.replace("video"));
      }
      if (
        ((opts.speaker || opts.mic) && !this.peers.audio) ||
        opts.speaker !== last.speaker ||
        opts.mic !== last.mic
      ) {
        tasks.push(this.replace("audio"));
      } else if (opts.mic && opts.micDevice !== last.micDevice) tasks.push(this.refreshMicrophone());
      this.notify();
      await Promise.all(tasks);
    }
    audioInfo(): SessionAudioInfo {
      const peer = this.peers.audio;
      return { mic: peer?.local, pc: peer?.pc };
    }
    async refreshMicrophone() {
      if (!this.settings.mic) return;
      const peer = this.peers.audio;
      if (peer?.pc?.signalingState === "stable" && peer.sender?.sender && peer.pc.remoteDescription)
        return peer.changeMicrophone(this.settings, peer.sender.sender);
      await this.repairAudio();
    }
    async repairAudio() {
      if (!this.settings.mic && !this.settings.speaker) return;
      this.attempts.audio = 0;
      const restart = this.replace("audio");
      this.notify();
      await restart;
    }
    async replace(kind: MediaKind) {
      clearTimeout(this.retry[kind]);
      this.peers[kind]?.stop();
      delete this.peers[kind];
      if (kind === "audio" && !this.settings.speaker && !this.settings.mic) return;
      const peer = (this.peers[kind] = new Peer(this, kind, this.settings));
      await peer.start();
    }
    fault(peer: Peer, reason: string) {
      const kind = peer.kind;
      if (this.peers[kind] !== peer) return;
      peer.stop();
      delete this.peers[kind];
      // Recover playback only. Never reopen a camera or microphone after a
      // connection error until the user explicitly requests it.
      if (peer.send) this.settings = { ...this.settings, [peer.capture]: false };
      const attempt = this.attempts[kind]++;
      const shouldRetry = kind === "video" || this.settings.speaker;
      if (shouldRetry) {
        this.retry[kind] = setTimeout(
          () => this.replace(kind),
          peer.send ? 120 : Math.min(15000, 900 * 2 ** Math.min(5, attempt)),
        );
      }
      this.notify();
      if (attempt === 0 || peer.send) this.onError(reason);
    }
    stop() {
      for (const kind of ["video", "audio"] as const) {
        clearTimeout(this.retry[kind]);
        this.peers[kind]?.stop();
        delete this.peers[kind];
        this.attempts[kind] = 0;
      }
      this.settings = { camera: false, mic: false, speaker: false, facing: "user" };
      this.notify();
    }
  }
  root.Conference = Conference;
})(window);
