"use strict";
const native = window.CieloNative,
  pending = new Map(),
  sockets = new Map();
let serial = native?.firstId?.() || 0;
function syncNativeLanguage() {
  if (typeof CieloI18n !== "undefined") native?.setLanguage?.(CieloI18n.language);
}
syncNativeLanguage();

// Only translate error text. Successful replies, filenames, URLs, HID data
// and numeric WebSocket close codes must survive the bridge unchanged.
function nativeError(message) {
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

function post(op, params = {}) {
  native?.post(JSON.stringify({ ...params, op }));
}
function request(op, params = {}) {
  return new Promise((resolve, reject) => {
    if (!native) {
      reject(Error(nativeError("Abre Cielo KVM para conectar.")));
      return;
    }
    const id = ++serial;
    pending.set(id, { resolve, reject });
    post(op, { id, ...params });
  });
}
window.CieloSocket = class {
  constructor(path) {
    this.id = ++serial;
    this.readyState = 0;
    this.bufferedAmount = 0;
    sockets.set(this.id, this);
    native.socket(this.id, path);
  }
  send(data) {
    if (this.readyState !== 1) throw Error(nativeError("Canal cerrado"));
    const bin = typeof data !== "string";
    native.send(this.id, bin ? btoa(String.fromCharCode(...new Uint8Array(data))) : data, bin);
  }
  close() {
    if (this.readyState === 3) return;
    sockets.delete(this.id);
    this.readyState = 3;
    native.drop(this.id);
  }
};
window.receive = function (type, ...args) {
  const [id, detail, value] = args;
  if (type === "reply") {
    const p = pending.get(id);
    pending.delete(id);
    if (p) value ? p.reject(Error(nativeError(value))) : p.resolve(detail);
  } else if (type === "socket") {
    const s = sockets.get(id);
    if (!s) return;
    if (detail === "open") {
      s.readyState = 1;
      s.onopen?.({});
    } else if (detail === "text" || detail === "bin") {
      s.onmessage?.({
        data: detail === "text" ? value : Uint8Array.from(atob(value), (c) => c.charCodeAt(0)).buffer,
      });
    } else {
      s.readyState = 3;
      sockets.delete(id);
      const code = detail === "error" ? nativeError(value) : value;
      if (detail === "error") s.onerror?.({ code });
      s.onclose?.({ code });
    }
  } else appEvent(type, ...args);
};
