// node --test tests/jet.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const { File } = require("node:buffer");
const nextTurn = () => new Promise(resolve => setImmediate(resolve));

function setup(t, media = false, beforeMicSend) {
  const window = new EventTarget(), document = new EventTarget();
  const sockets = [], pcs = [], states = [], events = [], errors = [];
  const timers = new Map();
  let id = 0;
  function schedule(fn, ms, loop = false) {
    timers.set(++id, { fn, ms, loop });
    return id;
  }
  function run(ms) {
    for (const [key, task] of [...timers]) {
      if (task.ms !== ms) continue;
      if (!task.loop) timers.delete(key);
      task.fn();
    }
  }
  class Socket {
    constructor(path) { Object.assign(this, { path, sent: [], readyState: 1 }); sockets.push(this); }
    send(data) { this.sent.push(data === "pong" ? data : JSON.parse(data)); }
    signal(type, data) { this.onmessage({ data: JSON.stringify({ type, data }) }); }
    close() { this.readyState = 3; this.onclose?.(); }
  }
  class Channel {
    constructor(label) {
      Object.assign(this, { label, sent: [], readyState: "connecting", bufferedAmount: 0 });
    }
    open() { this.readyState = "open"; this.onopen?.(); }
    close() { this.readyState = "closed"; this.onclose?.(); }
    send(data) {
      assert.equal(this.readyState, "open");
      this.sent.push(typeof data === "string" ? JSON.parse(data) : Array.from(new Uint8Array(data)));
    }
    json(msg) { this.onmessage({ data: JSON.stringify(msg) }); }
    binary(bytes) { this.onmessage({ data: new Uint8Array(bytes).buffer }); }
    reply(result, id = this.sent.at(-1).id) { this.json({ jsonrpc: "2.0", id, result }); }
    event(method, params) { this.json({ jsonrpc: "2.0", method, params }); }
  }
  class Peer {
    constructor(opts) { Object.assign(this, { opts, channels: {}, received: [] }); pcs.push(this); }
    createDataChannel(name) { return this.channels[name] = new Channel(name); }
    addTransceiver(kind, opts) {
      return this.transceiver = { kind, ...opts, ...(kind === "audio" ? {
        sender: { async replaceTrack(track) { this.track = track; } },
      } : {}) };
    }
    async createOffer() { return { type: "offer", sdp: "local" }; }
    async setLocalDescription(d) {
      this.localDescription = d;
      this.onicecandidate({ candidate: { candidate: "early local" } });
    }
    async setRemoteDescription(d) { this.received.push(d.sdp); }
    async addIceCandidate(c) { this.received.push(c.candidate); }
    close() {
      this.connectionState = "closed";
      Object.values(this.channels).forEach(c => c.close());
      this.onconnectionstatechange?.();
    }
  }
  window.CieloSocket = Socket;
  const devices = {};
  const context = vm.createContext({
    navigator: { mediaDevices: devices }, performance,
    window, document, RTCPeerConnection: Peer, MediaStream: class { constructor(t) { this.tracks = t; } },
    ArrayBuffer, Uint8Array, TextEncoder, TextDecoder, btoa, atob,
    setTimeout: (fn, ms) => schedule(fn, ms), setInterval: (fn, ms) => schedule(fn, ms, true),
    clearTimeout: n => timers.delete(n), clearInterval: n => timers.delete(n),
    requestAnimationFrame: fn => schedule(fn, 16), cancelAnimationFrame: n => timers.delete(n),
  });
  for (const asset of ["core", "input", "keys", "media", "jet"]) {
    const filename = path.resolve(__dirname, "../app/src/main/assets/" + asset + ".js");
    vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
  }
  const video = { async play() { this.onplaying(); } };
  const audio = { async play() { this.active = true; }, pause() { this.active = false; } };
  const preview = { async play() {} };
  const jet = new window.JetSession({
    ...(media ? { audio, preview } : {}),
    video, beforeMicSend, onState: s => states.push(s), onError: e => errors.push(e),
    onEvent: (name, value) => events.push({ name, value }),
  });
  t.after(() => jet.stop());
  assert.equal(sockets.length, 0);
  return { window, document, jet, video, audio, preview, devices,
    states, errors, events, run, timers, sockets, pcs };
}

