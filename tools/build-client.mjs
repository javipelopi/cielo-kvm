// Build the client before packaging. Each WebView gets a private instance
// at classic-script startup, without fetch, a server or an async init race.
import {execFileSync} from "node:child_process";
import {readFileSync, writeFileSync, readdirSync, rmSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const read = path => readFileSync(path, "utf8");
const run = (cmd, args) => execFileSync(cmd, args, {stdio:"inherit"});
const assets = "app/src/main/assets";
const version = read("release/version.txt").trim();
for (const file of ["package.json", "mac/package.json"]) {
  if (JSON.parse(read(file)).version !== version) throw Error("Version mismatch in " + file);
}
for (const [file, marker] of [
  ["core/Cargo.toml", 'version = "' + version + '"'],
  ["app/src/main/AndroidManifest.xml", 'android:versionName="' + version + '"'],
  ["web/journey.ts", '"' + version + '"'],
]) if (!read(file).includes(marker)) throw Error("Version mismatch in " + file);

const target = "wasm32-unknown-unknown";
run("cargo", ["build", "--locked", "--release", "--target", target, "-p", "cielo-core"]);
const wasm = readFileSync(resolve(process.env.CARGO_TARGET_DIR || "target", target, "release/cielo_core.wasm"));
const module = new WebAssembly.Module(wasm);
if (WebAssembly.Module.imports(module).length) throw Error("Unexpected WebAssembly imports");
const {exports: api} = new WebAssembly.Instance(module);
if (api.cielo_abi() !== 1 || api.cielo_buffer() + 65536 > api.memory.buffer.byteLength)
  throw Error("Cielo core ABI mismatch");

// The script runs in offline test VMs too, where atob and fetch may be absent.
// A byte array avoids a JS decoder and keeps the CSP limited to local code.
const loader = `"use strict";
const CieloCore = (() => {
  const bytes = new Uint8Array([${wasm.join(",")}]);
  const {exports: api} = new WebAssembly.Instance(new WebAssembly.Module(bytes));
  if (api.cielo_abi() !== 1) throw Error("Cielo core ABI mismatch");
  const offset = api.cielo_buffer();
  let view;
  function buffer() {
    if (!view || view.buffer !== api.memory.buffer)
      view = new Uint8Array(api.memory.buffer, offset, 65536);
    return view;
  }
  return Object.freeze({...api, buffer});
})();
if (typeof module !== "undefined") module.exports = CieloCore;
`;
const compile = project => run(process.execPath, ["node_modules/typescript/bin/tsc", "-p", project]);
compile("tsconfig.json");
compile("desktop/tsconfig.json");
writeFileSync(assets + "/core.js", loader);

const scripts = [...read(assets + "/index.html").matchAll(/<script src="([\w-]+\.js)"/g)].map(m => m[1]);
const expected = new Set(["core.js", ...readdirSync("web").filter(n => n.endsWith(".ts") && !n.endsWith(".d.ts")).map(n => n.replace(/\.ts$/, ".js"))]);
if (scripts.length !== expected.size || new Set(scripts).size !== expected.size ||
    scripts.some(n => !expected.has(n) || !read(assets + "/" + n).length))
  throw Error("Every renderer entry point must be loaded exactly once");
for (const file of readdirSync(assets)) {
  if (file.endsWith(".js") && !expected.has(file)) rmSync(assets + "/" + file);
}
console.log(`Built Cielo KVM ${version} with ${wasm.length} bytes of WebAssembly and ${scripts.length-1} shared TypeScript scripts`);
