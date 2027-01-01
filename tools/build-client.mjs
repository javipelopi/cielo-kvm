// Build the client before packaging. Each WebView gets a private instance
// without fetch or a server. The loader gates browser interaction until ready.
import {execFileSync} from "node:child_process";
import {ocrModels} from "./ocr-models.mjs";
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

const compile = project => run(process.execPath, ["node_modules/typescript/bin/tsc", "-p", project]);
compile("tsconfig.json");
compile("desktop/tsconfig.json");
// The release job can publish a second, final build with the same numeric version.
const revision = read("release/revision.txt").trim();
writeFileSync(assets + "/release.txt", revision === version + "-final" ? revision : version);
const loader = read(assets + "/core.js");
if (loader.split("CIELO_WASM").length !== 2) throw Error("Missing Wasm entry point");
writeFileSync(assets + "/core.js", loader.replace("CIELO_WASM", "[" + wasm.join(",") + "]"));

const scripts = [...read(assets + "/index.html").matchAll(/<script src="([\w-]+\.js)"/g)].map(m => m[1]);
const expected = new Set(readdirSync("web").filter(n => n.endsWith(".ts") && !n.endsWith(".d.ts")).map(n => n.replace(/\.ts$/, ".js")));
if (scripts.length !== expected.size || new Set(scripts).size !== expected.size ||
    scripts.some(n => !expected.has(n) || !read(assets + "/" + n).length))
  throw Error("Every renderer entry point must be loaded exactly once");
for (const file of readdirSync(assets)) {
  if (file.endsWith(".js") && !expected.has(file)) rmSync(assets + "/" + file);
}

// Keep the engine off the startup path and avoid runtime network requests,
// dynamic code evaluation and model storage. Workers load via the same local
// HTTPS handlers as all other scripts in both clients.
const engine = "node_modules/tesseract.js-core/tesseract-core-";
writeFileSync(assets + "/ocr-worker.js", [
  // Test i8x16.splat in a minimal Wasm module. Older devices retain the
  // scalar engine without trying to compile an unsupported multi-MB module.
  "if (WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,2,1,0,10,9,1,7,0,65,0,253,15,26,11]))) {",
  read(engine + "simd-lstm.wasm.js"),
  "} else {",
  read(engine + "lstm.wasm.js"),
  "}",
  "const ocrModels = " + JSON.stringify(await ocrModels()) + ";",
  read("tools/ocr-worker.js"),
].join("\n"));
console.log(`Built Cielo KVM ${version} with ${wasm.length} bytes of WebAssembly and ${scripts.length-1} shared TypeScript scripts`);
