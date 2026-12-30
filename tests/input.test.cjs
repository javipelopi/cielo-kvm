"use strict";
// Exercise the real packaged core and its TypeScript adapter as classic scripts.
// Check both logical JSON values and corresponding binary reports.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function load() {
  const context = vm.createContext({ window: {}, atob, btoa, TextEncoder, TextDecoder });
  for (const script of ["core", "input", "extra-layouts", "keys"]) {
    const filename = path.join(__dirname, "../app/src/main/assets", script + ".js");
    vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
  }
  return vm.runInContext("({input: CieloInput, core: CieloCore, Keys: window.Keys})", context);
}

test("physical symbols on every shipped layout encode as GL switches and Jet keyboard reports", () => {
  const { input, Keys } = load();
  assert.ok(Keys.layouts.length >= 194);
  const chords = new Map();
  for (const layout of Keys.layouts) {
    for (const target of ["linux", "mac"]) {
      for (const c of Keys.symbols(layout, target)) {
        for (const chord of Keys.textPlan(c, layout, target)) chords.set(chord.join("+"), chord);
      }
    }
  }
  for (const [name, chord] of chords) {
    const usages = chord.map(input.usage);
    const report = input.jetChord(usages);
    assert.ok(report, name);
    assert.equal(report.length, 8);
    assert.equal(report[2], usages.at(-1), name);
    for (const code of chord) {
      const frame = input.glSwitch(true, code, true);
      assert.deepEqual([...frame], [1, 1, ...Buffer.from(code)], name);
    }
  }
});

test("invalid UTF-16 input, rollover and out-of-range usages never alias valid keys", () => {
  const { input } = load();
  // U+0141 truncates to ASCII A when a UTF-16 code unit is assigned to a byte.
  for (const bad of ["KeyŁ", "Key\0A", "1Key", "A".repeat(33), "", null]) {
    assert.equal(input.glSwitch(true, bad, true), null);
    assert.equal(input.usage(bad), 0);
  }
  assert.equal(input.glSwitch(false, "KeyA", false), null);
  assert.equal(input.jetChord([260]), null);
  assert.equal(input.jetChord([4, 5, 6, 7, 8, 9, 10]), null);
  assert.deepEqual([...input.jetChord([224, 231, 4, 5, 6, 7, 8, 9])], [2, 129, 4, 5, 6, 7, 8, 9]);
});

test("packet storage survives reentrant Rust calls and is cleared after copying", () => {
  const { input, core } = load();
  const frame = input.glSwitch(true, "ControlRight", true);
  assert.ok(core.buffer().subarray(0, frame.length).every(b => !b));
  const sent = [];
  assert.equal(input.relative("jet", 245, -199, 2, (bytes, x, y) => {
    input.glSwitch(true, "KeyA", false);
    sent.push([[...bytes], x, y]);
    return true;
  }), true);
  assert.deepEqual(sent, [[[6, 123, 157, 2], 123, -99], [[6, 122, 156, 2], 122, -100]]);
  assert.deepEqual([...frame], [1, 1, ...Buffer.from("ControlRight")]);
});

test("pointer limits, signed half steps and relative button changes survive both transports", () => {
  const { input } = load();
  for (const model of ["jet", "gl"]) {
    for (const coordinate of [-65535, -32768, -100.5, -0.5, 0, 0.5, 32767, 65535]) {
      const expected = Math.round(Math.max(-32768, Math.min(32767, coordinate))) || 0;
      const position = input.absolute(model, coordinate, coordinate);
      const axis = model === "gl" ? expected : Math.round((expected + 32768) * 32767 / 65535);
      assert.equal(position.x, axis);
      assert.equal(position.y, axis);
    }
    assert.equal(input.absolute(model, Infinity, 0), null);
    assert.equal(input.absolute(model, "1", 0), null);
    let count = 0;
    assert.equal(input.relative(model, 2048, -257, 0, () => ++count < 2), false);
    assert.equal(count, 2, "stop dispatch on transport failure");
  }
  const sent = [];
  const emit = bytes => { sent.push([...bytes]); return true; };
  input.relative("jet", 0, 0, 0, emit);
  input.relative("jet", 0, 0, 1, emit, true);
  input.relative("jet", 0, 0, 0, emit, true);
  assert.deepEqual(sent, [[6, 0, 0, 1], [6, 0, 0, 0]]);
  assert.equal(input.wheel(0, NaN), null);
  assert.equal(input.wheel(0.2, -0.5), null);
  assert.deepEqual([...input.wheel(1.5, -1.5).frame], [5, 0, 2, 255]);
});