async function connect(t, binary = true, media = false, beforeMicSend) {
  const env = setup(t, media, beforeMicSend);
  await env.jet.configure();
  const socket = env.sockets[0];
  socket.signal("device-metadata", { deviceVersion: "0.6.0" });
  socket.signal("new-ice-candidate", { candidate: "early remote" });
  socket.signal("answer", btoa(JSON.stringify({ type: "answer", sdp: "remote" })));
  socket.signal("new-ice-candidate", { candidate: "late remote" });
  await nextTurn();
  const pc = env.pcs[0];
  const { rpc, hidrpc: hid } = pc.channels;
  rpc.open();
  hid.open();
  if (binary) hid.binary([1, 1]);
  return { ...env, pc, rpc, hid, socket };
}

test("direct receive-only negotiation, early ICE, readiness and clean teardown", async t => {
  const { jet, video, pc, socket, sockets, hid, states, timers } = await connect(t);
  await jet.configure();
  assert.equal(sockets.length, 1);
  assert.equal(socket.path, "/webrtc/signaling/client");
  assert.equal(pc.opts.iceServers.length, 0);
  assert.deepEqual(pc.transceiver, { kind: "video", direction: "recvonly" });
  assert.deepEqual(pc.received, ["remote", "early remote", "late remote"]);
  assert.equal(socket.sent[0].type, "offer");
  assert.equal(JSON.parse(atob(socket.sent[0].data.sd)).sdp, "local");
  assert.equal(socket.sent[1].type, "new-ice-candidate");
  assert.equal(jet.status(), "ready");
  assert.equal(states.at(-1).video, false);
  assert.deepEqual(hid.sent, [[1, 1]]);
  pc.ontrack({ track: { kind: "video" } });
  assert.equal(states.at(-1).video, true);
  assert.equal(states.at(-1).mic, false);
  assert.equal(jet.peers.video.pc, pc);
  socket.close();
  assert.equal(jet.status(), "ready");
  jet.stop();
  assert.equal(video.srcObject, null);
  assert.equal(timers.size, 0);
  assert.equal(jet.status(), "closed");
});

test("RPC response correlation, errors, event delivery and method limits", async t => {
  const { jet, rpc, hid, events, run } = await connect(t);
  const a = jet.rpc("getVideoState"), b = jet.rpc("setStreamQualityFactor", { factor: 0.5 });
  assert.deepEqual(rpc.sent[1].params, { factor: 0.5 });
  rpc.reply(undefined, rpc.sent[1].id);
  rpc.reply({ width: 1920 }, rpc.sent[0].id);
  assert.equal(await b, undefined);
  assert.equal((await a).width, 1920);
  rpc.event("atxState", { power: true });
  assert.equal(events.at(-1).value.power, true);
  hid.binary([0x32, 3]);
  assert.equal(events.at(-1).value.caps_lock, true);
  const c = jet.rpc("getDCPowerState");
  rpc.json({ jsonrpc: "2.0", id: rpc.sent.at(-1).id, error: { code: -32601 } });
  await assert.rejects(c, e => e.code === -32601);
  const d = jet.rpc("getUSBState");
  run(15000);
  await assert.rejects(d, /tiempo/);
  await assert.rejects(jet.rpc("mountWithHTTP"), /no disponible/);
  await assert.rejects(jet.rpc("mountWithStorage", { filename: "../disk.img" }), /Nombre/);
  assert.equal(rpc.sent.length, 4);
});

