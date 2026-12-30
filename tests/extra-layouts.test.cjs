"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const catalog = fs.readFileSync(path.join(root, "app/src/main/assets/extra-layouts.js"), "utf8");
const window = {};
vm.runInNewContext(catalog, {window});
const profiles = window.CieloExtraLayouts;
const layers = p => [p.plain, p.shift, p.alt, p.altShift];

test("XKB profiles ship with the source notices and no duplicate or malformed key maps", () => {
  const credit = fs.readFileSync(path.join(root, "THIRD_PARTY/xkeyboard-config.txt"), "utf8");
  assert.ok(catalog.includes(credit));
  const seen = new Set();
  for (const [id, p] of Object.entries(profiles)) {
    assert.match(id, /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/);
    assert.match(p.lang, /^[a-z]{2,3}$/, id);
    assert.ok(p.name.trim(), id);
    assert.equal(typeof p.iso, "boolean", id);
    for (const layer of layers(p)) {
      assert.equal(layer.length, 48, id);
      assert.doesNotMatch(layer, /\p{C}/u, id);
      if (!p.iso) assert.equal(layer[37], " ", id);
    }
    const matrix = layers(p).join("");
    assert.ok(new Set(p.plain.replaceAll(" ", "")).size >= 32, id);
    assert.equal(new Set(p.deadPositions).size, p.deadPositions.length, id);
    for (const i of p.deadPositions) {
      assert.ok(Number.isInteger(i) && i >= 0 && i < matrix.length, id);
      assert.match(matrix[i], /^[´¨~^`ˇ˚˘¸˛˙˝]$/u, id);
      assert.ok(p.dead.includes(matrix[i]), id);
    }
    const signature = JSON.stringify([matrix, p.deadPositions]);
    assert.ok(!seen.has(signature), id);
    seen.add(signature);
  }
  assert.ok(seen.size >= 170);
});

test("XKB International distinguishes literal punctuation from dead accents by position", () => {
  const p = profiles["US-INTL"];
  assert.equal(p.iso, false);
  assert.equal(p.alt[5], "€");
  assert.equal(p.plain[0], "`");
  assert.equal(p.alt[0], "`");
  assert.ok(p.deadPositions.includes(0));
  assert.ok(!p.deadPositions.includes(96));
  assert.ok(p.deadPositions.includes(35));
  assert.equal(p.alt[35], "'");
  assert.equal(p.altShift[35], '"');
  assert.equal(profiles["GB-EXTD"].alt[4], "€");
  assert.equal(profiles["CA-MULTIX"].plain[47], "é");
});

test("Regional and ergonomic layouts retain ISO, letter and modifier positions", () => {
  assert.equal(profiles.BE.plain.slice(13, 19), "azerty");
  assert.equal(profiles.BE.alt[2], "@");
  assert.equal(profiles.BR.plain[37], "\\");
  assert.equal(profiles.BR.alt.slice(13, 15), "/?");
  assert.equal(profiles["ES-XKB"].alt[2], "@");
  assert.equal(profiles["DE-XKB"].alt[13], "@");
  assert.equal(profiles.TR.plain.slice(13, 23), "qwertyuıop");
  assert.equal(profiles["TR-F"].plain.slice(13, 18), "fgğıo");
  assert.equal(profiles["US-COLEMAK-DH"].plain.slice(13, 23), "qwfpbjluy;");
  assert.equal(profiles["US-COLEMAK-DH-ISO"].plain[37], "z");
  assert.equal(profiles["US-COLEMAK-DH"].plain[37], " ");
});

test("Non-Latin key positions and absent AltGr layers are preserved", () => {
  assert.equal(profiles.RU.plain.slice(13, 19), "йцукен");
  assert.equal(profiles.RU.alt.trim(), "");
  assert.equal(profiles.RU.altShift.trim(), "");
  assert.ok(!layers(profiles.RU).join("").includes("@"));
  assert.equal(profiles.GR.plain.slice(25, 29), "ασδφ");
  assert.equal(profiles.ARA.plain.slice(13, 17), "ضصثق");
  assert.equal(profiles.IL.plain.slice(25, 28), "שדג");
  assert.equal(profiles.IN.plain.slice(1, 4), "१२३");
});

test("Every XKB symbol button produces a complete HID plan, including Greek and Indic glyphs", () => {
  vm.runInNewContext(fs.readFileSync(path.join(root, "app/src/main/assets/keys.js"), "utf8"), {window});
  const {Keys} = window;
  for (const id of Object.keys(profiles)) {
    assert.ok(Keys.layouts.includes(id), id);
    const symbols = Keys.symbols(id, "linux");
    assert.equal(symbols.length, new Set(symbols).size, id);
    assert.equal(symbols.includes("@"), layers(profiles[id]).join("").includes("@"), id);
    for (const c of symbols) {
      const plan = Keys.textPlan(c, id, "linux");
      assert.ok(plan.length && plan.every(chord => chord.length && chord.every(Boolean)), id + " " + c);
    }
  }
  const chords = (id, c) => JSON.parse(JSON.stringify(Keys.textPlan(c, id, "linux")));
  assert.deepEqual(chords("BD", "ড়"), [["KeyP"]]);
  assert.deepEqual(chords("GR", "ʹ"), [["AltRight", "KeyN"]]);
  assert.deepEqual(chords("US-INTL", '"'), [["AltRight", "ShiftLeft", "Quote"]]);
  assert.deepEqual(chords("BR", "/"), [["AltRight", "KeyQ"]]);
  assert.throws(() => Keys.textPlan("@", "RU", "linux"));
});
