"use strict";
const test = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const load = file => fs.readFileSync(path.resolve(__dirname, "../app/src/main/assets", file), "utf8");

function boot() {
  const body = {replaceChildren(message) { this.message = message; }};
  const window = {};
  let release, reject, shortcuts = 0;
  const promise = new Promise((resolve, fail) => { release = resolve; reject = fail; });
  const context = vm.createContext({
    document: {body, currentScript: {}}, window, CieloI18n: {language: "en"},
    native: {takeShortcut() { shortcuts++; return null; }},
    WebAssembly: {
      Module: class { constructor() { throw new RangeError("Synchronous compilation blocked"); } },
      Memory: WebAssembly.Memory, instantiate: bytes => promise.then(() => WebAssembly.instantiate(bytes)),
    },
    console: {error() {}},
  });
  for (const file of ["core.js", "display-profiles.js", "launch.js"])
    vm.runInContext(load(file), context, {filename: file});
  return {body, window, release, reject, shortcuts: () => shortcuts,
    ...vm.runInContext("({core:CieloCore, displays:CieloDisplays})",context)};
}

test("a slow WebView cannot restore, detach or accept input before Rust is ready", async () => {
  const app = boot();
  assert.equal(app.body.inert, true);
  assert.equal(app.window.detachAndroidDisplay(), -1);
  app.window.restoreAndroidDisplay(0);
  assert.equal(app.shortcuts(), 0);
  app.release();
  assert.equal(await app.core.ready, true);
  assert.equal(app.core.cielo_abi(), 1);
  assert.equal(app.displays.profiles("gl").length, 21);
  assert.equal(app.shortcuts(), 1);
  assert.equal(app.body.inert, false);
});

test("initialization failure leaves no active session or interactive controls", async () => {
  const app = boot();
  app.window.restoreAndroidDisplay(0);
  app.reject(Error("compile failed"));
  assert.equal(await app.core.ready, false);
  assert.equal(app.shortcuts(), 0);
  assert.match(app.body.message, /WebView/);
});
