#!/usr/bin/env python3
"""Build standalone desktop packages from verified Electron releases on macOS or Linux."""
import argparse
import hashlib
import json
from pathlib import Path
import plistlib
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import urllib.request
import zipfile

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parent
NAME = "Cielo KVM"
BUNDLE = "dev.cielo.kvm.next"
VERSION = json.loads((HERE / "package.json").read_text())["version"]
ASSETS = PROJECT / "app" / "src" / "main" / "assets"
DESKTOP_FILES = ("package.json", "main.cjs", "preload.cjs", "net.cjs", "desktop.js", "desktop.css", "icon.png")
ASSET_TYPES = {".html", ".css", ".js", ".svg", ".png", ".woff2"}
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


def app_files():
    for name in DESKTOP_FILES:
        yield name, HERE / name
    for source in sorted(ASSETS.iterdir()):
        if source.is_file() and source.suffix in ASSET_TYPES:
            yield "assets/" + source.name, source


def populate(resources):
    (resources / "default_app.asar").unlink()
    dest = resources / "app"
    dest.mkdir()
    (dest / "assets").mkdir()
    for name, source in app_files():
        shutil.copy2(source, dest / name)
    shutil.copytree(HERE / "node_modules" / "ws", dest / "node_modules" / "ws")
    shutil.copytree(PROJECT / "THIRD_PARTY", dest / "THIRD_PARTY")


def verify_client(archive, target):
    base = (NAME + ".app/Contents/Resources/app/" if target.startswith("macOS")
            else NAME + "/resources/app/")
    with zipfile.ZipFile(archive) as z:
        for name, source in app_files():
            if z.read(base + name) != source.read_bytes():
                raise ValueError(f"El archivo empaquetado no coincide con {source.name}")
        z.getinfo(base + "node_modules/ws/index.js")
        page = z.read(base + "assets/index.html").decode("utf-8")
        for ref in re.findall(r'<(?:script|link)\b[^>]*?\s(?:src|href)="([^"]+)"', page):
            z.getinfo(base + "assets/" + ref)
        if target.startswith("macOS"):
            info = plistlib.loads(z.read(NAME + ".app/Contents/Info.plist"))
            if info.get("CFBundleShortVersionString") != VERSION:
                raise ValueError("La versión del paquete de macOS es incorrecta.")
            contents = NAME + ".app/Contents/"
            z.getinfo(contents + "_CodeSignature/CodeResources")
            current = z.getinfo(contents + "Frameworks/Electron Framework.framework/Versions/Current")
            if not stat.S_ISLNK(current.external_attr >> 16):
                raise ValueError("Falta el enlace a la versión activa de Electron Framework.")
            binary = contents + "MacOS/" + NAME
        elif target == "Windows-x64":
            binary = NAME + "/" + NAME + ".exe"
            with z.open(binary) as stream:
                header = stream.read(64)
                stream.seek(int.from_bytes(header[60:64], "little"))
                if not header.startswith(b"MZ") or stream.read(6) != bytes.fromhex("504500006486"):
                    raise ValueError("El ejecutable de Windows debe ser PE x64.")
        else:
            binary = NAME + "/cielo-kvm"
            with z.open(binary) as stream:
                header = stream.read(20)
                if not header.startswith(bytes.fromhex("7f454c460201")) or header[18:20] != bytes.fromhex("3e00"):
                    raise ValueError("El ejecutable de Linux debe ser ELF x64.")
        if target != "Windows-x64" and not (z.getinfo(binary).external_attr >> 16) & 0o111:
            raise ValueError(f"Falta el permiso de ejecución en {binary}.")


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


