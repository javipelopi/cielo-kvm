"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {createHash} = require("node:crypto");
const provenance = require("../provenance.cjs");
const {DesktopUpdates, UpdateVerificationError} = require("../updates.cjs");

const archive = Buffer.from("fixture ZIP");
const latest = "https://api.github.com/repos/javipelopi/cielo-kvm/releases/latest";
const cdn = "https://release-assets.githubusercontent.com/github-production-release-asset/fixture";

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cielo-update-"));
  t.after(() => fs.rmSync(root, {force: true, recursive: true}));
  const app = path.join(root,"Cielo KVM");
  const dir = path.join(app, "resources", "app", "assets");
  fs.mkdirSync(dir, {recursive:true});
  const helper = path.join(path.dirname(dir), "cielo-update");
  fs.writeFileSync(helper, "#!/bin/sh\nexit 1\n");
  fs.writeFileSync(path.join(dir,"release.txt"), "0.9.0\n");
  const responses = [], urls = [], progress = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    urls.push(String(url));
    assert.equal(opts.redirect, "manual");
    assert.equal(opts.credentials, "omit");
    assert.deepEqual(opts.headers, {"User-Agent":"Cielo-KVM"});
    assert.ok(opts.signal instanceof AbortSignal);
    const response = responses.shift();
    assert.ok(response, "unexpected request");
    return response;
  });
  const updates = new DesktopUpdates(dir, "linux", "x64", path.join(app, "cielo-kvm"));
  const download = (canQuit = () => true) => updates.install((...parts) => progress.push(parts), canQuit);
  return {root, dir, helper, responses, urls, progress, updates, download};
}

function acceptProof(t) {
  t.mock.method(provenance, "verifyProvenance", (proof, name, digest) => {
    assert.deepEqual(proof, {test:true});
    assert.equal(name, release().assets[0].name);
    assert.equal(digest, createHash("sha256").update(archive).digest("hex"));
  });
}

function release(version = "0.10.0", target = "Linux-x64") {
  const name = "Cielo-KVM-" + version + "-" + target + ".zip";
  return {
    tag_name: "v" + version, prerelease: false, draft: false, assets: [{
      name, state: "uploaded",
      size: archive.length, digest: "sha256:" + createHash("sha256").update(archive).digest("hex"),
      browser_download_url: "https://github.com/javipelopi/cielo-kvm/releases/download/v" + version + "/" + name,
    }],
  };
}

test("Desktop checks are explicit and select the matching package for all four builds", async t => {
  const {dir, responses, urls} = fixture(t);
  for (const [platform, arch, target] of [["linux", "x64", "Linux-x64"], ["win32", "x64", "Windows-x64"],
      ["darwin", "x64", "macOS-x64"], ["darwin", "arm64", "macOS-arm64"]]) {
    const updates = new DesktopUpdates(dir, platform, arch);
    assert.deepEqual(updates.info(), {channel:"desktop", target:target.replace("-", " "), installed:"0.9.0"});
    assert.deepEqual(urls, []);
    responses.push(Response.json(release("0.10.0", target)));
    assert.deepEqual(await updates.check(), {version:"0.10.0", available:true, size:archive.length});
    assert.equal(urls.pop(), latest);
  }
  await assert.rejects(new DesktopUpdates(dir, "linux", "arm64").check());
  assert.deepEqual(urls, []);
});

test("A final revision is newer than the same base version, never newer than a later patch", async t => {
  const {dir, responses, updates, download} = fixture(t);
  for (const [installed, version, available] of [
    ["0.9.0", "0.9.0-final", true], ["0.9.0-final", "0.9.0-final", false],
    ["0.9.0-final", "0.9.0", false], ["0.9.1", "0.9.0-final", false],
    ["0.9.1", "0.9.1", false], ["0.9.1", "1.0.0", true],
  ]) {
    fs.writeFileSync(path.join(dir, "release.txt"), installed);
    responses.push(Response.json(release(version)));
    const result = await updates.check();
    assert.equal(result.version, version);
    assert.equal(result.available, available);
    if (!available) await assert.rejects(download(), /No checked/);
  }
});

test("Failed checks discard previous offers and reject incomplete releases", async t => {
  const {responses, updates, download} = fixture(t);
  const asset = release().assets[0];
  responses.push(Response.json(release()));
  await updates.check();
  for (const invalid of [
    {draft:true}, {prerelease:true}, {tag_name:"v0.10.0-rc"}, {tag_name:"v0.10.0/extra"},
    {tag_name:"v0.010.0"}, {assets:[]}, {assets:[asset,asset]}, {assets:[{...asset, state:"new"}]},
    {assets:[{...asset, browser_download_url:"https://other.invalid/wrong.zip"}]},
    {assets:[{...asset, size:1e10}]}, {assets:[{...asset, digest:null}]}, {assets:[{...asset,name:"other.zip"}]},
  ]) {
    responses.push(Response.json({...release(), ...invalid}));
    await assert.rejects(updates.check());
    await assert.rejects(download(), /No checked/);
  }
  for (const response of [new Response("limit", {status:403}), new Response(" ".repeat(524289))]) {
    responses.push(response);
    await assert.rejects(updates.check());
  }
});

