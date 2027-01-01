"use strict";
// Loaded only in the temporary old copy.
const {app} = require("electron");
const fs = require("node:fs");
const {Readable} = require("node:stream");
const {createHash} = require("node:crypto");
const assert = require("node:assert/strict");
const version = process.env.TEST_RELEASE;
const file = require("node:path").join(__dirname, fs.readdirSync(__dirname).find(name => name.endsWith("-Linux-x64.zip")));
const name = "Cielo-KVM-" + version + "-Linux-x64.zip";
const base = "https://github.com/javipelopi/cielo-kvm/releases/download/v" + version + "/";
const digest = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
// Check an actual release in the packaged Electron main process. A standalone
// Node check used to pass even when Electron rejected the same signature.
const provenance = require("./Cielo KVM/resources/app/provenance.cjs");
const proof = require("./updates-0.12.0.sigstore.json");
const mac = "Cielo-KVM-0.12.0-macOS-arm64.zip";
const sha = "77f95b4dfb3fc98f60a4442dc9e1530f2e6aae84b3442933a93f342261545f2c";
provenance.verifyProvenance(proof, mac, sha);
assert.throws(() => provenance.verifyProvenance(proof, mac, "0".repeat(64)), /Unsigned package/);
const changed = structuredClone(proof);
changed.dsseEnvelope.signatures[0].sig = "AAAA";
assert.throws(() => provenance.verifyProvenance(changed, mac, sha));
console.log("OK · Packaged Electron verified the 0.12.0 macOS release and rejected altered inputs");

// The local restart build has no release signature. Stub it only after the
// packaged verifier has passed the real release checks above.
provenance.verifyProvenance = (proof, subject, hash) => {
  assert.deepEqual(proof, {test:true});
  assert.equal(subject, name);
  assert.equal(hash, digest);
};
globalThis.fetch = async url => {
  if (url === "https://api.github.com/repos/javipelopi/cielo-kvm/releases/latest")
    return Response.json({tag_name:"v" + version, prerelease:false, draft:false, assets:[{
      name, state:"uploaded", browser_download_url:base + name,
      digest:"sha256:" + digest, size:fs.statSync(file).size,
    }]});
  if (url === base + "updates.sigstore.json") return Response.json({test:true});
  assert.equal(url, base + name);
  return new Response(Readable.toWeb(fs.createReadStream(file)));
};

app.once("browser-window-created", (_, win) => {
  win.webContents.once("did-finish-load", async () => {
    try {
      await win.webContents.executeJavaScript(`(async () => {
        if (!await CieloCore.ready) throw Error("Core failed");
        for (const id of ["hub", "updates", "checkUpdate", "downloadUpdate"]) {
          for (let i = 0; !document.getElementById(id) && i < 100; i++)
            await new Promise(resolve => setTimeout(resolve, 30));
          const button = document.getElementById(id);
          if (!button) throw Error("Missing " + id);
          button.click();
        }
      })()`, true);
    } catch (err) {
      console.error(err);
      app.exit(1);
    }
  });
});
