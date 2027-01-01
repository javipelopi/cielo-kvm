// Public GitHub traffic uses Node's HTTPS client with standard certificate
// checks. It never passes through a KVM connection or a browser session.
import {createHash, randomUUID} from "node:crypto";
import fs = require("node:fs");
import path = require("node:path");
import {spawn} from "node:child_process";
const provenance: {verifyProvenance(proof: unknown, name: string, digest: string): void} = require("./provenance.cjs");

const repository = "javipelopi/cielo-kvm";
const latest = "https://api.github.com/repos/" + repository + "/releases/latest";
const cdns = ["https://release-assets.githubusercontent.com", "https://objects.githubusercontent.com"];
const options = {redirect: "manual", credentials: "omit", headers: {"User-Agent": "Cielo-KVM"}} as const;
type Asset = {version: string; name: string; size: number; digest: string; url: string};
type Progress = (written: number, total: number) => void;

export class UpdateVerificationError extends Error {}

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
  return {version, asset: {version, name, size, digest: digest.slice(7), url}};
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

async function readDocument(response: Response) {
  const chunks = [];
  for await (const chunk of bytes(response, 512 * 1024)) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function save(asset: Asset, file: string, progress: Progress, signal: AbortSignal) {
  const proof = new URL("updates.sigstore.json", asset.url);
  const bundle = await readDocument(await archive(proof.href, signal));
  try {
    provenance.verifyProvenance(JSON.parse(bundle), asset.name, asset.digest);
  } catch (cause) {
    throw new UpdateVerificationError("Release verification failed", {cause});
  }
  const hash = createHash("sha256");
  let written = 0, percent = 0;
  const stream = await fs.promises.open(file, "wx", 0o600);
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
  if (written !== asset.size || hash.digest("hex") !== asset.digest)
    throw new UpdateVerificationError("Download verification failed");
}

// Only our packaged executable in its own folder can be replaced. Hold no
// handles in that folder while the helper is moving it on Windows.
function parentFolder(assets: string, platform: string, exe: string) {
  const mac = platform === "darwin";
  const root = path.resolve(assets, mac ? "../../../.." : "../../..");
  const binary = mac ? "Contents/MacOS/Cielo KVM" : platform === "win32" ? "Cielo KVM.exe" : "cielo-kvm";
  if (path.basename(root) !== (mac ? "Cielo KVM.app" : "Cielo KVM") ||
      path.join(root, binary) !== exe || fs.lstatSync(root).isSymbolicLink() ||
      path.join(root, mac ? "Contents/Resources" : "resources", "app/assets") !== assets)
    throw Error("Expected a packaged app");
  return path.dirname(root);
}

// READY means the *installed* helper independently checked and unpacked the
// package. Only an explicit INSTALL followed by parent exit permits the swap.
async function prepare(helper: string, asset: Asset, signal: AbortSignal, canQuit: () => boolean) {
  signal.throwIfAborted();
  const child = spawn(helper, [String(process.pid), asset.digest, asset.version], {
    cwd: path.dirname(helper), windowsHide: true, detached: true, stdio: ["pipe", "pipe", "ignore"],
  });
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(180000)]);
  const stop = () => child.kill();
  timeout.addEventListener("abort", stop, {once:true});
  try {
    await new Promise<void>((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", () => reject(Error("Update helper stopped")));
      child.stdin.once("error", reject);
      child.stdout.once("error", reject);
      let line = "";
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => {
        line += chunk;
        if (line.length < 6) return;
        if (line !== "READY\n" || timeout.aborted || !canQuit()) return reject(Error("Cannot restart"));
        // Once committed, closing the window must no longer cancel the helper.
        timeout.removeEventListener("abort", stop);
        child.stdin.end("INSTALL\n", resolve);
      });
    });
    child.stdout.destroy();
    child.unref();
  } catch (err) {
    child.kill();
    throw err;
  } finally { timeout.removeEventListener("abort", stop); }
}

// Keep the checked package private to the window that requested it. Neither
// the renderer nor the release JSON can supply a download URL or file path.
export class DesktopUpdates {
  private readonly stop = new AbortController();
  private asset?: Asset;
  private busy = false;
  private saving?: Promise<void>;
  private static installing = false;

  constructor(private readonly assets: string, private readonly platform = process.platform,
              private readonly arch = process.arch, private readonly exe = process.execPath) {}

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
      const {version, asset} = release(JSON.parse(await readDocument(response)), installed, targetFor(this.platform, this.arch));
      this.asset = asset;
      return asset ? {version, available: true, size: asset.size} : {version, available: false};
    } finally { this.busy = false; }
  }

  async install(progress: Progress, canQuit: () => boolean) {
    if (!this.asset || this.busy || this.stop.signal.aborted) throw Error("No checked update");
    if (DesktopUpdates.installing || !canQuit()) throw Error("Busy");
    DesktopUpdates.installing = this.busy = true;
    try {
      this.saving = this.stage(this.asset, progress, canQuit);
      await this.saving;
      this.asset = undefined;
      return {};
    } catch (err) {
      DesktopUpdates.installing = this.busy = false;
      throw err;
    } finally { this.saving = undefined; }
  }

  private async stage(asset: Asset, progress: Progress, canQuit: () => boolean) {
    const parent = parentFolder(this.assets, this.platform, this.exe);
    const dir = path.join(parent, ".cielo-update-" + randomUUID());
    const name = this.platform === "win32" ? "cielo-update.exe" : "cielo-update";
    const helper = path.join(dir, name);
    const signal = AbortSignal.any([this.stop.signal, AbortSignal.timeout(15 * 60 * 1000)]);
    await fs.promises.mkdir(dir, {mode: 0o700});
    try {
      await fs.promises.copyFile(path.join(path.dirname(this.assets), name), helper, fs.constants.COPYFILE_EXCL);
      if (this.platform !== "win32") await fs.promises.chmod(helper, 0o700);
      await save(asset, path.join(dir, "update.zip"), progress, signal);
      await prepare(helper, asset, signal, canQuit);
    } catch (err) {
      await fs.promises.rm(dir, {recursive:true, force:true, maxRetries:5});
      throw err;
    }
  }

  // The helper waits for the new renderer and Rust core before accepting it.
  async confirmStartup(args: string[]) {
    const match = args.map(arg => /^--cielo-update=([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/.exec(arg)).find(Boolean);
    if (!match) return;
    const parent = parentFolder(this.assets, this.platform, this.exe);
    const work = path.join(parent, ".cielo-update-" + match[1]);
    if (!(await fs.promises.lstat(work)).isDirectory()) throw Error("Invalid update folder");
    await fs.promises.writeFile(path.join(work, "started"), this.info().installed, {flag:"wx", mode:0o600});
  }

  async close() {
    this.stop.abort();
    await this.saving?.catch(() => {});
  }
}
