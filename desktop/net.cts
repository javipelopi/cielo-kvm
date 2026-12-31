import net = require("node:net");
import tls = require("node:tls");
import {promises as dns} from "node:dns";
import http = require("node:http");
import https = require("node:https");
import fs = require("node:fs");
import path = require("node:path");
import {pipeline} from "node:stream/promises";
import {randomUUID} from "node:crypto";

interface SocketChannel {
  readonly readyState: number;
  readonly bufferedAmount: number;
  on(event: "open" | "error", callback: () => void): void;
  on(event: "close", callback: (code: number) => void): void;
  on(event: "message", callback: (buffer: Buffer, binary: boolean) => void): void;
  on(event: "unexpected-response", callback: (req: http.ClientRequest, res: http.IncomingMessage) => void): void;
  send(data: string | Buffer): void;
  close(code: number): void;
  terminate(): void;
}
const WebSocket: {
  readonly OPEN: number;
  new(url: string, options: {
    agent: http.Agent;
    headers: http.OutgoingHttpHeaders;
    origin: string;
    maxPayload: number;
    handshakeTimeout: number;
    perMessageDeflate: false;
    followRedirects: false;
  }): SocketChannel;
} = require("ws");
const {version}: {version: string} = require("./package.json");
type WireObject = Record<string, unknown>;
function record(value: unknown): value is WireObject {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function errorCode(error: unknown): string {
  return record(error) && typeof error.code === "string" ? error.code : "";
}
type TransferReceipt = {name: string; size: number};
type HttpRequest = {auth?: boolean; probing?: boolean; type?: string; download?: boolean} & (
  | {body?: string; stream?: never; size?: never}
  | {stream: fs.ReadStream; size: number; body?: never}
);
interface MediaState {
  online?: boolean;
  busy?: boolean;
  drive?: {connected?: boolean};
  drive_partition?: {connected?: boolean};
  storage?: {
    images?: Record<string, {complete?: boolean; size?: number}>;
    uploading?: unknown;
    downloading?: unknown;
    parts?: Record<string, {free?: number}>;
  };
}

const SESSION = "Vuelve a conectar el KVM.";
const PIN = "La huella del KVM ha cambiado. Comprueba el certificado antes de vincularlo de nuevo.";
const ADDRESS = "Escribe la dirección del KVM en tu red privada o en Tailscale, sin añadir una ruta.";
const RESPONSE = "Respuesta inesperada del KVM. Comprueba el firmware.";
const TIMEOUT = "El KVM tarda demasiado en responder.";
const SETUP = "Completa la configuración inicial de JetKVM en su interfaz web.";
const UNRECOGNIZED = "No se pudo identificar el KVM. Revisa la dirección o elige el modelo manualmente.";
class Failure extends Error {
  constructor(text: string, readonly status?: number) { super(text); }
}
function ensure(valid: unknown, message = RESPONSE): asserts valid {
  if (!valid) throw new Failure(message);
}
function reason(err: unknown) {
  if (err instanceof Failure) return err.message;
  if (errorCode(err) === "EEXIST") return "El archivo ya existe. Elige otro nombre.";
  if (["ENOENT", "EACCES", "ENOSPC", "EROFS"].includes(errorCode(err)))
    return "Revisa los permisos y el espacio disponible para ese archivo.";
  if (errorCode(err) === "ENOTFOUND") return ADDRESS;
  return "No se pudo completar la operación. Comprueba si puedes acceder al KVM por la red local o por Tailscale.";
}

function isPrivate(ip: string) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127);
  }
  return net.isIPv6(ip) && !ip.includes("%") && /^f[cd][a-f0-9]{2}:/i.test(ip);
}