test("binary HID holds, signed coordinate conversion, right drag, wheel and blur", async t => {
  const { jet, hid, rpc, window, run } = await connect(t);
  jet.move(-15, -21);
  jet.move(-32768, 32767);
  jet.button("right", true);
  jet.move(32767, -32768);
  jet.button("right", false);
  assert.deepEqual(hid.sent.slice(1), [
    [3, 0,0,0,0, 0,0,127,255, 0], [3, 0,0,0,0, 0,0,127,255, 2],
    [3, 0,0,127,255, 0,0,0,0, 2], [3, 0,0,127,255, 0,0,0,0, 0],
  ]);
  jet.relative(245, -200);
  assert.deepEqual(hid.sent.slice(-2), [[6, 123, 156, 0], [6, 122, 156, 0]]);
  jet.wheel(0, 800);
  assert.deepEqual(rpc.sent.at(-1).params, { wheelY: 127, wheelX: 0 });
  assert.equal(jet.key("NotAKey", true), false);
  assert.equal(jet.key("MetaLeft", true), true);
  jet.key("KeyC", true);
  jet.key("KeyC", true);
  run(50);
  assert.deepEqual(hid.sent.slice(-3), [[5, 227, 1], [5, 6, 1], [9]]);
  window.dispatchEvent(new Event("blur"));
  run(50);
  assert.deepEqual(hid.sent.slice(-2), [[5, 227, 0], [5, 6, 0]]);
});

test("old JSON input transport remains active throughout an existing chord", async t => {
  const { jet, rpc, hid } = await connect(t, false);
  jet.key("ControlLeft", true);
  jet.key("KeyC", true);
  assert.deepEqual(rpc.sent.at(-1).params, { modifier: 1, keys: [6] });
  hid.binary([1, 1]);
  jet.key("KeyC", false);
  jet.key("ControlLeft", false);
  assert.deepEqual(rpc.sent.at(-1).params, { modifier: 0, keys: [] });
  jet.key("MetaRight", true);
  assert.deepEqual(hid.sent.at(-1), [5, 231, 1]);
});

test("paste validates text before input and stops on blur", async t => {
  const { jet, hid, window, run } = await connect(t);
  await assert.rejects(jet.paste("abc💫", "ES", true), /caracteres/);
  assert.equal(hid.sent.length, 1);
  const pending = jet.paste("Ñá", "ES", true);
  assert.deepEqual(hid.sent[1], [2, 2, 51, 0, 0, 0, 0, 0]);
  run(24);
  await nextTurn();
  assert.deepEqual(hid.sent[3], [2, 0, 52, 0, 0, 0, 0, 0]);
  window.dispatchEvent(new Event("blur"));
  run(24);
  await assert.rejects(pending, /interrumpido/);
  assert.equal(hid.sent.length, 5);
});

test("reconnect rejects in-flight calls and never replays held input", async t => {
  const { jet, pc, rpc, hid, sockets, run } = await connect(t);
  const pending = jet.rpc("getActiveExtension");
  jet.key("KeyA", true);
  pc.close();
  await assert.rejects(pending, /cerró/);
  assert.equal(jet.status(), "offline");
  run(600);
  assert.equal(sockets.length, 2);
  rpc.open();
  run(50);
  assert.equal(jet.status(), "connecting");
  assert.equal(hid.sent.length, 2);
  assert.equal(jet.key("KeyA", true), false);
});

test("otherSessionConnected never competes with another console", async t => {
  const { jet, rpc, sockets, run } = await connect(t);
  rpc.event("otherSessionConnected");
  run(600);
  assert.equal(jet.status(), "closed");
  assert.equal(sockets.length, 1);
});

test("resumable upload respects backpressure and validates committed file size", async t => {
  const { jet, pc, rpc } = await connect(t);
  const file = new File([Buffer.from([1, 2, 3, 4, 5])], "rescatar.iso");
  const progress = [];
  const result = jet.upload(file, (n, total) => progress.push([n, total]));
  assert.deepEqual(rpc.sent.at(-1).params, { filename: "rescatar.iso", size: 5 });
  rpc.reply({ dataChannel: "upload_123", alreadyUploadedBytes: 2 });
  await nextTurn();
  const channel = pc.channels.upload_123;
  channel.bufferedAmount = 512 * 1024;
  channel.open();
  assert.deepEqual(channel.sent, []);
  channel.bufferedAmount = 0;
  channel.onbufferedamountlow();
  await nextTurn();
  assert.deepEqual(channel.sent, [[3, 4, 5]]);
  channel.json({ Size: 5, AlreadyUploadedBytes: 5 });
  await nextTurn();
  assert.equal(rpc.sent.at(-1).method, "listStorageFiles");
  assert.deepEqual(progress, [[2, 5]]);
  rpc.reply({ files: [{ filename: "rescatar.iso", size: 5 }] });
  assert.equal(await result, "rescatar.iso");
  assert.deepEqual(progress, [[2, 5], [5, 5]]);
});

