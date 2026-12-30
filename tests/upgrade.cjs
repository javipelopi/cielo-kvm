"use strict";
// Run against a separate checkout of 2676b453241849d7e42a14ccfc0d7b6a71a861f0.
// Compare the executable 0.8.3 Final scripts with the actual packaged 0.9.0
// output, including Rust. Never supply user profiles, network access or devices.
const {readFileSync, readdirSync} = require("node:fs");
const {resolve, join} = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const ts = require("typescript");
const current = resolve(__dirname, "..");
if (!process.argv[2]) throw Error("Usage: node tests/upgrade.cjs ORIGINAL_CHECKOUT");
const before = resolve(process.argv[2]);
const files = dir => join(dir, "app/src/main/assets");
const read = (dir, file) => readFileSync(join(dir, file), "utf8");
assert.equal(read(before, "release/revision.txt").trim(), "0.8.3-final");
assert.equal(read(current, "release/version.txt").trim(), "0.9.0");
const plain = x => JSON.parse(JSON.stringify(x));
const systems = ["mac", "win", "linux", "android", "ipad", "bios"];

function inventory(dir) {
  const base = files(dir);
  const page = read(base, "index.html");
  const scripts = [...page.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  const ops = new Map();
  function add(group, value) {
    if (!ops.has(group)) ops.set(group, new Set());
    ops.get(group).add(value);
  }
  function visit(node) {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const name = ts.isIdentifier(callee) ? callee.text :
        ts.isPropertyAccessExpression(callee) ? callee.name.text : "";
      // 0.8.3 groups optional reads in arrays and calls rpc via map.
      if (ts.isPropertyAccessExpression(callee) && name === "map" &&
          ts.isArrayLiteralExpression(callee.expression) &&
          node.arguments[0]?.getText().includes("optional(rpc(")) {
        for (const item of callee.expression.elements) {
          assert.ok(ts.isStringLiteral(item));
          add("rpc", item.text);
        }
      }
      if (["gl","rpc","post","request","changeDrive"].includes(name)) {
        const first = node.arguments[0];
        if (first && ts.isStringLiteral(first)) add(name, first.text);
        if (first && ts.isConditionalExpression(first)) {
          for (const option of [first.whenTrue, first.whenFalse])
            if (ts.isStringLiteral(option)) add(name, option.text);
        }
      }
    }
    if (ts.isVariableDeclaration(node) && node.name.getText() === "methods" &&
        node.initializer && ts.isNewExpression(node.initializer)) {
      const args = node.initializer.arguments;
      if (args && ts.isArrayLiteralExpression(args[0]))
        for (const method of args[0].elements) add("allowed RPC", method.text);
    }
    ts.forEachChild(node, visit);
  }
  for (const script of scripts.filter(s => s !== "core.js")) {
    const tree = ts.createSourceFile(script, read(base,script), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    visit(tree);
  }
  return Object.fromEntries([...ops].map(([name, values]) => [name, [...values].sort()]));
}

const source = inventory(before);
const built = inventory(current);
for (const name of ["gl","rpc","post","request","changeDrive","allowed RPC"]) {
  assert.ok(source[name]?.length, name);
  assert.deepEqual(built[name], source[name], name);
  console.log(name, source[name].length, "matching operation names");
}

// Both packages must retain the same platform entry points, preference
// namespaces, biometric services, activities, USB hooks and signing identity.
const java = "app/src/main/java/dev/cielo/kvm";
for (const file of readdirSync(join(before, java))) {
  const name = join(java, file);
  assert.equal(read(before, name), read(current, name), name);
}
const manifest = root => read(root, "app/src/main/AndroidManifest.xml")
  .replace(/android:version(Code|Name)="[^"]*"/g, "");
assert.equal(manifest(current), manifest(before));
assert.equal(read(current, "release/android/signer.sha256"), read(before, "release/android/signer.sha256"));
console.log("Android native sources, non-version manifest fields and signer fingerprint match");

function load(dir) {
  const base = files(dir);
  const catalog = {};
  const context = vm.createContext({
    window: new EventTarget(), document: new EventTarget(), TextDecoder, TextEncoder, atob, btoa,
    CieloI18n: {add(entries) { Object.assign(catalog, entries); }},
    titles: Object.fromEntries(systems.map(os => [os, os])),
    tr: value => value,
  });
  function script(name, transform = s => s) {
    const filename = join(base,name + ".js");
    vm.runInContext(transform(readFileSync(filename,"utf8")), context, {filename});
  }
  if (dir === current) script("core");
  for (const name of readdirSync(base).filter(n => /^messages-.*\.js$/.test(n)))
    script(name.slice(0, -3));
  for (const name of ["extra-layouts","keys","library","tuning","backup"]) script(name);
  // The old transformer is private to its IIFE. Expose it only in this test VM.
  script("media", code => code.replace("root.Conference = Conference", "root.rewrite = mediaSDP; root.Conference = Conference"));
  const api = vm.runInContext(`(() => {
    globalThis.Keys = window.Keys;
    return {normalize: CieloBackup.normalize, tuning: CieloTuning, keys: window.Keys,
      rewrite: window.rewrite, camera: window.cameraConstraints};
  })()`, context);
  return {...api, catalog, display: require(join(base, "display-profiles.js"))};
}
const a = load(before), b = load(current);
assert.deepEqual(plain(b.catalog), plain(a.catalog));
console.log(Object.keys(a.catalog).length, "matching translation rows");
assert.deepEqual(plain(a.keys.layouts), plain(b.keys.layouts));
let plans = 0;
for (const layout of a.keys.layouts) {
  for (const target of systems) {
    const symbols = a.keys.symbols(layout, target);
    assert.deepEqual(plain(b.keys.symbols(layout, target)), plain(symbols), layout + " " + target);
    // Using the full alphabet as one input also checks multi-character expansion.
    const sample = [...symbols].join("");
    if (sample.length) {
      assert.deepEqual(plain(b.keys.textPlan(sample, layout, target)),
        plain(a.keys.textPlan(sample, layout, target)), layout + " " + target);
      plans += symbols.length;
    }
  }
}
console.log(a.keys.layouts.length, "layouts across", systems.length, "target profiles,", plans, "symbol plans matched");

for (const provider of ["gl","jet"]) {
  const old = a.display.profiles(provider), next = b.display.profiles(provider);
  assert.deepEqual(next.map(m => m.id), old.map(m => m.id));
  for (const [i, mode] of old.entries()) {
    assert.deepEqual(b.display.encode(next[i]), a.display.encode(mode), mode.id);
    for (const experimental of [true,false]) {
      assert.equal(a.display.best(old, mode, experimental)?.id,
        b.display.best(next, mode, experimental)?.id, mode.id);
    }
  }
  console.log(provider, old.length, "identical EDID binaries and display choices");
}
for (const angle of [0, 90, 180, 270]) {
  for (const x of [-32768,-30000,-1,0,1,30000,32767]) {
    for (const y of [-32768,-1,0,1,32767])
      assert.deepEqual(plain(a.tuning.inverse(angle,x,y)), plain(b.tuning.inverse(angle,x,y)));
  }
}
for (const schedule of [
  {days:[1,2,3,4,5], start:"09:00", end:"17:00"},
  {days:[0,3,6], start:"21:30", end:"05:15"},
]) {
  for (let day = 1; day <= 7; day++) {
    for (let minute = 0; minute < 1440; minute++) {
      const date = new Date(2023,0,day,0,minute);
      assert.equal(a.tuning.scheduled(schedule,date), b.tuning.scheduled(schedule,date), date.toString());
    }
  }
}
console.log("140 rotated points and 20,160 schedule minutes matched");

for (const quality of ["eco","auto","hd"]) {
  for (const facing of ["user","environment"]) {
    for (const device of ["","test-device"]) {
      const opts = {quality, facing, device};
      assert.deepEqual(plain(a.camera(opts)), plain(b.camera(opts)));
    }
  }
}
let descriptions = 0;
for (const direction of ["recvonly","sendonly","sendrecv"]) {
  for (const offer of [true,false]) {
    for (const payload of [96, 123]) {
      for (const fmt of ["", "a=fmtp:111 minptime=10;useinbandfec=1", "a=fmtp:111 stereo=0;sprop-stereo=0"]) {
        const sdp = ["v=0","o=- 1 3 IN IP4 127.0.0.1","s=-","t=0 0",
          "m=video 9 UDP/TLS/RTP/SAVPF " + payload, "a=" + direction, "a=rtpmap:" + payload + " H264/90000",
          "m=video 9 UDP/TLS/RTP/SAVPF 97", "a=sendonly", "a=rtpmap:97 VP8/90000",
          "m=audio 9 UDP/TLS/RTP/SAVPF 111", "a=rtpmap:111 opus/48000/2", fmt].filter(Boolean).join("\r\n") + "\r\n";
        assert.equal(b.rewrite(sdp,offer), a.rewrite(sdp,offer));
        descriptions++;
      }
    }
  }
}
console.log("12 camera constraint sets and", descriptions, "local SDP transforms matched");

for (const provider of ["gl","jet"]) for (const network of ["lan","tail"]) for (const os of systems) {
  const host = "test.ts.net";
  const tuning = "tuning." + network + "." + provider + "." + host;
  const pointer = "pointer." + provider + "." + host + "@" + os + ".1920x1080";
  const shortcuts = os === "mac" ? "shortcuts" : os + "Shortcuts";
  const action = ["Example", "Ctrl A", "ControlLeft KeyA"];
  const data = {
    format:"cielo-settings",version:1,devices:[{name:"Lab",host,os,provider,network,mode:"auto",user:"unused",unlock:true}],
    options:{[os==="mac"?"layout":os+"Layout"]:"ES",pad:true,ctrl:true,noPenHold:false},
    keyboard:{[shortcuts]:[1,0,2],["custom."+shortcuts]:[action],["sequences."+os]:[{name:"Test",delay:250,steps:[action]}]},
    alignment:{[pointer]:{active:"Desk",items:[{name:"Desk",fit:[{scale:1,offset:.02},{scale:.98,offset:0}]}]}},
    tuning:{[tuning]:{angle:90,rate:3,right:true,schedule:{start:"13:00",end:"16:00",days:[0,6]}}},
  };
  const old = plain(a.normalize(data));
  assert.deepEqual(plain(b.normalize(data)), old);
  assert.deepEqual(plain(b.normalize(old)), old);
}
console.log("24 legacy profile/shortcut/calibration round trips matched");
