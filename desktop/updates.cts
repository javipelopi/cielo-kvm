// Public GitHub traffic uses Node's HTTPS client with standard certificate
// checks. It never passes through a KVM connection or a browser session.
import {createHash, randomUUID} from "node:crypto";
import fs = require("node:fs");
import path = require("node:path");
const {publishDownload}: typeof import("./net.cjs") = require("./net.cjs");

const repository = "javipelopi/cielo-kvm";
const latest = "https://api.github.com/repos/" + repository + "/releases/latest";
const cdns = ["https://release-assets.githubusercontent.com", "https://objects.githubusercontent.com"];
const options = {redirect: "manual", credentials: "omit", headers: {"User-Agent": "Cielo-KVM"}} as const;
type Asset = {name: string; size: number; digest: string; url: string};
type Progress = (written: number, total: number) => void;

function targetFor(platform: string, arch: string) {
  if (platform === "darwin" && (arch === "arm64" || arch === "x64")) return "macOS-" + arch;
  if (platform === "linux" && arch === "x64") return "Linux-x64";
  if (platform === "win32" && arch === "x64") return "Windows-x64";
  throw Error("Unsupported desktop package");
}

function parts(value: string) {
  const numbers = value.replace(/-final$/, "").split(".");
  if (numbers.length !== 3 || !numbers.every(s => /^(0|[1-9]\d{0,8})$/.test(s)))
    throw Error("Invalid release version");
  return [...numbers.map(Number), Number(value.endsWith("-final"))];
}

function release(data: unknown, installed: string, target: string) {
  if (!data || typeof data !== "object" ||
      !("draft" in data && data.draft === false && "prerelease" in data && data.prerelease === false &&
        "tag_name" in data && typeof data.tag_name === "string" && data.tag_name.startsWith("v") &&
        "assets" in data && Array.isArray(data.assets))) throw Error("Invalid release");
  const version = data.tag_name.slice(1);
  const remote = parts(version), local = parts(installed);
  const first = remote.findIndex((value, i) => value !== local[i]);
  if (first < 0 || remote[first] < local[first]) return {version};
  const name = "Cielo-KVM-" + version + "-" + target + ".zip";
  const url = "https://github.com/" + repository + "/releases/download/v" + version + "/" + name;
  const matches = data.assets.filter(a => a?.name === name);
  const {state, size, digest} = matches[0] ?? {};
  if (matches.length !== 1 || matches[0].browser_download_url !== url || state !== "uploaded" || !Number.isSafeInteger(size) ||
      size <= 0 || size > 512 * 1024 * 1024 || typeof digest !== "string" || !/^sha256:[a-f0-9]{64}$/.test(digest))
    throw Error("Missing or invalid desktop package");
  return {version, asset: {name, size, digest, url}};
}

async function* bytes(response: Response, max: number) {
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel();
    throw Error("Unexpected update response");
  }
  const reader = response.body.getReader();
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) return;
      max -= value.length;
      if (max < 0) throw Error("Oversized update response");
      yield value;
    }
  } finally { await reader.cancel(); }
}

async function archive(url: string, signal: AbortSignal) {
  let response = await fetch(url, {...options, signal});
  if (response.status === 302) {
    await response.body?.cancel();
    const cdn = new URL(response.headers.get("location") || "");
    if (cdn.username || cdn.password || !cdns.includes(cdn.origin)) throw Error("Invalid asset redirect");
    response = await fetch(cdn, {...options, signal});
  }
  return response;
}

async function save(asset: Asset, file: string, progress: Progress, signal: AbortSignal) {
  const tmp = path.join(path.dirname(file), ".cielo-" + randomUUID() + ".part");
  const hash = createHash("sha256");
  let written = 0, percent = 0;
  const stream = await fs.promises.open(tmp, "wx", 0o600);
  try {
    try {
      for await (const chunk of bytes(await archive(asset.url, signal), asset.size)) {
        signal.throwIfAborted();
        await stream.writeFile(chunk);
        hash.update(chunk);
        written += chunk.length;
        const next = Math.floor(written * 100 / asset.size);
        if (next > percent) {
          percent = next;
          progress(written, asset.size);
        }
      }
    } finally { await stream.close(); }
    if (written !== asset.size || "sha256:" + hash.digest("hex") !== asset.digest)
      throw Error("Download verification failed");
    signal.throwIfAborted();
    await publishDownload(tmp, file);
  } finally { await fs.promises.rm(tmp, {force: true}); }
}

// Keep the checked package private to the window that requested it. Neither
// the renderer nor the release JSON can supply a download URL or file path.
export class DesktopUpdates {
  private readonly stop = new AbortController();
  private asset?: Asset;
  private busy = false;
  private saving?: Promise<void>;

  constructor(private readonly assets: string, private readonly platform = process.platform,
              private readonly arch = process.arch) {}

  info() {
    const installed = fs.readFileSync(path.join(this.assets, "release.txt"), "utf8").trim();
    parts(installed);
    return {channel: "desktop", installed, target: targetFor(this.platform, this.arch).replace("-", " ")};
  }

  async check() {
    if (this.busy || this.stop.signal.aborted) throw Error("Check unavailable");
    this.busy = true;
    this.asset = undefined;
    try {
      const {installed} = this.info();
      const signal = AbortSignal.any([this.stop.signal, AbortSignal.timeout(15000)]);
      const response = await fetch(latest, {...options, signal});
      const chunks = [];
      for await (const chunk of bytes(response, 512 * 1024)) chunks.push(chunk);
      const data: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const {version, asset} = release(data, installed, targetFor(this.platform, this.arch));
      this.asset = asset;
      return asset ? {version, available: true, size: asset.size} : {version, available: false};
    } finally { this.busy = false; }
  }

  async download(win: DesktopWindow, dialog: ElectronMain["dialog"], shell: ElectronMain["shell"], progress: Progress) {
    if (!this.asset || this.busy || this.stop.signal.aborted) throw Error("No checked update");
    this.busy = true;
    try {
      const {filePath, canceled} = await dialog.showSaveDialog(win, {
        title: "Cielo KVM", defaultPath: this.asset.name, filters: [{name: "ZIP", extensions: ["zip"]}],
      });
      if (canceled || !filePath || this.stop.signal.aborted) return {cancelled: true};
      const file = path.extname(filePath) ? filePath : filePath + ".zip";
      if (path.extname(file).toLowerCase() !== ".zip" || fs.existsSync(file)) throw Error("Choose a new ZIP file");
      const signal = AbortSignal.any([this.stop.signal, AbortSignal.timeout(15 * 60 * 1000)]);
      this.saving = save(this.asset, file, progress, signal);
      await this.saving;
      if (!this.stop.signal.aborted) shell.showItemInFolder(file);
      return {};
    } finally { this.saving = undefined; this.busy = false; }
  }

  async close() {
    this.stop.abort();
    await this.saving?.catch(() => {});
  }
}
