/*
 * Cielo • GLKVM control channel. Protocol references:
 * https://github.com/gl-inet/glkvm/tree/main/kvmd/apps/kvmd (server.py,
 * api/hid.py). Neither credentials nor typed text are persisted here.
 */
declare var startHID: (stream?: boolean) => CieloHidSession;
interface Window {
  startHID: typeof startHID;
  CieloHID?: CieloHidSession;
}

(function (host: Window) {
  "use strict";
  type ControlSocket = NativeSocket | WebSocket;
  type LegacyEvent = "mouse_move" | "mouse_wheel" | "mouse_relative" | "key" | "mouse_button";
  type WireMode = "binary" | "json";

  const tr = globalThis.tr || ((text: string) => text);
  const ping = new Uint8Array([0]);
  const legacyPing = JSON.stringify({ event_type: "ping", event: {} });
  const now = () => performance.now();

  function createSocket(path: string): ControlSocket {
    if (host.CieloSocket) return new host.CieloSocket(path);
    // Only allow browser fallback alongside a trusted HTTPS console.
    if (location.protocol !== "https:" || location.hostname === "cielo.invalid")
      throw new Error(tr("El canal de control del KVM no está disponible."));
    return new WebSocket("wss://" + location.host + path);
  }

  class GlChannel implements CieloHidSession {
    onEvent?: (name: string, value?: unknown) => void;
    onActivity?: InputActivity;
    onReset?: () => void;

    private readonly heldKeys = new Set<string>();
    private readonly heldButtons = new Set<string>();
    private channel: ControlSocket | null = null;
    private state: InputState = "connecting";
    private mode: WireMode = "binary";
    private heartbeat?: number;
    private deadline?: number;
    private reconnect?: number;
    private failures = 0;
    private lastPong = 0;
    private waitingMove: InputPosition | null = null;
    private frame: number | null = null;

    constructor(private readonly path: string) {
      host.addEventListener("blur", this.releaseAll);
      host.addEventListener("pagehide", this.stop);
      document.addEventListener("visibilitychange", this.visibility);
      this.connect();
    }

    status(): InputState { return this.state; }
    idle(): boolean { return !this.heldKeys.size && !this.heldButtons.size && !this.waitingMove; }

    private cancelMove(): void {
      if (this.frame !== null) cancelAnimationFrame(this.frame);
      this.frame = null;
      this.waitingMove = null;
    }

    private teardown(): void {
      clearInterval(this.heartbeat);
      clearTimeout(this.deadline);
      clearTimeout(this.reconnect);
      this.cancelMove();
      this.heldKeys.clear();
      this.heldButtons.clear();
      const retiring = this.channel;
      this.channel = null;
      if (retiring) {
        retiring.onopen = retiring.onmessage = retiring.onerror = retiring.onclose = null;
        try { retiring.close(); } catch { /* Already disconnected. */ }
      }
    }

    // Never replay input on a replacement socket. KVMD clears held keys
    // when the socket closes, including after a network outage.
    private lost(): void {
      if (this.state === "closed" || this.state === "offline") return;
      this.state = "offline";
      this.teardown();
      const delay = CieloInput.retry("gl", this.failures++);
      this.reconnect = setTimeout(() => this.connect(), delay);
      this.onReset?.();
    }

    private transmit(data: string | InputFrame): boolean {
      if (this.state !== "ready" || !this.channel || this.channel.readyState !== 1) return false;
      try {
        // A queued click against a stale desktop is worse than disconnecting.
        if (this.channel.bufferedAmount > 32768) {
          this.lost();
          return false;
        }
        this.channel.send(data);
        return true;
      } catch {
        this.lost();
        return false;
      }
    }

    private pong(mode: WireMode): void {
      this.mode = mode;
      this.lastPong = now();
      this.failures = 0;
    }

    private receive(data: unknown): void {
      if (typeof data === "string") {
        let msg: { event_type?: string; event?: unknown };
        try { msg = JSON.parse(data); } catch { return; }
        if (typeof msg?.event_type !== "string") return;
        if (msg.event_type === "pong") this.pong("json");
        else this.onEvent?.(msg.event_type, msg.event);
      } else if (ArrayBuffer.isView(data) || data instanceof ArrayBuffer) {
        const bytes = ArrayBuffer.isView(data)
          ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
          : new Uint8Array(data);
        if (bytes[0] === 255) this.pong("binary");
      }
    }

    private tick(): void {
      const action = CieloInput.heartbeat(now() - this.lastPong, this.mode === "json");
      if (!action) return this.lost();
      this.transmit(action === 2 ? legacyPing : ping);
    }

    private connect(): void {
      if (this.state === "closed") return;
      this.state = "connecting";
      try {
        const socket = this.channel = createSocket(this.path);
        socket.binaryType = "arraybuffer";
        const fail = () => { if (socket === this.channel) this.lost(); };
        this.deadline = setTimeout(fail, 10000);
        socket.onopen = () => {
          if (socket !== this.channel || this.state !== "connecting") return;
          clearTimeout(this.deadline);
          this.state = "ready";
          this.lastPong = now();
          this.heartbeat = setInterval(() => {
            if (socket === this.channel) this.tick();
          }, 1000);
          this.tick();
        };
        socket.onmessage = ({ data }: { data: unknown }) => {
          if (socket === this.channel) this.receive(data);
        };
        socket.onerror = socket.onclose = fail;
      } catch {
        this.lost();
      }
    }

    private legacy(event_type: LegacyEvent, event: object): boolean {
      return this.transmit(JSON.stringify({ event_type, event }));
    }

    flush = (): boolean => {
      if (!this.waitingMove) return true;
      const { x, y, frame } = this.waitingMove;
      this.cancelMove();
      return this.mode === "json"
        ? this.legacy("mouse_move", { to: { x, y } })
        : this.transmit(frame);
    };

    move(x: number, y: number): boolean {
      if (this.state !== "ready") return false;
      const position = CieloInput.absolute("gl", x, y);
      if (!position) return false;
      this.waitingMove = position;
      this.onActivity?.("absolute", position.x, position.y);
      if (this.frame === null) this.frame = requestAnimationFrame(this.flush);
      return true;
    }

    key(code: string, down: boolean): boolean { return this.change(true, code, !!down); }
    button(code: string, down: boolean): boolean { return this.change(false, code, !!down); }

    private change(isKey: boolean, name: string, pressed: boolean): boolean {
      if (this.state !== "ready") return false;
      const frame = CieloInput.glSwitch(isKey, name, pressed);
      if (!frame) return false;
      const held = isKey ? this.heldKeys : this.heldButtons;
      this.onActivity?.();
      if (held.has(name) === pressed) return true;
      // Move before click. Send the final drag position before release.
      if (!this.flush()) return false;
      const ok = this.mode === "binary" ? this.transmit(frame)
        : this.legacy(isKey ? "key" : "mouse_button", { [isKey ? "key" : "button"]: name, state: pressed });
      if (ok) {
        if (pressed) held.add(name);
        else held.delete(name);
      }
      return ok;
    }

    relative(dx: number, dy: number): boolean {
      if (this.state !== "ready" || !Number.isFinite(dx) || !Number.isFinite(dy)) return false;
      this.onActivity?.("relative");
      if (!this.flush()) return false;
      return CieloInput.relative("gl", dx, dy, 0, (frame, x, y) => this.mode === "json"
        ? this.legacy("mouse_relative", { delta: { x, y } }) : this.transmit(frame));
    }

    wheel(x: number, y: number): boolean {
      if (this.state !== "ready") return false;
      const delta = CieloInput.wheel(x, y);
      if (!delta) return false;
      this.onActivity?.();
      if (!this.flush()) return false;
      return this.mode === "json"
        ? this.legacy("mouse_wheel", { delta: { x: delta.x, y: delta.y } })
        : this.transmit(delta.frame);
    }

    releaseAll = (): void => {
      this.flush();
      for (const name of Array.from(this.heldButtons).reverse()) this.button(name, false);
      for (const name of Array.from(this.heldKeys).reverse()) this.key(name, false);
      this.heldButtons.clear();
      this.heldKeys.clear();
      this.onReset?.();
    };

    private visibility = (): void => {
      if (document.hidden) this.releaseAll();
    };

    stop = (): void => {
      if (this.state === "closed") return;
      this.releaseAll();
      this.state = "closed";
      this.teardown();
      host.removeEventListener("blur", this.releaseAll);
      host.removeEventListener("pagehide", this.stop);
      document.removeEventListener("visibilitychange", this.visibility);
    };
  }

  host.startHID = (stream = false) => {
    host.CieloHID?.stop();
    return host.CieloHID = new GlChannel("/api/ws?stream=" + (stream ? "1" : "0"));
  };
})(window);
