// The host owns cookies, TLS decisions and optional biometric storage. Renderer
// code should only see the result of a request in the window that initiated it.
type Provider = "gl" | "jet";
type ProviderChoice = Provider | "auto";
type NetworkName = "lan" | "tail";
interface ProbeResult {host?: string; provider?: Provider; ok?: boolean; verify?: string}
interface AuthResult {pending?: boolean; ok?: boolean; saved?: boolean}
type SignIn = {user: string} & ({usePassword: true; pass?: never; savePassword?: never} |
                               {pass: string; savePassword?: true; usePassword?: never});
interface Replies {
  audioRoutes: AudioRouteState;
  selectAudioRoute: AudioRouteState;
  clipboardText: {text?: string; tooLong?: boolean};
  updateInfo: {channel: "desktop" | "apk" | "play" | "managed"; target: string; installed: string};
  checkUpdate: {version: string; available: boolean; size?: number; storeOnly?: boolean};
  downloadUpdate: {cancelled?: boolean; verificationFailed?: boolean};
  state: {
    drive_partition?: {connected: boolean}; drive?: {connected: boolean};
    busy: boolean; online: boolean;
    storage?: {images?: Record<string,{size: number; complete?: boolean}>;
      parts?: Record<string,{free?: number}>; free?: number};
  };
  route: boolean;
  probe: ProbeResult; login: AuthResult; complete: AuthResult;
  credential: {saved: boolean}; otg: Record<string, boolean>;
  loadJSON: {text: string; cancelled?: boolean}; saveJSON: {ok: boolean}; export: {ok: boolean};
}
interface Commands {
  selectAudioRoute: {device:string};
  route: {host:string; provider:Provider};
  probe: {host: string; provider: ProviderChoice; allowHttp: boolean; pin?: string};
  login: SignIn;
  enable: {key: string; value?: boolean};
  remove: {name: string};
  shareTest: {text: string};
  saveJSON: {text: string; report: boolean};
  export: {type: "png" | "webm" | "bin"; data: string};
  credential: {action:"status"|"clear"; user:string};
  forget: {host:string; provider:ProviderChoice};
  pinShortcut: {host:string; network:NetworkName; label:string};
  remote: {url:string; name:string};
}
type BridgeReply = {resolve(value: unknown): void; reject(reason: Error): void};
const native = window.CieloNative;
const pending = new Map<number, BridgeReply>();
const sockets = new Map<number, NativeSocket>();
let serial = native?.firstId?.() || 0;

function syncNativeLanguage() {
  if (typeof CieloI18n !== "undefined") native?.setLanguage?.(CieloI18n.language);
}
syncNativeLanguage();

// Only translate error text. Successful replies, filenames, URLs, HID data
// and numeric WebSocket close codes must survive the bridge unchanged.
function nativeError(message: string) {
  if (typeof message !== "string" || typeof tr !== "function") return message;
  let match = /^El KVM ha rechazado la operación \(HTTP (\d{3})\)\.$/.exec(message);
  if (match) return tr("El KVM ha rechazado la operación (HTTP {0}).", match[1]);
  match = /^Suma de comprobación EDID incorrecta en el bloque ([12])\.$/.exec(message);
  if (match) return tr("Suma de comprobación EDID incorrecta en el bloque {0}.", match[1]);
  match = /^La suma de comprobación del bloque ([12]) no es válida\.$/.exec(message);
  if (match) return tr("La suma de comprobación del bloque {0} no es válida.", match[1]);
  match = /^Elige un archivo con extensión \.(png|webm|bin)\.$/.exec(message);
  if (match) return tr("Elige un archivo con extensión .{0}.", match[1]);
  return tr(message);
}

function post(op: string, params: object = {}) {
  native?.post(JSON.stringify({ ...params, op }));
}

type NoArgs = "audioRoutes" | "clipboardText" | "otg" | "complete" | "state" | "newSession" | "loadJSON" | "fec" | "console"
  | "updateInfo" | "checkUpdate" | "downloadUpdate" | "openStore";
function request<K extends keyof CometResponses>(op: "gl", params: {action: K} & Record<string,unknown>): Promise<CometResponses[K]>;
function request(op: DriveCommand, params: {name?: string; disk?: boolean}): Promise<void>;
function request<Op extends keyof Commands | NoArgs>(op: Op,
    ...args: Op extends keyof Commands ? [params: Commands[Op]] : []
): Promise<Op extends keyof Replies ? Replies[Op] : void>;
function request(op: string, params?: object): Promise<unknown> {
  return new Promise((resolve, reject) => {
    if (!native) return reject(Error(nativeError("Abre Cielo KVM para conectar.")));
    const id = ++serial;
    pending.set(id, {resolve, reject});
    try {
      // Both native hosts read the id prefix before parsing oversized requests.
      post(op, Object.assign({id}, params, {id}));
    } catch (err) {
      pending.delete(id);
      reject(err);
    }
  });
}

class NativeSocket {
  readonly id = ++serial;
  readyState = 0;
  bufferedAmount = 0;
  binaryType: BinaryType = "arraybuffer";
  onopen?: (event: object) => void;
  onmessage?: (event: {data: string | ArrayBuffer}) => void;
  onerror?: (event: {code: string | number}) => void;
  onclose?: (event: {code: string | number}) => void;

  private readonly host: NativeHost;
  constructor(path: string) {
    if (!native) throw Error(nativeError("Abre Cielo KVM para conectar."));
    this.host = native;
    sockets.set(this.id, this);
    try {
      this.host.socket(this.id, path);
    } catch (err) {
      sockets.delete(this.id);
      throw err;
    }
  }
  send(data: string | ArrayBuffer | ArrayBufferView) {
    if (this.readyState !== 1) throw Error(nativeError("Canal cerrado"));
    if (typeof data === "string") return this.host.send(this.id, data, false);
    const bytes = ArrayBuffer.isView(data)
      ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
      : new Uint8Array(data);
    // Avoid exceeding the engine's argument limit on large frames.
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192)
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    this.host.send(this.id, btoa(binary), true);
  }
  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    sockets.delete(this.id);
    this.host.drop(this.id);
  }
  deliver(kind: string, value: string | number) {
    if (kind === "open") {
      if (this.readyState !== 0) return;
      this.readyState = 1;
      this.onopen?.({});
    } else if (kind === "text" || kind === "bin") {
      if (this.readyState !== 1 || typeof value !== "string") return;
      const data = kind === "text" ? value : Uint8Array.from(atob(value), c => c.charCodeAt(0)).buffer;
      this.onmessage?.({data});
    } else {
      this.readyState = 3;
      sockets.delete(this.id);
      const code = kind === "error" && typeof value === "string" ? nativeError(value) : value;
      if (kind === "error") this.onerror?.({code});
      this.onclose?.({code});
    }
  }
}
window.CieloSocket = NativeSocket;
window.receive = (type, ...args) => {
  const [id, detail, value] = args;
  if (type === "reply") {
    if (typeof id !== "number") return;
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    if (value) p.reject(Error(nativeError(String(value))));
    else p.resolve(detail);
  } else if (type === "socket") {
    if (typeof id === "number" && typeof detail === "string")
      sockets.get(id)?.deliver(detail, typeof value === "number" ? value : String(value ?? ""));
  } else appEvent(type, ...args);
};

function errorText(error: unknown): string {
  return error instanceof Error && error.message ? error.message :
    tr("No se pudo completar la operación. Comprueba si puedes acceder al KVM por la red local o por Tailscale.");
}
