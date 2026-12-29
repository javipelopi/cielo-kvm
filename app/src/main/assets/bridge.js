"use strict";
const native = window.CieloNative,
  pending = new Map(),
  sockets = new Map();
let serial = native?.firstId?.() || 0;
function post(op, params = {}) {
  native?.post(JSON.stringify({ ...params, op }));
}
function request(op, params = {}) {
  return new Promise((resolve, reject) => {
    if (!native) {
      reject(Error("Abre Cielo KVM para conectar."));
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
    if (this.readyState !== 1) throw Error("Canal cerrado");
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
    if (p) value ? p.reject(Error(value)) : p.resolve(detail);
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
      if (detail === "error") s.onerror?.({ code: value });
      s.onclose?.({ code: value });
    }
  } else appEvent(type, ...args);
};
