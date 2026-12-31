"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const read = name => fs.readFileSync(path.resolve(__dirname, "..", name), "utf8");
const page = read("site/compatibility/index.html");
const script = read("site/compatibility/compare.js");
const comparison = vm.runInNewContext(script + "\ncomparison", {URLSearchParams});

test("the public page loads the resolver before the UI and retains the GitHub fallback", () => {
  const entries = [...page.matchAll(/<script defer src="\.\/(.+?)"/g)].map(match => match[1]);
  assert.deepEqual(entries, ["capabilities.js", "compare.js"]);
  assert.match(page, /href="https:\/\/github.com\/javipelopi\/cielo-kvm\/blob\/main\/docs\/compatibility.md"/);
  const ids = [...page.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(ids.length, new Set(ids).size);
  for (const [, ref] of script.matchAll(/byId\("([^"]+)"\)/g)) assert.ok(ids.includes(ref), "Missing element " + ref);
});

test("links preserve exact models, versions, build channels and filters", () => {
  const catalog = vm.runInNewContext(read("app/src/main/assets/capabilities.js") + "\nCieloCapabilities");
  const view = comparison(catalog);
  const parse = s => view.read(new URLSearchParams(s));
  const defaults = parse("");
  assert.equal(defaults.pair, true);
  assert.equal(defaults.a.release, catalog.releases[0]);
  assert.notEqual(defaults.a.model, defaults.b.model);
  assert.equal(view.rows(defaults).length, catalog.features.length);
  const two = parse("model=gl-rm10&model2=jet-original&revision=1.2&firmware=1.10.1&firmware2=0.5.12&client=play&client2=macos&release=0.8.3-final&release2=0.9.0&diff=1&q=ISO+%26+USB");
  assert.equal(two.corrected, false);
  assert.deepEqual(parse(view.encode(two)), two);
  const single = parse("model=jet-mini&firmware=&diff=1&feature=video.camera");
  assert.equal(single.pair, false);
  assert.equal(single.diff, false);
  assert.equal(single.a.firmware, "");
  assert.equal(view.rows(single).find(r => r.feature.id === "video.camera").cells.length, 1);
  assert.deepEqual(parse(view.encode(single)), single);
  const invalid = parse("model=gl-rm10&firmware=wrong&client=__proto__&release=999&group=foo");
  assert.equal(invalid.corrected, true);
  assert.equal(invalid.a.firmware, "");
  assert.equal(invalid.a.client, defaults.a.client);
  assert.equal(invalid.a.release, defaults.a.release);
  assert.equal(invalid.group, "");
  const same = parse("model=jet-original&model2=jet-original&diff=1");
  assert.equal(view.rows(same).length, 0);
  same.b.release = "0.9.0";
  same.a.release = "0.10.0";
  assert.ok(view.rows(same).length > 0);
});

test("evidence stays separate from feature differences and a filter matches one setup at a time", () => {
  const fixture = {
    profiles: [{id: "a", baseline: "1.0.0"}, {id: "b", baseline: "1.0.0"}],
    releases: ["1.0.0"], clients: {apk: "APK"},
    features: [
      {id: "one", name: "Camera", group: "Video"},
      {id: "two", name: "Power", group: "Power"}
    ],
    resolve: (id, {model}) => ({
      status: id === "one" || model === "a" ? "supported" : "conditional",
      reason: id === "one" ? "USB camera" : "Requires ATX",
      evidence: [{source: model === "a" ? "community" : "simulation", outcome: model === "a" ? "fail" : "pass"}]
    })
  };
  const view = comparison(fixture);
  function names(s) {
    return Array.from(view.rows(view.read(new URLSearchParams(s))), row => row.feature.id);
  }
  assert.deepEqual(names("diff=1"), ["two"]);
  assert.deepEqual(names("model=b&evidence=hardware"), []);
  assert.deepEqual(names("model=b&evidence=none"), ["one", "two"]);
  assert.deepEqual(names("status=conditional&evidence=community"), []);
  assert.deepEqual(names("status=conditional&evidence=simulation"), ["two"]);
  assert.deepEqual(names("q=CAMERA+usb&group=Video&evidence=community"), ["one"]);
});