test("Missing or invalid provenance blocks even a correctly hashed ZIP", async t => {
  const {responses, root, urls, updates, download} = fixture(t);
  responses.push(Response.json(release()));
  await updates.check();
  responses.push(new Response("", {status:404}));
  await assert.rejects(download(), /Unexpected update response/);
  assert.deepEqual(fs.readdirSync(root), ["Cielo KVM"]);
  for (const proof of [new Response("{"), Response.json({}), Response.json({dsseEnvelope:{}})]) {
    responses.push(proof);
    await assert.rejects(download(), UpdateVerificationError);
    assert.match(urls.at(-1), /\/v0\.10\.0\/updates\.sigstore\.json$/);
    assert.deepEqual(fs.readdirSync(root), ["Cielo KVM"]);
  }
});

test("A signed release with a mismatched package digest stops before handoff", async t => {
  const {responses, root, updates, download} = fixture(t);
  acceptProof(t);
  responses.push(Response.json(release()), Response.json({test:true}), new Response(Buffer.alloc(archive.length)));
  await updates.check();
  await assert.rejects(download(), UpdateVerificationError);
  assert.deepEqual(fs.readdirSync(root), ["Cielo KVM"]);
});

test("Invalid redirects, size mismatches and missing downloads leave no file", async t => {
  const {responses, root, urls, updates, download} = fixture(t);
  acceptProof(t);
  responses.push(Response.json(release()));
  await updates.check();
  for (const response of [
    Response.redirect("https://release-assets.githubusercontent.com.other.invalid/",302),
    Response.redirect("http://objects.githubusercontent.com/",302),
    new Response(archive.subarray(1)), new Response(Buffer.concat([archive,archive])),
    new Response("missing", {status:404}),
  ]) {
    responses.push(Response.json({test:true}), response);
    const count = urls.length;
    await assert.rejects(download());
    assert.equal(urls.length, count + 2);
    assert.deepEqual(fs.readdirSync(root), ["Cielo KVM"]);
  }
});

test("Only a packaged app can update, and an active transfer blocks restart", async t => {
  const {dir, responses, urls, download, updates} = fixture(t);
  const dev = new DesktopUpdates(dir, "linux", "x64", "/tmp/electron");
  responses.push(Response.json(release()), Response.json(release()));
  await dev.check();
  await assert.rejects(dev.install(()=>{},()=>true), /packaged app/);
  await updates.check();
  await assert.rejects(download(() => false), /Busy/);
  assert.deepEqual(urls, [latest, latest]);
});

test("Closing during transfer discards the partial ZIP and waits for cleanup", async t => {
  const {updates, responses, root} = fixture(t);
  acceptProof(t);
  const {promise, resolve} = Promise.withResolvers();
  responses.push(Response.json(release()), Response.json({test:true}), new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(archive.subarray(0, 2));
      controller.enqueue(archive.subarray(2));
      controller.close();
    },
  })));
  await updates.check();
  const pending = updates.install(() => resolve(updates.close()), () => true);
  await assert.rejects(pending, {name:"AbortError"});
  await promise;
  assert.deepEqual(fs.readdirSync(root), ["Cielo KVM"]);
});

test("A failed helper keeps the current app running and removes the staged archive", async t => {
  const {updates, responses, root, download} = fixture(t);
  acceptProof(t);
  responses.push(Response.json(release()), Response.json({test:true}), new Response(archive));
  await updates.check();
  await assert.rejects(download());
  assert.deepEqual(fs.readdirSync(root), ["Cielo KVM"]);
});

test("Only a valid launch token acknowledges startup in a private update folder", async t => {
  const {root, updates} = fixture(t);
  const token = "12345678-1111-2222-3333-123456789012";
  const work = path.join(root, ".cielo-update-" + token);
  fs.mkdirSync(work);
  await updates.confirmStartup(["--cielo-update=../../", "--cielo-update=" + token + "/"]);
  assert.deepEqual(fs.readdirSync(work), []);
  await updates.confirmStartup(["--cielo-update=" + token]);
  assert.equal(fs.readFileSync(path.join(work, "started"), "utf8"), "0.9.0");
  await assert.rejects(updates.confirmStartup(["--cielo-update=" + token]));
});

test("Verified package hands off once to the installed helper and waits for readiness",
  {skip: process.platform === "win32"}, async t => {
  const {root, helper, responses, urls, progress, updates, download} = fixture(t);
  acceptProof(t);
  fs.writeFileSync(helper, `#!/bin/sh
set -eu
test "$1" = "${process.pid}"
test "$2" = "${release().assets[0].digest.slice(7)}"
test "$3" = "0.10.0"
test -f update.zip
echo READY
read -r command
echo "$command" > command
`);
  responses.push(Response.json(release()), Response.json({test:true}), Response.redirect(cdn,302), new Response(archive));
  await updates.check();
  const pending = download();
  await assert.rejects(download(), /No checked/);
  await assert.rejects(updates.check());
  await pending;
  assert.deepEqual(urls, [latest, new URL("updates.sigstore.json", release().assets[0].browser_download_url).href,
    release().assets[0].browser_download_url, cdn]);
  assert.deepEqual(progress, [[archive.length, archive.length]]);
  const stage = path.join(root, fs.readdirSync(root).find(n => n.startsWith(".cielo-update-")));
  for (let i=0; i<100 && !fs.existsSync(path.join(stage, "command")); i++)
    await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(fs.readFileSync(path.join(stage, "command"), "utf8"), "INSTALL\n");
  assert.deepEqual(fs.readFileSync(path.join(stage, "update.zip")), archive);
  await assert.rejects(download());
});