test("upload refuses invalid channels, unsupported offsets and handles cancellation", async t => {
  const { jet, rpc, pc } = await connect(t);
  const file = new File(["abcd"], "test.img");
  for (const [dataChannel, alreadyUploadedBytes] of [["rpc", 0], ["upload_a", 4]]) {
    const res = jet.upload(file);
    rpc.reply({ dataChannel, alreadyUploadedBytes });
    await assert.rejects(res, /reanudar/);
  }
  const res = jet.upload(file);
  rpc.reply({ dataChannel: "upload_123", alreadyUploadedBytes: 0 });
  await nextTurn();
  jet.cancelUpload();
  await assert.rejects(res, /cancelada/);
  assert.equal(pc.channels.upload_123.readyState, "closed");
});

test("firmware signaling session expiration and supersession prevent auto-reconnect", async t => {
  const a = await connect(t);
  a.socket.signal("other-session-connected");
  await nextTurn();
  assert.equal(a.jet.status(), "closed");
  assert.equal(a.events.at(-1).name, "otherSessionConnected");
  const b = await connect(t);
  b.socket.onclose({ code: 4003 });
  assert.equal(b.jet.status(), "closed");
  assert.match(b.errors.at(-1), /caducado/);
  assert.equal(b.timers.size, 0);
});

test("bidirectional audio requires explicit opt-in and detaches without interrupting video", async t => {
  const { pc, rpc, jet, audio, devices, states } = await connect(t, true, true);
  assert.equal(pc.transceiver.direction, "sendrecv");
  pc.ontrack({ track: { kind: "video" } });
  pc.ontrack({ track: { kind: "audio" } });
  assert.equal(audio.muted, true);
  assert.equal(rpc.sent.length, 0);
  const listen = jet.configure({ speaker: true });
  assert.deepEqual(rpc.sent.at(-1).params, { params: { enabled: true } });
  rpc.reply();
  await nextTurn();
  assert.equal(rpc.sent.at(-1).method, "getAudioConfig");
  rpc.reply({ enabled: true });
  await listen;
  assert.equal(audio.muted, false);
  assert.equal(states.at(-1).speaker, true);
  const mic = { kind: "audio", readyState: "live", stop() { this.stopped = true; } };
  devices.getUserMedia = async () => ({ getTracks: () => [mic], getAudioTracks: () => [mic] });
  const talk = jet.configure({ mic: true });
  await nextTurn();
  assert.equal(rpc.sent.at(-1).method, "getMicrophoneState");
  rpc.reply({ enabled: true, active: true });
  await talk;
  assert.equal(pc.transceiver.sender.track, mic);
  assert.equal(states.at(-1).mic, true);
  const off = jet.configure({ speaker: false, mic: false });
  assert.equal(audio.muted, true);
  assert.equal(mic.stopped, true);
  assert.equal(pc.transceiver.sender.track, null);
  rpc.reply();
  await off;
  assert.equal(states.at(-1).video, true);
});

