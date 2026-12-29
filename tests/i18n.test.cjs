"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const assets = path.resolve(__dirname, "../app/src/main/assets");
const read = name => fs.readFileSync(path.join(assets, name), "utf8");
const scripts = Array.from(read("index.html").matchAll(/<script src="([^"]+)"/g), m => m[1]);
const catalogs = scripts.filter(s => s.startsWith("messages-"));

test("Every bundled message has three translations with matching parameters", () => {
  const messages = new Set();
  const slots = s => s.match(/\{\d+\}/g)?.sort().join(",") || "";
  const CieloI18n = {add(table) {
    for (const [source, translations] of Object.entries(table)) {
      assert(!messages.has(source), "Duplicate translation: " + source);
      messages.add(source);
      assert.equal(translations.length, 3, source);
      for (const t of translations) {
        assert(t.trim(), source);
        assert.equal(slots(t), slots(source), source);
      }
    }
  }};
  for (const file of catalogs) vm.runInNewContext(read(file), {CieloI18n});
  for (const name of scripts.filter(s => !catalogs.includes(s))) {
    for (const [, key] of read(name).matchAll(/\b(?:tr|nativeError)\(("(?:[^"\\]|\\.)*")/g)) {
      assert(messages.has(JSON.parse(key)), name + " " + key);
    }
  }
  for (const [, label] of read("index.html").matchAll(/data-translate>([^<]+)</g)) {
    assert(messages.has(label), label);
  }
  for (const [, label] of read("index.html").matchAll(/(?:aria-label|title)="([^"]+)"/g)) {
    assert(messages.has(label), label);
  }
});

function load(languages, initial, blocked = false) {
  const storage = new Map([["uiLanguage", initial]]);
  const context = vm.createContext({
    navigator: {languages}, localStorage: {
      getItem: key => storage.get(key),
      setItem(key, value) {
        if (blocked) throw Error("Write failed");
        storage.set(key, value);
      }
    }
  });
  for (const file of ["i18n.js", ...catalogs]) vm.runInContext(read(file), context);
  return {api: context.CieloI18n, tr: context.tr, storage};
}
test("Use the first supported locale, with English fallback and a persistent override", () => {
  assert.equal(load(["it-CH", "fr-CH", "de-CH"]).tr("Conectar"), "Se connecter");
  assert.equal(load(["ja-JP"], "invalid").tr("Conectar"), "Connect");
  const {api, tr, storage} = load(["de_CH"], "es");
  assert.equal(tr("Conectar"), "Conectar");
  assert(!api.choose("constructor"));
  assert(api.choose("auto"));
  assert.equal(tr("Conectar"), "Verbinden");
  assert(api.choose("fr"));
  assert.equal(storage.get("uiLanguage"), "fr");
  assert.equal(tr("Editar {0}", "Cancelar $& {0}"), "Modifier Cancelar $& {0}");
  assert.equal(tr("unrecognized firmware message"), "unrecognized firmware message");
  const blocked = load(["en"], "auto", true);
  assert(!blocked.api.choose("es"));
  assert.equal(blocked.api.language, "en");
});
test("Native error localization keeps successful device and user data intact", async () => {
  const window = {CieloNative: {post() {}}};
  const {api, tr} = load(["de-CH"]);
  const ctx = vm.createContext({window, CieloI18n: api, tr});
  vm.runInContext(read("bridge.js"), ctx);
  const reply = ctx.request("state");
  const data = {name: "Conectar", user: "Cancelar"};
  window.receive("reply", 1, data, "");
  assert.equal(await reply, data);
  const failure = ctx.request("probe");
  window.receive("reply", 2, null, "El KVM ha rechazado la operación (HTTP 403).");
  await assert.rejects(failure, e => e.message.includes("403") && !e.message.includes("rechazado"));
});
