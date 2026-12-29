#!/usr/bin/env python3
"""Build standalone desktop packages from verified Electron releases on macOS or Linux."""
import argparse
import hashlib
import json
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys
import tempfile
import urllib.request

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parent
NAME = "Cielo KVM"
BUNDLE = "dev.cielo.kvm.next"
VERSION = json.loads((HERE / "package.json").read_text())["version"]
ELECTRON = "45.8.2"
# electron/electron, releases/download/v45.8.2/SHASUMS256.txt
ARCHIVES = {
    "macOS-arm64": ("darwin-arm64", "4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e"),
    "macOS-x64": ("darwin-x64", "5f24b6b10fdc4c40ca1ff4927cc4f7f29a3743f63230a4970d10c282f5b8ab2f"),
    "Linux-x64": ("linux-x64", "fac4e412c83c71d4fe78c098aba46486db84e76e7511bce28dfe914ee2c737a3"),
    "Windows-x64": ("win32-x64", "995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3"),
}


def sha256(file):
    digest = hashlib.sha256()
    with file.open("rb") as f:
        for part in iter(lambda: f.read(1024 * 1024), b""):
            digest.update(part)
    return digest.hexdigest()


def fetch(target, cache):
    binary, digest = ARCHIVES[target]
    filename = f"electron-v{ELECTRON}-{binary}.zip"
    archive = cache / filename
    if not archive.exists():
        url = f"https://github.com/electron/electron/releases/download/v{ELECTRON}/{filename}"
        print("Descargando", filename, flush=True)
        with tempfile.TemporaryDirectory(dir=cache) as tmp:
            temp = Path(tmp) / filename
            with urllib.request.urlopen(url, timeout=90) as src, temp.open("wb") as dst:
                shutil.copyfileobj(src, dst)
            if sha256(temp) != digest:
                raise ValueError("La descarga no coincide con el SHA-256 oficial de Electron.")
            temp.rename(archive)
    if sha256(archive) != digest:
        raise ValueError(f"SHA-256 incorrecto en {archive}")
    return archive


def populate(resources):
    (resources / "default_app.asar").unlink()
    dest = resources / "app"
    dest.mkdir()
    for file in ("package.json", "main.cjs", "preload.cjs", "net.cjs", "desktop.js", "desktop.css", "icon.png"):
        shutil.copy2(HERE / file, dest / file)
    shutil.copytree(HERE / "node_modules" / "ws", dest / "node_modules" / "ws")
    shutil.copytree(PROJECT / "THIRD_PARTY", dest / "THIRD_PARTY")
    assets = dest / "assets"
    assets.mkdir()
    for f in (PROJECT / "app" / "src" / "main" / "assets").iterdir():
        if f.is_file() and f.suffix in {".html", ".css", ".js", ".svg", ".png", ".woff2"}:
            shutil.copy2(f, assets / f.name)


def rewrite_bundle(bundle, identifier, main=False):
    contents = bundle / "Contents"
    info = contents / "Info.plist"
    metadata = plistlib.loads(info.read_bytes())
    original = bundle.stem
    name = original.replace("Electron", NAME, 1)
    binary = contents / "MacOS" / original
    binary.rename(binary.with_name(name))
    metadata.update(CFBundleIdentifier=identifier, CFBundleName=name, CFBundleDisplayName=name,
                    CFBundleExecutable=name, CFBundleVersion=VERSION, CFBundleShortVersionString=VERSION)
    if main:
        metadata.update(
            CFBundleIconFile="cielo.icns",
            LSApplicationCategoryType="public.app-category.utilities",
            NSCameraUsageDescription="Envía la cámara que elijas al equipo conectado al KVM.",
            NSMicrophoneUsageDescription="Envía tu voz al equipo conectado al KVM.",
            NSLocalNetworkUsageDescription="Conecta con tu KVM en la red privada o mediante Tailscale.",
        )
        for key in ("ElectronAsarIntegrity", "NSBluetoothAlwaysUsageDescription",
                    "NSBluetoothPeripheralUsageDescription", "NSAudioCaptureUsageDescription"):
            metadata.pop(key, None)
        resources = contents / "Resources"
        (resources / "electron.icns").unlink()
        shutil.copy2(HERE / "icon.icns", resources / "cielo.icns")
        for license_file in ("LICENSE", "LICENSES.chromium.html"):
            shutil.copy2(bundle.parent / license_file, resources / license_file)
        populate(resources)
    info.write_bytes(plistlib.dumps(metadata))
    new_path = bundle.with_name(name + ".app")
    bundle.rename(new_path)
    return new_path


def macos(folder, signer):
    root = folder / "Electron.app"
    for helper in sorted((root / "Contents" / "Frameworks").glob("Electron Helper*.app")):
        kind = helper.stem.removeprefix("Electron Helper").strip(" ()").lower()
        rewrite_bundle(helper, BUNDLE + ".helper" + ("." + kind if kind else ""))
    bundle = rewrite_bundle(root, BUNDLE, main=True)
    for link in bundle.rglob("*"):
        if link.is_symlink() and not link.exists():
            raise ValueError(f"Enlace roto en {link}")
    if signer:
        subprocess.run([signer, "sign", bundle], check=True)
        info = subprocess.check_output([signer, "print-signature-info", bundle / "Contents" / "MacOS" / NAME],
                                       text=True)
        if "ADHOC" not in info or BUNDLE not in info or "sha256" not in info:
            raise ValueError("No se pudo confirmar la firma ad hoc.")
    elif sys.platform == "darwin":
        subprocess.run(["codesign", "--force", "--deep", "--sign", "-", bundle], check=True)
        subprocess.run(["codesign", "--verify", "--deep", "--strict", bundle], check=True)
    else:
        raise ValueError("La compilación de macOS en Linux requiere --rcodesign.")
    return bundle


def build(target, cache, output, signer):
    archive = fetch(target, cache)
    print("Preparando", target, flush=True)
    with tempfile.TemporaryDirectory(dir=output) as temp:
        folder = Path(temp) / "Cielo KVM"
        folder.mkdir()
        subprocess.run(["unzip", "-q", archive, "-d", folder], check=True)
        if target.startswith("macOS"):
            top = macos(folder, signer)
        else:
            populate(folder / "resources")
            windows = target.startswith("Windows")
            old, new = ("electron.exe", NAME + ".exe") if windows else ("electron", "cielo-kvm")
            (folder / old).rename(folder / new)
            top = folder
        name = "Cielo-KVM-" + target + ".zip"
        result = Path(temp) / name
        subprocess.run(["zip", "-qry", "-1", result, top.name], cwd=top.parent, check=True)
        subprocess.run(["unzip", "-tqq", result], check=True)
        result.replace(output / name)
        print(sha256(output / name), name, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("targets", nargs="+", choices=ARCHIVES.keys())
    parser.add_argument("--cache", type=Path, default=HERE / ".cache")
    parser.add_argument("--output", type=Path, default=HERE / "dist")
    parser.add_argument("--rcodesign", type=Path, help="Firma ad hoc para macOS desde Linux.")
    args = parser.parse_args()
    cache, output = args.cache.resolve(), args.output.resolve()
    cache.mkdir(parents=True, exist_ok=True)
    output.mkdir(parents=True, exist_ok=True)
    if not (HERE / "node_modules" / "ws" / "package.json").is_file():
        parser.error("Ejecuta npm ci --ignore-scripts en esta carpeta.")
    for target in args.targets:
        build(target, cache, output, args.rcodesign.resolve() if args.rcodesign else None)


if __name__ == "__main__":
    main()