test("mic selection, a route refresh and audio repair retain the JetKVM session", async t => {
  const { pc, rpc, jet, audio, devices, states, errors, pcs } = await connect(t, true, true, track=>{ track.enabled = false; });
  pc.ontrack({ track: { kind: "video" } });
  const incoming = { kind: "audio" };
  pc.ontrack({ track: incoming });
  const captures = [];
  devices.getUserMedia = async ({audio}) => {
    const track = { kind: "audio", readyState: "live", id: audio.deviceId?.exact,
      stop() { this.readyState = "ended"; } };
    captures.push(track);
    return {getTracks: () => [track], getAudioTracks: () => [track]};
  };
  // Selecting a device while muted must never open the microphone.
  await jet.configure({ micDevice: "wired" });
  await jet.refreshMicrophone();
  await jet.repairAudio();
  assert.equal(rpc.sent.length, 0);
  assert.equal(captures.length, 0);
  const enable = jet.configure({ mic: true, speaker: true });
  rpc.reply();
  await nextTurn();
  const mic = rpc.sent.find(r => r.method === "getMicrophoneState");
  const speaker = rpc.sent.find(r => r.method === "getAudioConfig");
  rpc.reply({active: true}, mic.id);
  rpc.reply({enabled: true}, speaker.id);
  await enable;
  assert.equal(captures[0].id, "wired");
  const switchMic = jet.configure({micDevice: "shokz"});
  assert.equal(captures[0].readyState, "ended");
  assert.equal(audio.active, true);
  await nextTurn();
  rpc.reply({active: true});
  await switchMic;
  assert.equal(jet.audioInfo().mic.getAudioTracks()[0], pc.transceiver.sender.track);
  assert.equal(captures[1].id, "shokz");
  const refresh = jet.refreshMicrophone();
  await nextTurn();
  rpc.reply({active: true});
  await refresh;
  assert.equal(captures[1].readyState, "ended");
  assert.equal(captures[2].id, "shokz");

  const before = rpc.sent.length;
  const repair = jet.repairAudio();
  assert.equal(audio.muted, true);
  assert.deepEqual(rpc.sent[before].params, { params: { enabled: false } });
  rpc.reply();
  await nextTurn();
  const restart = rpc.sent.slice(before + 1);
  const talk = restart.find(r => r.method === "getMicrophoneState");
  const play = restart.find(r => r.method === "setAudioConfig");
  assert.deepEqual(play.params, { params: { enabled: true } });
  rpc.reply({active: true}, talk.id);
  rpc.reply(null, play.id);
  await nextTurn();
  rpc.reply({enabled: true});
  await repair;
  assert.equal(pc.transceiver.sender.track, captures[3]);
  assert.equal(captures[3].id, "shokz");
  assert.ok(captures.every(track => track.enabled === false));
  assert.equal(captures[2].readyState, "ended");
  assert.equal(pcs.length, 1);
  assert.equal(jet.audioInfo().pc, pc);
  assert.ok(states.at(-1).speaker && states.at(-1).mic && states.at(-1).video);
  assert.equal(errors.length, 0);
  captures[3].onended();
  assert.equal(jet.settings.mic, false);
  assert.equal(jet.audioInfo().mic, undefined);
  assert.equal(pc.transceiver.sender.track, null);
  assert.equal(states.at(-1).speaker, true);
  incoming.onended();
  assert.equal(jet.settings.speaker, false);
  assert.equal(states.at(-1).video, true);
});

test("JetKVM drops a late microphone selection when muted during permission prompt", async t => {
  const { jet, devices, rpc, pc } = await connect(t, true, true);
  let grant;
  devices.getUserMedia = () => new Promise(resolve => { grant = resolve; });
  const start = jet.configure({ mic: true, micDevice: "headset" });
  await nextTurn();
  rpc.reply({ active: true });
  await nextTurn();
  await jet.configure({mic:false});
  const track = { readyState:"live", stop() { this.stopped = true; } };
  grant({ getTracks: () => [track] });
  await start;
  assert.equal(track.stopped, true);
  assert.equal(pc.transceiver.sender.track, null);
  assert.equal(jet.audioInfo().mic, undefined);
});

