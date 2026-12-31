"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {createHash} = require("node:crypto");
const {DesktopUpdates} = require("../updates.cjs");

const archive = Buffer.from("fixture ZIP");
const latest = "https://api.github.com/repos/javipelopi/cielo-kvm/releases/latest";
const cdn = "https://release-assets.githubusercontent.com/github-production-release-asset/fixture";

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cielo-update-"));
  t.after(() => fs.rmSync(dir, {force: true, recursive: true}));
  fs.writeFileSync(path.join(dir,"release.txt"), "0.9.0\n");
  const responses = [], urls = [], shown = [], progress = [];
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
  const updates = new DesktopUpdates(dir, "linux", "x64");
  const filePath = path.join(dir, "selected.zip");
  const download = (pick = {filePath}) => updates.download({}, {
    showSaveDialog: async (_, opts) => {
      assert.equal(opts.defaultPath, "Cielo-KVM-0.10.0-Linux-x64.zip");
      return pick;
    }
  }, {showItemInFolder: file => shown.push(file)}, (...parts) => progress.push(parts));
  return {dir, responses, urls, shown, progress, updates, filePath, download};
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

test("Save only the verified ZIP from the official URL and reveal the file without launching it", async t => {
  const {responses, urls, shown, progress, updates, filePath, download} = fixture(t);
  responses.push(Response.json(release()), Response.redirect(cdn,302), new Response(archive));
  await updates.check();
  assert.deepEqual(await download({canceled:true}), {cancelled:true});
  await assert.rejects(download({filePath:filePath + ".exe"}));
  const saving = download();
  await assert.rejects(download(), /No checked/);
  await assert.rejects(updates.check());
  await saving;
  assert.deepEqual(urls, [latest, "https://github.com/javipelopi/cielo-kvm/releases/download/v0.10.0/Cielo-KVM-0.10.0-Linux-x64.zip", cdn]);
  assert.deepEqual(progress, [[archive.length, archive.length]]);
  assert.deepEqual(shown, [filePath]);
  assert.deepEqual(fs.readFileSync(filePath), archive);
  await assert.rejects(download());
  assert.deepEqual(fs.readFileSync(filePath), archive);
});

test("Invalid redirects, size mismatches and digest failures leave no file", async t => {
  const {responses, dir, urls, shown, updates, download} = fixture(t);
  responses.push(Response.json(release()));
  await updates.check();
  for (const response of [
    Response.redirect("https://release-assets.githubusercontent.com.other.invalid/",302),
    Response.redirect("http://objects.githubusercontent.com/",302),
    new Response(archive.subarray(1)), new Response(Buffer.concat([archive,archive])),
    new Response(Buffer.alloc(archive.length)), new Response("missing", {status:404}),
  ]) {
    responses.push(response);
    const count = urls.length;
    await assert.rejects(download());
    assert.equal(urls.length, count + 1);
    assert.deepEqual(fs.readdirSync(dir), ["release.txt"]);
    assert.deepEqual(shown, []);
  }
});

test("Closing a window while the save dialog is open prevents the download", async t => {
  const {responses, urls, updates, download} = fixture(t);
  responses.push(Response.json(release()));
  await updates.check();
  const pending = download();
  await updates.close();
  assert.deepEqual(await pending, {cancelled:true});
  assert.deepEqual(urls, [latest]);
});

test("Closing during transfer discards the partial ZIP and waits for cleanup", async t => {
  const {updates, responses, filePath, dir} = fixture(t);
  const {promise, resolve} = Promise.withResolvers();
  responses.push(Response.json(release()), new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(archive.subarray(0, 2));
      controller.enqueue(archive.subarray(2));
      controller.close();
    },
  })));
  await updates.check();
  const pending = updates.download({}, {showSaveDialog:async () => ({filePath})},
    {showItemInFolder: () => assert.fail("revealed an incomplete download")}, () => resolve(updates.close()));
  await assert.rejects(pending, {name:"AbortError"});
  await promise;
  assert.deepEqual(fs.readdirSync(dir), ["release.txt"]);
});
