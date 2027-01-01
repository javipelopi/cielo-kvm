// Build only. Tesseract's script models share one network between several
// languages. Strip their large word dictionaries (88 MB for Latin alone),
// keeping the LSTM, character set, punctuation and number data for screen text.
import {createHash} from "node:crypto";
import {existsSync, mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {setTimeout as sleep} from "node:timers/promises";

const revision = "88169441a5a6de8aa40939d709b3db1ab4270774";
// Offsets [start, end) of the word dictionary in each upstream file and
// SHA-256 of the exact compacted model to ship, including its updated index.
const models = {
  Latin: [461089, 89277971, "6bc07a9aa5f8f7e7ced71ef33b58dd99f5da33884e8b3f5e81785249fe7446b0"],
  Cyrillic: [318598, 29205608, "1e0fb9c2510eb313c3d8a5b1bae41cb9ca66a60e0a0c537f6d4eefc0d334a858"],
  Greek: [305728, 3023210, "4e2d0a1649ca4d62de3a7cc5952398f3551b2f414803ffffe645f5e4a73634a6"],
  Arabic: [333366, 8723176, "223a9a918e37887ac4d7ea2d08b529c37185b5de7f368655c023d3187d6bea33"],
  Hebrew: [296278, 4850464, "1c9623ab02063de8497e3ebeb661530033822acbe1cd9cedae019432c4254515"],
  Devanagari: [428900, 17923086, "2afb4ddcbe4807d827808ca2a6d56ec219c701d0b08bd0278f329a91f9cfe2a0"],
  Thai: [435337, 4231835, "f9bf4bb2b586ecbbdf9e1ce3fb185a4919b2a0db1f4c9e7b93da7482bf145b04"],
  HanS: [1558986, 5635652, "2af99279930cbbf517ca76a8922fe4927520e4f409ddc1340939a560735e893f"],
  HanT: [1016476, 5062062, "27b2994623c66bf851c852725494962069bce3bc96586a127705c5ffeee14ef6"],
  Japanese: [1090753, 5651843, "0134957ca7f609e401c40e35687ae29ff1f33a8de4e03202c72ef90e62342703"],
  Hangul: [441166, 4741176, "91fa2a9d2eed8836a883beaa73b5e1084cb767df6f31b75884df97a91ded04b4"],
};

async function range(url, start, end) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {Range: "bytes=" + start + "-" + (end ? end - 1 : "")},
        signal: AbortSignal.timeout(60000),
      });
      if (!response.ok) throw Error("HTTP " + response.status + " downloading " + url);
      const bytes = Buffer.from(await response.arrayBuffer());
      return response.status === 206 ? bytes : bytes.subarray(start, end);
    } catch (error) {
      if (attempt === 2) throw error;
      await sleep(1000 * (attempt + 1));
    }
  }
}

async function model(name, [start, end, sha]) {
  const file = ".cache/ocr/" + name + "-" + sha + ".traineddata";
  const verified = bytes => createHash("sha256").update(bytes).digest("hex") === sha;
  if (existsSync(file)) {
    const cached = readFileSync(file);
    if (verified(cached)) return cached;
  }
  const url = "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/" + revision + "/script/" + name + ".traineddata";
  const bytes = Buffer.concat([await range(url, 0, start), await range(url, end)]);
  // The traineddata header contains an int32 count and 24 int64 offsets.
  // Mark component 19 (lstm-word-dawg) absent and move the following four.
  bytes.writeBigInt64LE(-1n, 4 + 8 * 19);
  for (let i = 20; i < 24; i++) {
    const offset = 4 + 8 * i;
    bytes.writeBigInt64LE(bytes.readBigInt64LE(offset) - BigInt(end - start), offset);
  }
  if (!verified(bytes)) throw Error("Unexpected OCR data for " + name);
  writeFileSync(file, bytes);
  return bytes;
}

export async function ocrModels() {
  mkdirSync(".cache/ocr", {recursive: true});
  return Object.fromEntries(await Promise.all(Object.entries(models).map(async ([name, spec]) =>
    [name, (await model(name, spec)).toString("base64")])));
}
