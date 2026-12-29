"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const {execFileSync} = require("node:child_process");
const http = require("node:http");
const https = require("node:https");
const {WebSocketServer} = require("ws");
const {once, EventEmitter} = require("node:events");
const {Link, Pins, isPrivate, address, filename} = require("../net.cjs");

test("Solo LAN y Tailscale, sin URLs con credenciales o rutas", () => {
  for (const ip of ["192.168.1.1", "10.0.0.1", "172.31.2.1", "100.64.0.1", "100.127.255.255", "fd7a:115c:a1e0::1"])
    assert.equal(isPrivate(ip), true);
  for (const ip of ["172.32.0.1", "100.63.9.1", "100.128.0.1", "127.0.0.1", "192.0.2.1", "169.254.0.1", "::1", "fe80::1", "2001:db8::1"])
    assert.equal(isPrivate(ip), false);
  assert.equal(address("fd7a:115c:a1e0::1").origin, "https://[fd7a:115c:a1e0::1]");
  assert.equal(address("https://test.local:7443/").origin, "https://test.local:7443");
  for (const host of ["file:///tmp/local", "https://a:b@host", "host/?foo", "host:0", "test.local:99999", "test.local:9/a", "host#p"])
    assert.throws(() => address(host));
  for (const name of ["../x.iso", "file/a", "a\\b", "..", "\u0000abc", " a "]) assert.throws(() => filename(name));
});

test("HTTP exige JetKVM, aprobación explícita y ausencia de huella HTTPS", () => {
  const pins = new Pins();
  const host = "http://jetkvm.local";
  assert.throws(() => new Link({host, provider: "gl", allowHttp: true}, pins));
  assert.throws(() => new Link({host, provider: "jet", allowHttp: "true"}, pins));
  assert.throws(() => new Link({host, provider: "jet"}, pins));
  pins.update("https://jetkvm.local:4433", "0".repeat(64));
  assert.throws(() => new Link({host, provider: "jet", allowHttp: true}, pins), /huella/);
});