def signing_order(bundle, target):
    # The two pinned Electron archives contain thin, little-endian Mach-O
    # binaries. Check CPU types without ever executing the other architecture.
    cpu = {"macOS-arm64": 0x0100000C, "macOS-x64": 0x01000007}[target]
    framework_dir = bundle / "Contents" / "Frameworks"
    binaries = []
    for item in sorted(bundle.rglob("*")):
        if item.is_symlink():
            if not item.exists():
                raise ValueError(f"Enlace roto en {item}")
            continue
        if not item.is_file():
            continue
        with item.open("rb") as stream:
            header = stream.read(8)
        if header[:4] == bytes.fromhex("cffaedfe"):
            if int.from_bytes(header[4:], "little") != cpu:
                raise ValueError(f"Arquitectura incorrecta en {item.name}")
            binaries.append(item)
    if bundle / "Contents" / "MacOS" / NAME not in binaries:
        raise ValueError("Falta el ejecutable de Cielo KVM.")
    # codesign signs the main executable of an app or framework when signing
    # its bundle. Sign loose helpers and libraries before their containers.
    loose = [item for item in binaries if item.parent.name != "MacOS"
             and item.parent.parent.name != "Versions"]
    return [*loose, *sorted(framework_dir.glob("*.framework")),
            *sorted(framework_dir.glob("*.app")), bundle]


def macos(folder, signer, target):
    root = folder / "Electron.app"
    for helper in sorted((root / "Contents" / "Frameworks").glob("Electron Helper*.app")):
        kind = helper.stem.removeprefix("Electron Helper").strip(" ()").lower()
        rewrite_bundle(helper, BUNDLE + ".helper" + ("." + kind if kind else ""))
    bundle = rewrite_bundle(root, BUNDLE, main=True)
    order = signing_order(bundle, target)
    if signer:
        subprocess.run([signer, "sign", bundle], check=True)
        info = subprocess.check_output([signer, "print-signature-info", bundle / "Contents" / "MacOS" / NAME],
                                       text=True)
        if "ADHOC" not in info or BUNDLE not in info or "sha256" not in info:
            raise ValueError("No se pudo confirmar la firma ad hoc.")
    elif sys.platform == "darwin":
        for item in order:
            subprocess.run(["/usr/bin/codesign", "--force", "--sign", "-", "--timestamp=none", item],
                           check=True)
        subprocess.run(["/usr/bin/codesign", "--verify", "--deep", "--strict", "--verbose=2", bundle],
                       check=True)
    else:
        raise ValueError("La compilación de macOS en Linux requiere --rcodesign.")
    return bundle


def build(target, cache, output, signer):
    archive = fetch(target, cache)
    print("Preparando", NAME, VERSION, target, flush=True)
    with tempfile.TemporaryDirectory(dir=output) as temp:
        folder = Path(temp) / "Cielo KVM"
        folder.mkdir()
        subprocess.run(["unzip", "-q", archive, "-d", folder], check=True)
        if target.startswith("macOS"):
            top = macos(folder, signer, target)
        else:
            populate(folder / "resources")
            windows = target.startswith("Windows")
            old, new = ("electron.exe", NAME + ".exe") if windows else ("electron", "cielo-kvm")
            (folder / old).rename(folder / new)
            top = folder
        name = f"Cielo-KVM-{VERSION}-{target}.zip"
        result = Path(temp) / name
        subprocess.run(["zip", "-qry", "-1", result, top.name], cwd=top.parent, check=True)
        subprocess.run(["unzip", "-tqq", result], check=True)
        verify_client(result, target)
        result.replace(output / name)
        print(sha256(output / name), name, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("targets", nargs="+", choices=ARCHIVES.keys())
    parser.add_argument("--cache", type=Path, default=HERE / ".cache")
    parser.add_argument("--output", type=Path, default=HERE / "dist")
    parser.add_argument("--rcodesign", type=Path, help="Firma ad hoc para macOS desde Linux.")
    args = parser.parse_args()
    lock = json.loads((HERE / "package-lock.json").read_text())
    if lock["version"] != VERSION or lock["packages"][""]["version"] != VERSION:
        parser.error("La versión de package-lock.json debe coincidir con package.json.")
    cache, output = args.cache.resolve(), args.output.resolve()
    cache.mkdir(parents=True, exist_ok=True)
    output.mkdir(parents=True, exist_ok=True)
    if not (HERE / "node_modules" / "ws" / "package.json").is_file():
        parser.error("Ejecuta npm ci --ignore-scripts en esta carpeta.")
    for target in args.targets:
        build(target, cache, output, args.rcodesign.resolve() if args.rcodesign else None)


if __name__ == "__main__":
    main()
