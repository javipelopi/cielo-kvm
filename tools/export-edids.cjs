"use strict";
// Produce a fresh import pack for installed versions of Cielo with the EDID editor.
const fs = require("node:fs");
const path = require("node:path");
const {profiles, encode} = require("../app/src/main/assets/display-profiles.js");
const {edidHex, readEDID} = require("../app/src/main/assets/edid.js");
const destination = path.resolve(process.argv[2] || "build/Cielo-EDID");
const jet = new Set(profiles("jet").map(m=>m.id));
fs.mkdirSync(destination,{recursive:true});
if (fs.readdirSync(destination).length) throw Error("Choose an empty directory for the EDID pack.");
fs.copyFileSync(path.join(__dirname,"../docs/display-profiles.md"),path.join(destination,"README.md"));
for (const m of profiles("gl")) {
  const folder = path.join(destination,jet.has(m.id) ? "Both-KVMs" : "Comet-Pro-only",
                           m.experimental ? "Experimental" : "Standard");
  fs.mkdirSync(folder,{recursive:true});
  const bytes = encode(m);
  const hex = readEDID(edidHex(bytes)).hex;
  const file = path.join(folder,"Cielo-" + m.id + "-" + m.hz + "Hz");
  fs.writeFileSync(file + ".bin",bytes);
  fs.writeFileSync(file + ".txt",hex + "\n");
}
