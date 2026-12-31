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
  const answers = new Map();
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
      if (answers.has(req.url)) {
        const [status, payload, type = "application/json; charset=utf-8"] = answers.get(req.url);
        res.writeHead(status, {"Content-Type": type});
        if (typeof payload === "function") payload(res);
        else res.end(typeof payload === "string" ? payload : JSON.stringify(payload));
        return;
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
  return {create, events, dir, seen, seenWs, pins, pinFile, answers};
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

function anonymousOnly(seen) {
  for (const req of seen) {
    assert.equal(req.method, "GET");
    assert.equal(req.body.length, 0);
    assert.equal(req.headers.cookie, undefined);
    assert.equal(req.headers.authorization, undefined);
  }
}

test("Automático identifica JetKVM y repite la comprobación con la huella aprobada antes del acceso", async t => {
  const f = await fixture(t, "auto");
  f.answers.set("/device/status", [200, {sku: "JetKVM-v1", isSetup: true}]);
  const first = f.create();
  const result = await first.probe();
  assert.equal(result.provider, "jet");
  assert.equal(result.host, first.origin);
  assert.match(result.verify, /^[a-f0-9]{64}$/);
  assert.equal(f.pins.values.size, 0);
  await assert.rejects(first.login({pass: "clave"}));
  await first.close();
  const second = f.create(result.verify);
  assert.deepEqual(await second.probe(), {ok: true, provider: "jet"});
  assert.deepEqual(f.seen.map(r => r.path), ["/device/status", "/device/status"]);
  anonymousOnly(f.seen);
  assert.equal((await second.login({pass: "clave"})).deviceId, "jet-local");
  assert.deepEqual(f.seen.slice(2).map(r => r.path), ["/device", "/auth/login-local", "/device"]);
  await second.close();
  const reconnect = f.create();
  assert.deepEqual(await reconnect.probe(), {ok: true, provider: "jet"});
  await reconnect.close();
});

test("Automático solo identifica GLKVM con la respuesta compatible y conserva el canal GL", async t => {
  const f = await fixture(t, "auto");
  for (const [unknown, gl] of [
    [[200, "<html>Inicio</html>", "text/html"], [401, {ok: false, result: {error: "UnauthorizedError"}}]],
    [[200, "{"], [403, {ok: false, result: {error: "ForbiddenError", error_msg: "Forbidden"}}]],
    [[404, {}], [200, {ok: true, result: {}}]],
    [[401, {error: "Unauthorized"}], [401, {ok: false, result: {error: "UnauthorizedError"}}]],
  ]) {
    f.answers.set("/device/status", unknown);
    f.answers.set("/api/auth/check", gl);
    const first = f.create();
    const result = await first.probe();
    assert.equal(result.provider, "gl");
    assert.equal(result.host, first.origin);
    assert.match(result.verify, /^[a-f0-9]{64}$/);
    await assert.rejects(first.login({pass: "clave"}));
    await first.close();
    const second = f.create(result.verify);
    assert.deepEqual(await second.probe(), {ok: true, provider: "gl"});
    assert.deepEqual(f.seen.slice(-4).map(r => r.path),
      ["/device/status", "/api/auth/check", "/device/status", "/api/auth/check"]);
    anonymousOnly(f.seen.slice(-4));
    assert.deepEqual(await second.login({pass: "clave"}), {ok: true});
    assert.equal(f.seen.at(-1).path, "/api/auth/login");
    await second.close();
    f.pins.update(second.origin, null);
  }
});

test("Automático rechaza páginas, formularios y respuestas JSON genéricas o ambiguas", async t => {
  const f = await fixture(t, "auto");
  const fakeJet = [
    [200, {isSetup: true}], [200, {sku: "jetkvm", isSetup: 1}], [200, {sku: "jetkvm.example", isSetup: true}],
    [200, {sku: "jetkvm", isSetup: true}, "text/plain"], [401, {sku: "jetkvm", isSetup: true}],
    [200, {sku: "unrelated", isSetup: false}], [200, "{invalid"], [200, "x".repeat(65537)],
  ];
  const fakeGL = [
    [401, {error: "UnauthorizedError"}], [200, {ok: true}], [403, {ok: false, result: {error: "UnauthorizedError"}}],
    [401, {ok: false, result: {error: "UnauthorizedError", extra: true}}],
    [200, {ok: true, result: {}, extra: true}], [200, {ok: true, result: []}],
    [200, {ok: true, result: {answer: 1}}], [200, {ok: true, result: {}}, "text/plain"],
  ];
  for (const [i, jet] of fakeJet.entries()) {
    f.answers.set("/device/status", jet);
    f.answers.set("/api/auth/check", fakeGL[i]);
    const link = f.create();
    await assert.rejects(link.probe(), /manualmente/);
    await assert.rejects(link.login({pass: "clave"}));
    await link.close();
  }
  assert.equal(f.pins.values.size, 0);
  anonymousOnly(f.seen);
});

test("JetKVM sin configurar muestra el aviso y no cambia de modelo", async t => {
  const f = await fixture(t, "auto");
  f.answers.set("/device/status", [200, {sku: "jetkvm", isSetup: false}]);
  f.answers.set("/api/auth/check", [200, {ok: true, result: {}}]);
  const link = f.create();
  await assert.rejects(link.probe(), /configuración inicial/);
  await assert.rejects(link.login({pass: "clave"}));
  assert.deepEqual(f.seen.map(r => r.path), ["/device/status"]);
  anonymousOnly(f.seen);
  await link.close();
});

test("Auto mantiene la comprobación TLS y revela si cambia el modelo al confirmar", async t => {
  const f = await fixture(t, "auto");
  f.answers.set("/device/status", [200, {sku: "jetkvm", isSetup: true}]);
  const first = f.create();
  const before = await first.probe();
  assert.equal(before.provider, "jet");
  await first.close();
  const wrong = f.create("0".repeat(64));
  await assert.rejects(wrong.probe(), /huella/);
  await wrong.close();
  assert.equal(f.seen.length, 1);
  f.answers.set("/device/status", [404, {}]);
  f.answers.set("/api/auth/check", [200, {ok: true, result: {}}]);
  const second = f.create(before.verify);
  assert.deepEqual(await second.probe(), {ok: true, provider: "gl"});
  await second.close();
  assert.throws(() => f.create("0".repeat(64)), /huella/);
  anonymousOnly(f.seen);
});

test("Auto solo permite HTTP explícito, autorizado, sin huella previa y con JetKVM identificado", async t => {
  const f = await fixture(t, "auto", false);
  const params = {provider: "auto", host: "http://fixture.local"};
  assert.throws(() => new Link(params, f.pins), /HTTP/);
  assert.throws(() => new Link({...params, allowHttp: "true"}, f.pins), /HTTP/);
  assert.equal(new Link({...params, host: "fixture.local", allowHttp: true}, f.pins).secure, true);
  f.answers.set("/device/status", [404, {}]);
  f.answers.set("/api/auth/check", [200, {ok: true, result: {}}]);
  const unknown = f.create();
  await assert.rejects(unknown.probe(), /manualmente/);
  await assert.rejects(unknown.login({pass: "clave"}));
  await unknown.close();
  f.answers.set("/device/status", [200, {sku: "JETKVM_mini", isSetup: true}]);
  const link = f.create();
  assert.deepEqual(await link.probe(), {ok: true, provider: "jet"});
  assert.deepEqual(f.seen.map(r => r.path), ["/device/status", "/device/status"]);
  anonymousOnly(f.seen);
  assert.equal((await link.login({pass: "clave"})).ok, true);
  await link.close();
  f.pins.update("https://fixture.local:4433", "f".repeat(64));
  assert.throws(() => f.create(), /huella/);
});

function testEdid(extensions) {
  const bytes = Buffer.alloc((extensions + 1) * 128);
  Buffer.from("00ffffffffffff00", "hex").copy(bytes);
  bytes[18] = 1;
  bytes[19] = 4;
  bytes[126] = extensions;
  if (extensions) bytes[128] = 2;
  for (let i = 0; i < bytes.length; i += 128) {
    bytes[i + 127] = -bytes.subarray(i, i + 127).reduce((sum, n) => sum + n, 0) & 255;
  }
  return bytes.toString("hex");
}

test("EDID muestra el perfil activo y las listas del fabricante y envía únicamente bloques válidos", async t => {
  const f = await fixture(t);
  const link = await paired(f);
  await link.login({pass: "clave"});
  const edid = testEdid(0);
  const extended = testEdid(1);
  const profiles = [{name: "perfil", edid}, {name: "HDMI", edid: extended}];
  f.answers.set("/api/upgrade/get_edid", [200, {ok: true, result: {edid}}]);
  f.answers.set("/api/upgrade/edid_list", [200, profiles]);
  f.answers.set("/api/upgrade/edid", [200, {ok: true, result: {status: "success"}}]);
  const gl = (action, value) => link.command({op: "gl", action, edid: value});
  assert.deepEqual(await gl("edid"), {edid});
  assert.deepEqual(await gl("edidList"), {entries: profiles});
  f.answers.set("/api/upgrade/edid_list", [200, {ok: true, result: profiles}]);
  assert.deepEqual(await gl("edidList"), {entries: profiles});
  for (const hex of [edid, extended]) {
    const result = await gl("setEdid", hex.match(/../g).join(" "));
    assert.equal(result.status, "success");
    const request = f.seen.at(-1);
    assert.equal(request.method, "POST");
    assert.equal(request.path, "/api/upgrade/edid");
    assert.equal(request.headers["content-type"], "application/json");
    assert.deepEqual(JSON.parse(request.body), {edid: hex});
  }
  const count = f.seen.length;
  for (const value of [null, "", "ab", "00".repeat(128), edid + "00".repeat(128), edid.slice(0,-2) + "XX",
    edid.slice(0,-2) + "37", extended.slice(0,-2) + "77", testEdid(2)]) {
    await assert.rejects(gl("setEdid", value), /EDID/);
  }
  assert.equal(f.seen.length, count);
  await link.close();
});

test("GLKVM cambia funciones OTG, reinicia el dispositivo y monta imágenes en modo de solo lectura", async t => {
  const f = await fixture(t);
  const link = await paired(f);
  await link.login({pass: "clave"});
  for (const key of ["enable_camera", "enable_mic", "start_cdrom", "start_flash"]) {
    for (const value of [undefined, false, true]) {
      await link.command({op: "enable", key, value});
      assert.equal(f.seen.at(-1).path, "/api/system/otg_functions?" + key + "=" + (value ?? true));
      assert.equal(f.seen.at(-1).method, "POST");
    }
  }
  await assert.rejects(link.command({op: "enable", key: "enable_camera", value: "false"}));
  await assert.rejects(link.command({op: "enable", key: "enable_keyboard", value: false}));
  await link.command({op: "gl", action: "resetUSB"});
  assert.equal(f.seen.at(-1).path, "/api/system/reinit_udc");
  const images = {"test.img": {}, "test.raw": {}, "test.iso": {}, "error.iso": {complete: false}};
  f.answers.set("/api/msd", [200, {ok: true, result: {online: true, storage: {images}}}]);
  for (const name of ["test.img", "test.raw", "test.iso"]) {
    await link.command({op: "disc", name, disk: true});
    assert.equal(f.seen.at(-2).path, "/api/msd/set_params?image=" + name + "&cdrom=0&rw=0");
    assert.equal(f.seen.at(-1).path, "/api/msd/set_connected?connected=1");
  }
  await link.command({op: "disc", name: "test.iso"});
  assert.equal(f.seen.at(-2).path, "/api/msd/set_params?image=test.iso&cdrom=1&rw=0");
  await assert.rejects(link.command({op: "disc", name: "test.img"}));
  await assert.rejects(link.command({op: "disc", name: "test.img", disk: "true"}));
  await assert.rejects(link.command({op: "disc", name: "error.iso", disk: true}));
  await link.close();
});

test("Eliminar exige un nombre simple y existente. Los cambios USB esperan a que termine la actividad", async t => {
  const f = await fixture(t);
  const link = await paired(f);
  await link.login({pass: "clave"});
  for (const name of ["../a.iso", "/a.iso", "a.iso ", "missing.iso", ".oculta", "a/b.iso"]) {
    await assert.rejects(link.command({op: "remove", name}));
  }
  assert.ok(!f.seen.some(req => req.path.startsWith("/api/msd/remove")));
  await link.command({op: "remove", name: "a.iso"});
  assert.equal(f.seen.at(-1).path, "/api/msd/remove?image=a.iso");
  assert.equal(f.seen.at(-1).method, "POST");
  const count = f.seen.length;
  for (const state of [{drive: {connected: true}}, {drive_partition: {connected: true}}, {busy: true},
    {storage: {uploading: {name: "test"}}}, {storage: {downloading: true}}]) {
    f.answers.set("/api/msd", [200, {ok: true, result: {storage: {images: {"a.iso": {}}}, ...state}}]);
    for (const cmd of [{op: "enable", key: "enable_camera", value: false}, {op: "remove", name: "a.iso"},
      {op: "gl", action: "resetUSB"}, {op: "disc", name: "a.iso", disk: true},
      {op: "remote", name: "b.iso", url: "https://files.example/b.iso"}]) {
      await assert.rejects(link.command(cmd), /Expulsa|transferencia/);
    }
  }
  assert.ok(f.seen.slice(count).every(req => req.path === "/api/msd" && req.method === "GET"));
  await link.close();
});

const remoteName = "disco ñ.iso";
const remoteUrl = "https://files.example/image.iso?build=4&channel=stable";
const remoteRoute = "/api/msd/write_remote?remove_incomplete=1&image=" + encodeURIComponent(remoteName) +
  "&url=" + encodeURIComponent(remoteUrl);
const remoteCmd = {op: "remote", name: remoteName, url: remoteUrl};
const row = (written, size = 550, name = remoteName) =>
  JSON.stringify({ok: true, result: {image: {name, written, size}}});

test("Descarga al KVM por URL. Escapa la consulta y procesa NDJSON, incluso fragmentos UTF-8", async t => {
  const f = await fixture(t);
  const link = await paired(f);
  await link.login({pass: "clave"});
  const progress = [];
  f.events.on("message", (...args) => progress.push(args));
  f.answers.set(remoteRoute, [200, res => {
    const body = Buffer.from([row(0), row(100), row(500), row(550)].join("\r\n"));
    const begin = body.indexOf(Buffer.from("ñ"));
    res.write(body.subarray(0, begin + 1));
    setTimeout(() => res.end(body.subarray(begin + 1)), 15);
  }, "application/x-ndjson; charset=utf-8"]);
  assert.deepEqual(await link.command(remoteCmd), {name: remoteName, size: 550});
  assert.equal(f.seen.at(-1).method, "POST");
  assert.equal(f.seen.at(-1).path, remoteRoute);
  assert.deepEqual(progress, [0, 100, 500, 550].map(n => ["progress", n, 550]));
  await link.close();
});

test("Descarga al KVM rechaza errores, nombres distintos, cantidades incoherentes y flujos incompletos", async t => {
  const f = await fixture(t);
  const link = await paired(f);
  await link.login({pass: "clave"});
  for (const lines of [[], [row(0), row(120)], [row(0), row(551)], [row(0), row(120), row(0), row(550)],
    [row(0), row(540, 540)], [row(0), row(550, 550, "otro.iso")], [row(550), '{"ok":false}'],
    [row(0), "{error"], [row(0,0)], [row(600000,600000)], [row("550")], ["a".repeat(65537)]]) {
    f.answers.set(remoteRoute, [200, lines.join("\n") + "\n", "application/x-ndjson"]);
    await assert.rejects(link.command(remoteCmd));
  }
  f.answers.set(remoteRoute, [200, row(550), "text/html"]);
  await assert.rejects(link.command(remoteCmd));
  f.answers.set(remoteRoute, [507, {}]);
  await assert.rejects(link.command(remoteCmd), /espacio/);
  await link.close();
});

test("URL de imagen sin credenciales ni fragmentos y nombre único. Las operaciones GL no se ejecutan en JetKVM", async t => {
  const f = await fixture(t);
  const link = await paired(f);
  await link.login({pass: "clave"});
  await assert.rejects(link.command({...remoteCmd, name: "A.iso"}), /Ya existe/);
  const count = f.seen.length;
  for (const name of ["../file", ".name", "lost+found", "a/b"]) {
    await assert.rejects(link.command({...remoteCmd, name}));
  }
  for (const url of ["https://user:password@example.com/a", "https://@example.com/a", "https://example.com/#a",
    "https://example.com/b b", "data:application/json,{}", "file:///local", "ftp://host/path", "https:////host/path",
    "http://localhost/a", "http://127.0.0.1/a", "https://169.254.0.1/a", "https://[::1]/a", "https://[ff02::1]/a"]) {
    await assert.rejects(link.command({...remoteCmd, url}), /URL/);
  }
  await assert.rejects(link.command({...remoteCmd, insecure: true}), /TLS/);
  assert.equal(f.seen.length, count);
  await link.close();

  const jet = await fixture(t, "jet", false);
  const target = await paired(jet);
  await target.login({pass: "clave"});
  const before = jet.seen.length;
  for (const cmd of [remoteCmd, {op: "remove", name: "a.iso"}, {op: "gl", action: "edidList"},
    {op: "gl", action: "resetUSB"}, {op: "gl", action: "setEdid", edid: testEdid(0)}])
    await assert.rejects(target.command(cmd), /GLKVM/);
  assert.equal(jet.seen.length, before);
  await target.close();
});

test("Route checks contact only previously paired HTTPS origins and never authenticate", async t => {
  for (const provider of ["gl","jet"]) {
    const f = await fixture(t,provider);
    const unknown=f.create();
    assert.equal(await unknown.reachable(),false);
    assert.equal(f.seen.length,0);
    await unknown.close();
    const session=await paired(f);
    const check=f.create();
    assert.equal(await check.reachable(),true);
    assert.equal(check.verified,false);
    assert.equal(f.seen.at(-1).headers.cookie,undefined);
    assert.equal(f.seen.at(-1).method,"GET");
    await assert.rejects(check.login({pass:"unused"}));
    await check.close();
    assert.equal(session.verified,true);
    await session.close();
  }
});
