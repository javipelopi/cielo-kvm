"use strict";
// Loaded only in the temporary old copy. Substitute the network and signing
// service so this test can install a real package before a release exists.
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
require("./Cielo KVM/resources/app/provenance.cjs").verifyProvenance = (proof, subject, hash) => {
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
