"use strict";
const {contextBridge, ipcRenderer}: ElectronPreload = require("electron");

// The isolated renderer receives only the same narrow operations as Android.
// Never pass an Electron event or IPC object to shared page code.
contextBridge.exposeInMainWorld("CieloDesktop", true);
contextBridge.exposeInMainWorld("CieloPlatform", process.platform);
contextBridge.exposeInMainWorld("CieloNative", {
  firstId: () => 0,
  setLanguage: value => ipcRenderer.send("app:language", value),
  post: data => ipcRenderer.send("app:request", data),
  agentReply: (ticket, answer) => ipcRenderer.send("app:agentReply", ticket, answer),
  socket: (id, route) => ipcRenderer.send("app:socket", id, route),
  drop: id => ipcRenderer.send("app:drop", id),
  send: (id, value, binary) => ipcRenderer.send("app:send", id, value, binary),
  onEvent(callback) {
    if (typeof callback !== "function") return;
    ipcRenderer.removeAllListeners("app:event");
    ipcRenderer.on("app:event", (_, ...args) => callback(...args));
  },
});