function address(raw: unknown) {
  ensure(typeof raw === "string", ADDRESS);
  const name = raw.trim();
  let host = name.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  ensure(host.length <= 300 && /^[a-zA-Z0-9.\-_:\[\]]+$/.test(host), ADDRESS);
  if (net.isIPv6(host)) host = "[" + host + "]";
  try {
    const url = new URL((/^http:\/\//i.test(name) ? "http://" : "https://") + host);
    ensure(url.hostname && url.port !== "0" && !url.hostname.endsWith("."), ADDRESS);
    return url;
  } catch { throw new Failure(ADDRESS); }
}

class Pins {
  private values = new Map<string, string>();
  constructor(private readonly file?: string) {
    if (!file || !fs.existsSync(file)) return;
    const saved: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    ensure(Array.isArray(saved), PIN);
    for (const entry of saved) {
      ensure(Array.isArray(entry) && entry.length === 2, PIN);
      const [origin, pin]: unknown[] = entry;
      ensure(typeof origin === "string" && address(origin).origin === origin && origin.startsWith("https://"), PIN);
      ensure(typeof pin === "string" && /^[a-f0-9]{64}$/.test(pin), PIN);
      ensure(!this.values.has(origin), PIN);
      this.values.set(origin, pin);
    }
  }
  update(origin: string, value: string | null) {
    const next = new Map(this.values);
    if (value) {
      ensure(!next.has(origin) || next.get(origin) === value, PIN);
      next.set(origin, value);
    } else next.delete(origin);
    if (this.file) {
      const tmp = this.file + "." + randomUUID();
      fs.writeFileSync(tmp, JSON.stringify([...next]), {mode: 0o600, flag: "wx"});
      fs.renameSync(tmp, this.file);
    }
    this.values = next;
  }
  expected(url: URL, {provider, allowHttp, pin}: ProbeOptions) {
    if (url.protocol === "http:") {
      ensure((provider === "jet" || provider === "auto") && allowHttp === true && !pin, "Confirma el uso de HTTP en JetKVM.");
      for (const origin of this.values.keys())
        ensure(new URL(origin).hostname !== url.hostname, "Ya tienes guardada la huella de este KVM. Conéctate por HTTPS.");
      return "";
    }
    const saved = this.values.get(url.origin);
    ensure(pin == null || typeof pin === "string", PIN);
    const approved = (pin || "").toLowerCase();
    ensure(!approved || !saved || approved === saved, PIN);
    const expected = saved || approved;
    ensure(!expected || /^[a-f0-9]{64}$/.test(expected), PIN);
    return expected;
  }
}

function check(code: number) {
  if (code >= 200 && code < 300) return;
  const errors: Record<number, string> = {
    401: "Acceso rechazado. Revisa la contraseña del KVM.",
    403: "Acceso rechazado. Comprueba la solicitud de acceso en el KVM.",
    404: "El firmware no ofrece esta función.",
    405: "El firmware no ofrece esta función.",
    409: "El dispositivo está ocupado o el archivo ya existe.",
    423: "El dispositivo está ocupado.",
    429: "Demasiados intentos. Espera antes de volver a conectar.",
    507: "No hay espacio suficiente en el KVM.",
  };
  throw new Failure(errors[code] || "El KVM ha rechazado la operación (HTTP " + code + ").", code);
}
async function decode(res: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const part of res) {
    bytes += part.length;
    ensure(bytes <= 8 * 1024 * 1024);
    chunks.push(part);
  }
  if (!bytes && res.statusCode === 204) return {};
  let data: unknown;
  try { data = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new Failure(RESPONSE); }
  ensure(data !== null);
  if (!record(data)) return data;
  ensure(data.ok !== false, "El KVM no pudo completar la operación.");
  return data.result ?? data;
}
// Detection is deliberately stricter than a manual login. Neither an HTTP
// challenge by itself nor a generic "ok" or "isSetup" identifies an appliance.
async function identify(res: http.IncomingMessage, jet: boolean) {
  const status = res.statusCode ?? 0;
  if (jet ? status !== 200 : ![200, 401, 403].includes(status)) return false;
  const mime = (res.headers["content-type"] || "").split(";", 1)[0].trim().toLowerCase();
  if (mime !== "application/json") return false;
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const part of res) {
    total += part.length;
    if (total > 65536) return false;
    chunks.push(part);
  }
  let data: unknown;
  try { data = JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(Buffer.concat(chunks))); }
  catch { return false; }
  if (!record(data)) return false;
  if (jet) {
    if (typeof data.isSetup !== "boolean" || typeof data.sku !== "string" ||
        !/^jetkvm(?:[-_][a-z0-9_-]+)?$/i.test(data.sku)) return false;
    ensure(data.isSetup, SETUP);
    return true;
  }
  const {ok, result} = data;
  if (Object.keys(data).length !== 2 || !record(result))
    return false;
  if (status === 200) return ok === true && Object.keys(result).length === 0;
  const error = status === 401 ? "UnauthorizedError" : "ForbiddenError";
  return ok === false && result.error === error &&
    Object.keys(result).every(k => k === "error" || k === "error_msg" && typeof result[k] === "string");
}
function cookie(headers: http.IncomingHttpHeaders, name: string, secure = true) {
  const prefix = name + "=";
  return (headers["set-cookie"] || []).find(c => {
    if (!c.startsWith(prefix)) return false;
    const secureOnly = /;\s*Secure(?:;|$)/i.test(c);
    return (secure || !secureOnly) && (!name.startsWith("__Secure-") || secureOnly);
  })
    ?.split(";", 1)[0].slice(prefix.length) || "";
}
function filename(name: unknown) {
  ensure(typeof name === "string" && name && name === name.trim() &&
    Buffer.byteLength(name) <= 255 && name !== "." && name !== ".." &&
    !/[\/\\\x00-\x1f\x7f]/.test(name), "Nombre de archivo no válido.");
  return name;
}