async function fixture(t, provider = "gl", secure = true, password = true, rejectSocket = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cielo-tests-"));
  const pinFile = path.join(dir, "pins.json");
  const pins = new Pins(pinFile);
  const events = new EventEmitter();
  const seen = [];
  const seenWs = [];
  let contents = Buffer.from("cielo");
  function handle(req, res) {
    const received = [];
    req.on("data", d => received.push(d));
    req.on("end", () => {
      const body = Buffer.concat(received);
      const entry = {path: req.url, method: req.method, headers: req.headers, body};
      seen.push(entry);
      function json(data, code = 200, headers = {}) {
        res.writeHead(code, {"Content-Type": "application/json", ...headers});
        res.end(JSON.stringify(data));
      }
      const ok = result => json({ok: true, result});
      switch (req.url.split("?")[0]) {
        case "/api/auth/check": return json({ok: false}, 401);
        case "/api/auth/login":
          if (body.toString().includes("two-step")) return ok({two_step_required: true, two_step_token: "approval"});
          return ok({token: "local-session"});
        case "/api/auth/two_step_complete": return json({ok: true, result: {}}, 200, {"Set-Cookie": "auth_token=local-session; Secure; HttpOnly"});
        case "/api/msd": return ok({online: true, drive_partition: {connected: false},
          storage: {images: {"a.iso": {size: contents.length}}, parts: {"": {free: 500000}}}});
        case "/api/msd/write": contents = body; return ok({image: {written: contents.length}});
        case "/api/msd/read": res.writeHead(200, {"Content-Type": "application/octet-stream"}); return res.end(contents);
        case "/api/streamer/snapshot": return ok("texto");
        case "/device/status": return json({isSetup: true});
        case "/device":
          if (password && !req.headers.cookie) return json({error: "Unauthorized"}, 401);
          return json({deviceId: "jet-local", authMode: password ? "password" : "noPassword", loopbackOnly: false});
        case "/auth/login-local": return json({message: "OK"}, 200,
          {"Set-Cookie": (secure ? "__Secure-authToken" : "authToken") + "=jet-session; HttpOnly; SameSite=Strict" + (secure ? "; Secure" : "")});
        default: return ok({});
      }
    });
  }
  let server;
  if (secure) {
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "key.pem",
      "-out", "cert.pem", "-days", "1", "-subj", "/CN=fixture.local"], {cwd: dir, stdio: "ignore"});
    server = https.createServer({key: fs.readFileSync(path.join(dir, "key.pem")),
      cert: fs.readFileSync(path.join(dir, "cert.pem"))}, handle);
  } else server = http.createServer(handle);
  const sockets = new WebSocketServer({server, verifyClient: () => !rejectSocket});
  sockets.on("connection", (socket, req) => {
    seenWs.push(req);
    socket.on("message", (msg, binary) => socket.send(msg, {binary}));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  // The test fixture substitutes the resolver only inside this test process.
  class FixtureLink extends Link { async resolve() { return "127.0.0.1"; } }
  const params = {host: (secure ? "https://" : "http://") + "fixture.local:" + server.address().port,
    provider, allowHttp: !secure};
  const create = pin => new FixtureLink({...params, pin}, pins, (...args) => events.emit("message", ...args));
  t.after(() => {
    for (const socket of sockets.clients) socket.terminate();
    sockets.close(); server.closeAllConnections(); server.close();
    fs.rmSync(dir, {recursive: true, force: true});
  });
  return {create, events, dir, seen, seenWs, pins, pinFile};
}
async function paired(f) {
  const first = f.create();
  const result = await first.probe();
  if (!result.verify) return first;
  await first.close();
  const second = f.create(result.verify);
  assert.deepEqual(await second.probe(), {ok: true});
  return second;
}

test("Un cliente sin verificar no manda contraseñas y rechaza cambios de huella antes de enviar HTTP", async t => {
  const f = await fixture(t);
  const link = f.create();
  assert.match((await link.probe()).verify, /^[a-f0-9]{64}$/);
  await assert.rejects(link.login({pass: "secret"}));
  assert.throws(() => link.open(1, "/api/ws?stream=1"));
  await link.close();
  const other = f.create("f".repeat(64));
  await assert.rejects(other.probe(), /huella/);
  await other.close();
  assert.deepEqual(f.seen.map(r => r.path), ["/api/auth/check"]);
});

test("GLKVM verifica el certificado, completa la aprobación, mantiene cookies y envía HID binario", async t => {
  const f = await fixture(t);
  const link = await paired(f);
  assert.equal(new Pins(f.pinFile).values.get(link.origin), link.observed);
  assert.throws(() => f.create("0".repeat(64)), /huella/);
  assert.deepEqual(await link.login({pass: "two-step"}), {pending: true});
  assert.deepEqual(await link.command({op: "complete"}), {ok: true});
  assert.equal(f.seen.at(-1).body.toString(), "two_step_token=approval");
  assert.throws(() => link.open(99, "/webrtc/signaling/client"));
  const open = once(f.events, "message");
  link.open(10, "/api/ws?stream=1");
  assert.deepEqual(await open, ["socket", 10, "open", ""]);
  assert.equal(f.seenWs[0].headers.cookie, "auth_token=local-session");
  assert.equal(f.seenWs[0].headers.origin, link.origin);
  link.send(10, "AQID", true);
  assert.deepEqual(await once(f.events, "message"), ["socket", 10, "bin", "AQID"]);
  link.drop(10);
  await link.command({op: "gl", action: "video", fps: 30, kbps: 10000});
  assert.equal(f.seen.at(-1).path, "/api/streamer/set_params?desired_fps=30&h264_bitrate=10000");
  assert.equal(f.seen.at(-1).headers.cookie, "auth_token=local-session");
  assert.deepEqual(await link.command({op: "gl", action: "ocr"}), {text: "texto"});
  await link.command({op: "gl", action: "print", keymap: "es", text: "ñ"});
  assert.equal(f.seen.at(-1).body.toString(), "ñ");
  assert.equal(f.seen.at(-1).headers["content-length"], "2");
  await assert.rejects(link.command({op: "gl", action: "power", button: "invalid"}));
  await link.close();
  assert.equal(f.seen.at(-1).path, "/api/auth/logout");
});

test("USB de GLKVM transfiere por bloques y conserva los archivos existentes", async t => {
  const f = await fixture(t);
  const link = await paired(f);
  await link.login({pass: "password"});
  const buffer = Buffer.alloc(200000, 0x55);
  const src = path.join(f.dir, "prueba 1.txt");
  const dst = path.join(f.dir, "salida.iso");
  fs.writeFileSync(src, buffer);
  assert.deepEqual(await link.upload(src), {name: "prueba 1.txt", size: buffer.length});
  assert.equal(f.seen.at(-1).path, "/api/msd/write?remove_incomplete=1&image=prueba%201.txt");
  const result = await link.download(dst, "a.iso");
  assert.equal(result.size, buffer.length);
  assert.ok(buffer.equals(fs.readFileSync(dst)));
  fs.writeFileSync(dst, "existente");
  await assert.rejects(link.download(dst, "a.iso"), {code: "EEXIST"});
  assert.equal(fs.readFileSync(dst, "utf8"), "existente");
  await link.command({op: "disc", name: "a.iso"});
  assert.equal(f.seen.at(-1).path, "/api/msd/set_connected?connected=1");
  await link.close();
});

for (const secure of [true, false]) test("JetKVM con contraseña en " + (secure ? "HTTPS" : "HTTP autorizado"), async t => {
  const f = await fixture(t, "jet", secure);
  const link = await paired(f);
  const name = secure ? "__Secure-authToken" : "authToken";
  assert.equal((await link.login({pass: "clave"})).deviceId, "jet-local");
  assert.equal(f.seen.at(-2).headers.origin, link.origin);
  assert.equal(f.seen.at(-2).body.toString(), '{"password":"clave"}');
  assert.equal(f.seen.at(-1).headers.cookie, name + "=jet-session");
  await assert.rejects(link.command({op: "state"}));
  assert.throws(() => link.open(5, "/api/ws?stream=0"));
  link.open(4, "/webrtc/signaling/client");
  assert.deepEqual(await once(f.events, "message"), ["socket", 4, "open", ""]);
  assert.equal(f.seenWs[0].headers.cookie, name + "=jet-session");
  assert.equal(f.seenWs[0].headers.origin, link.origin);
  link.send(4, '{"rpc":"local"}', false);
  assert.deepEqual(await once(f.events, "message"), ["socket", 4, "text", '{"rpc":"local"}']);
  await link.close();
  assert.equal(f.seen.at(-1).path, "/auth/logout");
  assert.equal(f.seen.at(-1).headers.origin, link.origin);
});

test("JetKVM abierto no recibe ninguna contraseña del usuario", async t => {
  const f = await fixture(t, "jet", false, false);
  const link = await paired(f);
  assert.equal((await link.login({pass: "unused"})).authMode, "noPassword");
  await link.close();
  assert.deepEqual(f.seen.map(r => r.path), ["/device/status", "/device"]);
});

test("Un cambio de certificado en el canal WSS bloquea la apertura antes de enviar la cookie", async t => {
  const f = await fixture(t);
  const link = await paired(f);
  await link.login({pass: "password"});
  const original = link.expected;
  link.expected = "a".repeat(64);
  const result = once(f.events, "message");
  link.open(8, "/pion/ws");
  const [type, id, kind] = await result;
  assert.deepEqual([type, id, kind], ["socket", 8, "error"]);
  assert.equal(f.seenWs.length, 0);
  link.expected = original;
  await link.close();
});

test("JetKVM protegido avisa si falta la contraseña sin enviar un intento vacío", async t => {
  const f = await fixture(t, "jet", false, true);
  const link = await paired(f);
  await assert.rejects(link.login({pass: ""}), /contraseña/);
  assert.deepEqual(f.seen.map(r => r.path), ["/device/status", "/device"]);
  await link.close();
});

test("La señalización de JetKVM propaga un rechazo HTTP por sesión caducada", async t => {
  const f = await fixture(t, "jet", false, true, true);
  const link = await paired(f);
  await link.login({pass: "clave"});
  const result = once(f.events, "message");
  link.open(1, "/webrtc/signaling/client");
  assert.deepEqual(await result, ["socket", 1, "error", 401]);
  await link.close();
});