test("camera does not request access when USB is disabled, and discards a stale permission grant", async t => {
  const { jet, window, rpc, devices, errors } = await connect(t, true, true);
  let grant, requests = 0;
  window.cameraConstraints = () => ({});
  devices.getUserMedia = () => { requests++; return new Promise(resolve => { grant = resolve; }); };
  const a = jet.configure({ camera: true });
  await nextTurn();
  assert.equal(rpc.sent.at(-1).method, "getCameraState");
  rpc.reply({ active: false });
  await a;
  assert.equal(requests, 0);
  assert.equal(jet.settings.camera, false);
  assert.match(errors.at(-1), /USB/);
  const b = jet.configure({ camera: true });
  await nextTurn();
  rpc.reply({ active: true });
  await nextTurn();
  assert.equal(requests, 1);
  jet.stop();
  const track = { stop() { this.stopped = true; } };
  grant({ getTracks: () => [track] });
  await b;
  assert.equal(track.stopped, true);
});

test("MJPEG stays idle until a UVC request, frames end in a flagged chunk and wait for ACK", async t => {
  const { jet, window, rpc, pc, devices, document, run, preview, states } = await connect(t, true, true);
  const track = { readyState: "live", getSettings() { return { facingMode: "user" }; }, stop() { this.stopped = true; } };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  devices.getUserMedia = async () => stream;
  window.cameraConstraints = () => ({});
  window.cameraFeed = () => ({ output: stream, canvas: { width: 720, height: 1280 }, close() {} });
  const jpeg = new Uint8Array(1800).fill(1);
  document.createElement = () => ({
    getContext() { return { fillRect() {}, drawImage() {} }; },
    toBlob(done, type) { done(new Blob([jpeg], { type })); },
  });
  const start = jet.configure({ camera: true });
  await nextTurn();
  rpc.reply({ active: true });
  await start;
  const camera = pc.channels.camera;
  camera.open();
  assert.equal(preview.srcObject, stream);
  assert.equal(states.at(-1).camera, true);
  assert.equal(camera.sent.length, 0);
  camera.json({ streaming: true, width: 640, height: 480, fps: 30, maxSize: 5000, budget: 4000 });
  run(0);
  await nextTurn();
  assert.deepEqual(camera.sent.map(part => [part[0], part.length]), [[0,1100],[1,702]]);
  assert.equal(jet.cameraStats, null);
  camera.binary([1,0,0,0,0,0]);
  assert.equal(jet.cameraStats.bytes, 1800);
  assert.equal(jet.cameraStats.frames, 1);
  await jet.configure({ camera: false });
  assert.equal(jet.cameraStats, null);
  assert.equal(camera.readyState, "closed");
  assert.equal(track.stopped, true);
  assert.equal(preview.srcObject, null);
});

test("temporary route loss blocks stale clicks and cancels a text transfer", async t => {
  const { jet, pc, hid, run } = await connect(t);
  const paste = jet.paste("Dos", "US");
  const count = hid.sent.length;
  pc.connectionState = "disconnected";
  pc.onconnectionstatechange();
  assert.equal(jet.status(), "connecting");
  assert.equal(jet.button("right", true), false);
  run(24);
  await assert.rejects(paste, /interrumpido/);
  pc.connectionState = "connected";
  pc.onconnectionstatechange();
  run(4000);
  assert.equal(jet.status(), "ready");
  assert.equal(hid.sent.length, count);
});

test("Swiss Mac backslash uses both Option and Shift in a single JetKVM report", async t => {
  const {jet,hid,run} = await connect(t);
  const paste = jet.paste("\\","CH","mac");
  assert.deepEqual(hid.sent.slice(-2), [[2,6,36,0,0,0,0,0],[2,0,0,0,0,0,0,0]]);
  run(24);
  await paste;
});

test("paste pacing is configurable and cancellation stops before the next report", async t => {
  const {jet,hid,run}=await connect(t);
  const progress=[];
  const paste=jet.paste("abc","US","win",100,(sent,total)=>{
    progress.push([sent,total]);
    return !sent;
  });
  const reports=hid.sent.length;
  run(24);
  await nextTurn();
  assert.deepEqual(progress,[[0,3]]);
  run(100);
  await assert.rejects(paste,/interrumpido/);
  assert.deepEqual(progress,[[0,3],[1,3]]);
  assert.equal(hid.sent.length,reports);
  assert.ok(jet.idle());
});