function validateEdid(value: unknown) {
  const message = "Se necesita un EDID de 128 o 256 bytes en hexadecimal.";
  ensure(typeof value === "string" && value.length <= 4096, message);
  const hex = value.replace(/\s/g, "");
  ensure([256, 512].includes(hex.length) && /^[a-f0-9]+$/i.test(hex), message);
  const bytes = Buffer.from(hex, "hex");
  ensure(bytes.subarray(0, 8).toString("hex") === "00ffffffffffff00", "Cabecera EDID no válida.");
  ensure(bytes[126] === bytes.length / 128 - 1, "El número de extensiones EDID no coincide.");
  for (let i = 0; i < bytes.length; i += 128) {
    const sum = bytes.subarray(i, i + 128).reduce((acc, byte) => acc + byte, 0);
    ensure((sum & 255) === 0, "Suma de comprobación EDID incorrecta en el bloque " + (1 + i / 128) + ".");
  }
  return hex;
}

function imageUrl(raw: unknown) {
  const message = "Usa una URL HTTP o HTTPS válida, sin credenciales ni fragmentos.";
  ensure(typeof raw === "string" && raw.length <= 4096 &&
    /^https?:\/\/[^/?#]+/i.test(raw) && !/^https?:\/\/[^/?#]*@/i.test(raw) &&
    !/[#\\\s\x00-\x1f\x7f]/.test(raw) && !/%(?:0[0-9a-f]|1[0-9a-f]|7f)/i.test(raw), message);
  let url;
  try { url = new URL(raw); } catch { throw new Failure(message); }
  ensure(!url.username && !url.password && url.port !== "0", message);
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.+$/, "");
  ensure(host && !/(^|\.)localhost$/i.test(host), message);
  if (net.isIPv4(host)) {
    const [a, b] = host.split(".").map(Number);
    ensure(a !== 0 && a !== 127 && !(a === 169 && b === 254) && a < 224, message);
  } else if (net.isIPv6(host)) {
    ensure(isPrivate(host) || /^[23][0-9a-f]{3}:/i.test(host), message);
  }
  return url.href;
}

class Link {
  readonly url: URL;
  readonly origin: string;
  readonly secure: boolean;
  private readonly host: string;
  private readonly auto: boolean;
  private readonly agent: http.Agent;
  private readonly transport: typeof http | typeof https;
  private readonly expected: string;
  private observed?: string;
  private ip?: string;
  private jetCookie = "authToken";
  private pending: string | null = null;
  private readonly sockets = new Map<number, SocketChannel>();
  private readonly inflight = new Set<http.ClientRequest>();
  private readonly pendingSockets = new Set<net.Socket>();
  jet: boolean;
  closed = false;
  verified = false;
  token: string | null = null;

  constructor(params: ProbeOptions, private readonly pins: Pins, private readonly emit: (...args: LinkEvent) => void) {
    ensure([undefined, "jet", "gl", "auto"].includes(params.provider), "Modelo de KVM desconocido.");
    this.url = address(params.host);
    this.origin = this.url.origin;
    this.host = this.url.hostname.replace(/^\[|\]$/g, "");
    this.secure = this.url.protocol === "https:";
    this.auto = params.provider === "auto";
    this.jet = params.provider === "jet";
    this.expected = pins.expected(this.url, params);
    this.transport = this.secure ? https : http;
    this.agent = new this.transport.Agent({keepAlive: false});
    // The agent must wait for the leaf check. Never return a TLS socket early,
    // which would allow Node to queue cookies or credentials on an untrusted link.
    this.agent.createConnection = (_options, done) => {
      ensure(done, SESSION);
      this.connect(done);
      return undefined;
    };
  }
  async resolve() {
    const addresses = await dns.lookup(this.host, {all: true});
    const ip = addresses.find(a => isPrivate(a.address));
    ensure(ip, ADDRESS);
    return ip.address;
  }
  private connect(done: (error: Error | null, socket: net.Socket) => void) {
    ensure(!this.closed && this.ip, SESSION);
    const config = {host: this.ip, port: Number(this.url.port || (this.secure ? 443 : 80))};
    const socket = this.secure
      ? tls.connect({...config, servername: net.isIP(this.host) ? undefined : this.host,
          rejectUnauthorized: false, minVersion: "TLSv1.2"})
      : net.connect(config);
    this.pendingSockets.add(socket);
    const timer = setTimeout(() => socket.destroy(new Failure(TIMEOUT)), 8000);
    const finish = (err?: Error) => {
      if (!this.pendingSockets.delete(socket)) return;
      clearTimeout(timer);
      socket.off("error", finish);
      if (err) socket.destroy();
      done(err ?? null, socket);
    };
    socket.once("error", finish);
    socket.once(this.secure ? "secureConnect" : "connect", () => {
      if (this.closed) return finish(new Failure(SESSION));
      if (this.secure) {
        if (!(socket instanceof tls.TLSSocket)) return finish(new Failure(PIN));
        const hash = socket.getPeerCertificate()?.fingerprint256?.replaceAll(":", "").toLowerCase();
        if (!hash || (this.expected && this.expected !== hash) || (this.observed && this.observed !== hash))
          return finish(new Failure(PIN));
        this.observed = hash;
      }
      finish();
    });
  }
  private headers(auth: boolean) {
    ensure(!this.closed && (!auth || (this.verified && this.token !== null)), SESSION);
    const headers: http.OutgoingHttpHeaders = {"User-Agent": "Cielo-KVM/" + version + " desktop", "Cache-Control": "no-store"};
    if (auth && this.token) headers.Cookie = (this.jet ? this.jetCookie : "auth_token") + "=" + this.token;
    return headers;
  }
  // All network operations, including discovery and streamed media, share the
  // same pinned connection, deadline and response cleanup. The decoder runs
  // while the response is live and only returns detached values.
  private async exchange<T>(endpoint: string, options: HttpRequest,
    consume: (res: http.IncomingMessage) => Promise<T>): Promise<T> {
    const {auth = true, body, type, probing, stream, size, download} = options;
    ensure(probing || this.verified, SESSION);
    const headers = this.headers(auth);
    const post = body !== undefined || !!stream;
    if (probing) ensure(!post && !auth && (endpoint === "/device/status" ||
      (this.secure && endpoint === "/api/auth/check")), SESSION);
    if (post) {
      headers.Origin = this.origin;
      headers["Content-Type"] = type || "application/x-www-form-urlencoded";
      headers["Content-Length"] = stream ? size : Buffer.byteLength(body ?? "");
    }
    const opts = {agent: this.agent, headers, method: post ? "POST" : "GET"};
    const req = this.transport.request(this.origin + endpoint, opts);
    this.inflight.add(req);
    req.once("close", () => this.inflight.delete(req));
    const response = new Promise<http.IncomingMessage>((resolve, reject) => {
      req.once("response", resolve);
      req.once("error", reject);
    });
    const usbChange = ["/api/system/reinit_udc", "/api/system/otg_functions", "/api/upgrade/edid"]
      .includes(endpoint.split("?", 1)[0]);
    req.setTimeout(stream || download || usbChange ? 90000 : 18000, () => req.destroy(new Failure(TIMEOUT)));
    if (!stream) req.end(body);
    const [res] = await Promise.all([response, stream && this.writeBody(stream, size, req)]);
    try {
      if (!probing) check(res.statusCode ?? 0);
      const result = await consume(res);
      ensure(!this.closed, SESSION);
      return result;
    } finally { res.destroy(); }
  }

  private async responseFields(endpoint: string, options: HttpRequest = {}) {
    return this.exchange(endpoint, options, async res => {
      const data = await decode(res);
      // 0.8.3 accepted JSON acknowledgements without named fields. JetKVM
      // still has to confirm its session cookie in a separate /device read.
      return {data: record(data) ? data : {}, headers: res.headers};
    });
  }

  // An isolated, anonymous check. Never create or refresh trust while
  // choosing a network, even if another window forgets this address.
  async reachable() {
    if (!this.secure || !this.expected || this.verified || this.closed ||
        this.pins.expected(this.url, {host:this.host}) !== this.expected) return false;
    const timer = setTimeout(() => void this.close(), 3500);
    try {
      this.ip = await this.resolve();
      const ok = await this.exchange(this.jet ? "/device/status" : "/api/auth/check",
        {probing:true,auth:false}, async res => {
          if (!this.jet) return [200,401,403].includes(res.statusCode ?? 0);
          const data = await decode(res);
          return res.statusCode===200 && record(data) && data.isSetup===true;
        });
      return ok && !this.closed && this.pins.expected(this.url, {host:this.host}) === this.expected;
    } finally { clearTimeout(timer); }
  }
  async probe() {
    ensure(!this.verified && !this.closed, SESSION);
    this.ip = await this.resolve();
    const anonymous = {probing: true, auth: false};
    const detected: {provider?: "jet" | "gl"} = {};
    if (this.auto) {
      this.jet = await this.exchange("/device/status", anonymous, res => identify(res, true));
      if (!this.jet) {
        ensure(this.secure, "No se reconoce JetKVM. Selecciona JetKVM manualmente o usa HTTPS.");
        ensure(await this.exchange("/api/auth/check", anonymous, res => identify(res, false)), UNRECOGNIZED);
      }
      detected.provider = this.jet ? "jet" : "gl";
    } else {
      await this.exchange(this.jet ? "/device/status" : "/api/auth/check", anonymous, async res => {
        const status = res.statusCode ?? 0;
        if (!this.jet && [401, 403].includes(status)) return;
        check(status);
        const data = await decode(res);
        if (this.jet) ensure(record(data) && data.isSetup === true, SETUP);
      });
    }
    ensure(!this.closed, SESSION);
    if (this.secure) {
      ensure(this.observed, PIN);
      if (!this.expected) return {verify: this.observed, host: this.origin, ...detected};
      this.pins.update(this.origin, this.expected);
    }
    this.verified = true;
    return {ok: true, ...detected};
  }
  async login({user, pass, op}: Omit<Login, "op"> & {op?: Login["op"]}) {
    ensure(this.verified && !this.closed, SESSION);
    this.token = null;
    if (this.jet) {
      ensure(op !== "complete", "JetKVM no tiene aprobaciones pendientes.");
      let device: WireObject | undefined;
      try { device = (await this.responseFields("/device", {auth: false})).data; }
      catch (err) { if (!(err instanceof Failure) || err.status !== 401) throw err; }
      if (!device || device.authMode === "password") {
        ensure(typeof pass === "string" && pass.length > 0, "Introduce la contraseña local de JetKVM.");
        const {headers} = await this.responseFields("/auth/login-local", {
          auth: false, body: JSON.stringify({password: pass || ""}), type: "application/json",
        });
        this.jetCookie = this.secure && cookie(headers, "__Secure-authToken") ? "__Secure-authToken" : "authToken";
        const token = cookie(headers, this.jetCookie, this.secure);
        ensure(/^[a-zA-Z0-9+=._~-]{1,1024}$/.test(token), "Sesión de JetKVM no válida.");
        this.token = token;
        try {
          device = (await this.responseFields("/device")).data;
          ensure(device.authMode === "password", "JetKVM no ha confirmado el acceso.");
        }
        catch (err) { this.token = null; throw err; }
      }
      ensure(device.authMode === "password" || device.authMode === "noPassword");
      this.token ||= "";
      return {ok: true, authMode: device.authMode, deviceId: device.deviceId, loopbackOnly: !!device.loopbackOnly};
    }
    const complete = op === "complete";
    if (!complete) this.pending = null;
    else ensure(this.pending, "La aprobación ya no está pendiente.");
    ensure((user == null || typeof user === "string") && (pass == null || typeof pass === "string"));
    const fields = new URLSearchParams();
    if (complete && this.pending) fields.set("two_step_token", this.pending);
    else {
      fields.set("user", user || "admin");
      fields.set("passwd", pass || "");
    }
    const {data, headers} = await this.responseFields(complete ? "/api/auth/two_step_complete" : "/api/auth/login",
      {auth: false, body: fields.toString()});
    if (data.two_step_required) {
      ensure(typeof data.two_step_token === "string" && data.two_step_token.length > 0);
      this.pending = data.two_step_token;
      return {pending: true};
    }
    if (complete && data.status === "pending") return {pending: true};
    const token = data.token || cookie(headers, "auth_token");
    ensure(typeof token === "string");
    if (token) ensure(/^[a-zA-Z0-9+=._~-]{1,1024}$/.test(token), "Sesión de GLKVM no válida.");
    else await this.exchange("/api/auth/check", {auth: false}, decode);
    this.token = token;
    this.pending = null;
    return {ok: true};
  }
  private async api(route: string, body?: string, type?: string) {
    ensure(!this.jet, "Esta función requiere GLKVM.");
    return this.exchange("/api/" + route, {body, type}, decode);
  }
  private async gl(a: GLCommand) {
    const {action} = a;
    const read: Record<string, string> = {
      identity: "upgrade/version", info: "info?fields=system", stream: "streamer", params: "system/get_param",
      capability: "system/capability", atx: "atx", finger: "fingerbot/exist",
      wol: "wol/list", keymaps: "hid/keymaps", fingerClick: "fingerbot/click?press_time=500&angle_enum=1",
    };
    if (typeof action === "string" && Object.hasOwn(read, action)) return this.api(read[action]);
    const enc = encodeURIComponent;
    switch (action) {
      case "edid": {
        const result = await this.api("upgrade/get_edid");
        ensure(record(result) && typeof result.edid === "string");
        return {edid: result.edid};
      }
      case "edidList": {
        // Unlike other GLKVM endpoints, current firmware returns a raw array.
        const result = await this.api("upgrade/edid_list");
        const entries = record(result) ? result.entries : result;
        ensure(Array.isArray(entries));
        return {entries};
      }
      case "setEdid": {
        const edid = validateEdid(a.edid);
        return this.api("upgrade/edid", JSON.stringify({edid}), "application/json");
      }
      case "resetUSB":
        await this.idle();
        return this.api("system/reinit_udc", "");
      case "ocr": {
        const result = await this.api("streamer/snapshot?ocr=true");
        return typeof result === "string" ? {text: result} : result;
      }
      case "resetVideo": return this.api("streamer/reset", "");
      case "resetHid": return this.api("hid/reset", "");
      case "wake": {
        const {mac} = a;
        ensure(typeof mac === "string" && /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac), "Dirección MAC no válida.");
        return this.api("wol/wake?mac=" + enc(mac), "");
      }
      case "power": {
        const {button} = a;
        ensure(["power", "reset", "power_long"].includes(button), "Botón no válido.");
        return this.api("atx/click?button=" + button, "");
      }
      case "video": {
        const {fps, kbps} = a;
        ensure([15, 24, 30, 50, 60].includes(fps) && Number.isInteger(kbps) && kbps >= 500 && kbps <= 20000,
          "Frecuencia o velocidad de vídeo no válida.");
        return this.api("streamer/set_params?desired_fps=" + fps + "&h264_bitrate=" + kbps, "");
      }
      case "privacy": {
        const {value} = a;
        ensure(typeof value === "boolean", "Valor no válido.");
        return this.api("system/set_param?privacy_enable=" + value, "");
      }
      case "print": {
        const {text, keymap} = a;
        ensure(typeof text === "string" && text.length > 0 && text.length <= 4096, "Usa de 1 a 4096 caracteres.");
        ensure(keymap == null || typeof keymap === "string" && (!keymap || /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,79}$/.test(keymap)), "Mapa de teclado no válido.");
        return this.api("hid/print?limit=4096&slow=true" + (keymap ? "&keymap=" + enc(keymap) : ""),
          text, "text/plain; charset=utf-8");
      }
      default: throw new Failure("Operación de GLKVM no disponible.");
    }
  }
  async idle(mounted = false) {
    const raw = await this.api("msd");
    ensure(record(raw));
    // Unrecognized mount or transfer state must not authorize a write.
    for (const key of ["drive", "drive_partition"]) {
      const drive = raw[key];
      ensure(drive == null || record(drive) && (drive.connected == null || typeof drive.connected === "boolean"));
    }
    if (raw.storage != null) {
      ensure(record(raw.storage));
      const {images, parts} = raw.storage;
      ensure(images == null || record(images));
      ensure(parts == null || record(parts));
    }
    const state: MediaState = raw;
    ensure(!state.busy && !state.storage?.uploading && !state.storage?.downloading,
      "Hay una transferencia en curso.");
    ensure(mounted || (!state.drive?.connected && !state.drive_partition?.connected),
      "Expulsa la unidad del ordenador y desconéctala en Cielo.");
    return state;
  }
  async command(a: LinkCommand) {
    const {op} = a;
    switch (op) {
      case "login": case "complete": return this.login(a);
      case "gl": return this.gl(a);
      case "otg": return this.api("system/otg_functions?wait_ready=false");
      case "fec": return this.api("streamer/set_params?gl_webrtc=false", "");
      case "state": return this.api("msd");
      case "remote": return this.remote(a);
      case "remove": {
        const name = filename(a.name);
        ensure(!name.startsWith(".") && name !== "lost+found", "Nombre de archivo no válido.");
        const images = (await this.idle()).storage?.images;
        ensure(images && Object.hasOwn(images, name), "El archivo ya no está en el USB.");
        return this.api("msd/remove?image=" + encodeURIComponent(name), "");
      }
      case "enable":
        ensure(["enable_mic", "enable_camera", "start_flash", "start_cdrom"].includes(a.key), "Función USB no válida.");
        ensure(a.value === undefined || typeof a.value === "boolean", "Valor USB no válido.");
        await this.idle();
        return this.api("system/otg_functions?" + a.key + "=" + (a.value ?? true), "");
      case "mount": case "eject": {
        const mount = op === "mount";
        const state = await this.idle(!mount);
        if (mount) ensure(state.online && state.drive_partition, "Activa antes el almacenamiento USB virtual.");
        else ensure(state.drive_partition?.connected, "La unidad ya está desconectada.");
        const route = "msd/partition_" + (mount ? "connect" : "disconnect");
        try { return await this.api(route + (mount ? "?path=%2Fdev%2Fblock%2Fby-name%2Fmedia" : ""), ""); }
        catch (err) { if (!(err instanceof Failure) || err.status !== 405) throw err; return this.api(route); }
      }
      case "disc": {
        const name = filename(a.name);
        ensure(a.disk === undefined || typeof a.disk === "boolean", "Modo de disco no válido.");
        ensure(a.disk ? /\.(?:iso|img|raw)$/i.test(name) : /\.iso$/i.test(name), "Selecciona una imagen de disco compatible.");
        const images = (await this.idle()).storage?.images || {};
        ensure(Object.hasOwn(images, name) && images[name]?.complete !== false,
          "Selecciona una imagen completa del almacenamiento del KVM.");
        await this.api("msd/set_params?image=" + encodeURIComponent(name) +
          "&cdrom=" + (a.disk ? 0 : 1) + "&rw=0", "");
        return this.api("msd/set_connected?connected=1", "");
      }
      case "ejectDisc":
        ensure((await this.idle(true)).drive?.connected, "El disco ya está desconectado.");
        return this.api("msd/set_connected?connected=0", "");
      default: throw new Failure("Operación no disponible.");
    }
  }
  private progress(size: number) {
    const link = this;
    return async function* (source: AsyncIterable<Buffer>) {
      let total = 0, next = 0;
      link.emit("progress", 0, size);
      for await (const chunk of source) {
        total += chunk.length;
        ensure(!link.closed && (size < 0 || total <= size), "La transferencia quedó incompleta.");
        yield chunk;
        if (Date.now() >= next) {
          link.emit("progress", total, size);
          next = Date.now() + 150;
        }
      }
      ensure(size < 0 || total === size, "La transferencia quedó incompleta.");
      link.emit("progress", total, size);
    };
  }
  private async writeBody(stream: fs.ReadStream, size: number, req: http.ClientRequest) {
    // Some servers reply and immediately close once they see Content-Length
    // bytes. Hold only the final chunk until EOF has confirmed the exact size.
    // Hand that chunk to end() so an early reply cannot race the file stream.
    let last: Buffer | undefined;
    try {
      for await (const chunk of this.progress(size)(stream)) {
        const pending = last;
        if (pending) await new Promise<void>((resolve, reject) => {
          req.write(pending, error => error ? reject(error) : resolve());
        });
        last = chunk;
      }
      req.end(last);
    } catch (err) {
      req.destroy(err instanceof Error ? err : new Failure(RESPONSE));
      throw err;
    }
  }
  private async prepareUpload(name: string) {
    const {storage} = await this.idle();
    ensure(storage?.images, "El almacenamiento virtual no está disponible.");
    ensure(!Object.keys(storage.images).some(n => n.toLowerCase() === name.toLowerCase()),
      "Ya existe un archivo con ese nombre en el USB.");
    return storage;
  }
  private async remote(a: RemoteMedia) {
    ensure(!this.jet, "Esta función requiere GLKVM.");
    ensure(a.insecure === undefined || a.insecure === false, "No se puede omitir la verificación TLS.");
    const name = filename(a.name);
    ensure(!name.startsWith(".") && name !== "lost+found", "Nombre de archivo no válido.");
    const url = imageUrl(a.url);
    const storage = await this.prepareUpload(name);
    const free = storage.parts?.[""]?.free ?? Infinity;
    // The appliance downloads the file itself. Only its progress records
    // travel over this authenticated connection. Keep certificate checks on.
    const endpoint = "/api/msd/write_remote?remove_incomplete=1&image=" +
      encodeURIComponent(name) + "&url=" + encodeURIComponent(url);
    return this.exchange<TransferReceipt>(endpoint, {body: "", download: true}, async res => {
      const mime = (res.headers["content-type"] || "").split(";", 1)[0].trim().toLowerCase();
      ensure(mime === "application/x-ndjson", "El KVM no confirmó la descarga.");
      let size: number | undefined, written = 0;
      const decoder = new TextDecoder("utf-8", {fatal: true});
      const consumeLine = (line: string) => {
        ensure(line.length <= 65536 && line.trim());
        let msg: unknown;
        try { msg = JSON.parse(line); } catch { throw new Failure(RESPONSE); }
        ensure(record(msg) && msg.ok === true, "El KVM no pudo descargar la imagen.");
        ensure(record(msg.result) && record(msg.result.image));
        const image = msg.result.image;
        ensure(typeof image.size === "number" && typeof image.written === "number");
        ensure(image?.name === name && Number.isSafeInteger(image.size) && image.size > 0 &&
          (size === undefined || size === image.size) && Number.isSafeInteger(image.written) &&
          image.written >= written && image.written <= image.size);
        ensure(image.size <= free, "No hay espacio suficiente en el KVM.");
        size = image.size;
        written = image.written;
        this.emit("progress", written, size);
      };
      let pending = "";
      for await (const part of res) {
        ensure(!this.closed, SESSION);
        const lines = (pending + decoder.decode(part, {stream: true})).split("\n");
        pending = lines.pop() ?? "";
        ensure(pending.length <= 65536);
        for (const line of lines) consumeLine(line);
      }
      pending += decoder.decode();
      if (pending) consumeLine(pending);
      ensure(res.complete && !this.closed && size !== undefined && size === written, "La descarga quedó incompleta.");
      return {name, size};
    });
  }
  async upload(file: string) {
    const name = filename(path.basename(file));
    const storage = await this.prepareUpload(name);
    const stat = await fs.promises.stat(file);
    const size = stat.size;
    ensure(stat.isFile() && Number.isSafeInteger(size), "Selecciona un archivo local.");
    ensure((storage.parts?.[""]?.free ?? Infinity) >= size, "No hay espacio suficiente en el KVM.");
    const {data} = await this.responseFields("/api/msd/write?remove_incomplete=1&image=" + encodeURIComponent(name),
      {stream: fs.createReadStream(file), size, type: "application/octet-stream"});
    ensure(data.image == null || record(data.image) && (data.image.written ?? size) === size, "El KVM solo recibió parte del archivo.");
    return {name, size};
  }
  async download(file: string, name: string) {
    filename(name);
    const images = (await this.idle()).storage?.images;
    ensure(images && Object.hasOwn(images, name), "El archivo ya no está en el USB.");
    const tmp = path.join(path.dirname(file), ".cielo-" + randomUUID() + ".part");
    try {
      return await this.exchange<TransferReceipt>("/api/msd/read?image=" + encodeURIComponent(name), {download: true}, async res => {
        ensure(!/application\/json/i.test(res.headers["content-type"] || ""), "No se recibió el archivo del KVM.");
        const size = Number(res.headers["content-length"] ?? images[name]?.size ?? -1);
        ensure(Number.isSafeInteger(size) && size >= -1);
        await pipeline(res, this.progress(size), fs.createWriteStream(tmp, {flags: "wx", mode: 0o600}));
        try { await fs.promises.link(tmp, file); }
        catch (error) {
          // Volumes such as exFAT may not support hard links. Keep exclusive
          // creation in the copy fallback so existing files remain intact.
          if (!["ENOTSUP", "EPERM", "EXDEV", "EOPNOTSUPP"].includes(errorCode(error))) throw error;
          await fs.promises.copyFile(tmp, file, fs.constants.COPYFILE_EXCL);
        }
        return {name, size};
      });
    } finally { await fs.promises.rm(tmp, {force: true}); }
  }
  open(id: number, route: string) {
    ensure(this.jet ? route === "/webrtc/signaling/client" :
      ["/api/ws?stream=1", "/api/ws?stream=0", "/pion/ws"].includes(route), "Canal no permitido.");
    this.drop(id);
    const ws = new WebSocket(this.origin.replace(/^http/, "ws") + route, {
      agent: this.agent, headers: this.headers(true), origin: this.origin,
      maxPayload: 8 * 1024 * 1024, handshakeTimeout: 12000, perMessageDeflate: false, followRedirects: false,
    });
    this.sockets.set(id, ws);
    const publish = (kind: "open" | "text" | "bin" | "close" | "error", value: string | number = "") => {
      if (this.closed || this.sockets.get(id) !== ws) return;
      if (kind === "close" || kind === "error") this.sockets.delete(id);
      this.emit("socket", id, kind, value);
    };
    ws.on("open", () => publish("open"));
    ws.on("message", (buf, binary) => publish(binary ? "bin" : "text", buf.toString(binary ? "base64" : "utf8")));
    ws.on("unexpected-response", (_req, res) => {
      // JetKVM expires local sessions and closes superseded clients. Pass
      // the status to the shared UI so it can request a fresh sign-in.
      publish("error", res.statusCode || 1006);
      res.destroy();
      ws.terminate();
    });
    ws.on("error", () => publish("error", 1006));
    ws.on("close", code => publish("close", code));
  }
  send(id: number, value: string, binary: boolean) {
    const ws = this.sockets.get(id);
    if (ws?.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > 8 * 1024 * 1024) return ws.terminate();
    ws.send(binary ? Buffer.from(value, "base64") : value);
  }
  drop(id: number) {
    const ws = this.sockets.get(id);
    this.sockets.delete(id);
    ws?.close(1000);
  }
  async close() {
    if (this.closed) return;
    for (const id of this.sockets.keys()) this.drop(id);
    for (const req of this.inflight) req.destroy(new Failure(SESSION));
    for (const socket of this.pendingSockets) socket.destroy(new Failure(SESSION));
    const token = this.token;
    try {
      if (token) {
        const timer = setTimeout(() => {
          for (const req of this.inflight) req.destroy(new Failure(TIMEOUT));
          for (const socket of this.pendingSockets) socket.destroy(new Failure(TIMEOUT));
        }, 1500);
        try { await this.exchange(this.jet ? "/auth/logout" : "/api/auth/logout", {body: ""}, decode); }
        finally { clearTimeout(timer); }
      }
    } catch {} finally {
      this.closed = true;
      this.verified = false;
      this.pending = this.token = null;
      this.agent.destroy();
    }
  }
}
export = {Link, Pins, address, filename, isPrivate, validateEdid, Failure, reason};
