#!/usr/bin/env python3
"""Build standalone desktop packages from verified Electron releases on macOS or Linux."""
import argparse
import hashlib
import json
import os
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
DESKTOP_FILES = ("package.json", "main.cjs", "agents.cjs", "agents.js", "agent-labels.js", "preload.cjs", "net.cjs", "updates.cjs", "provenance.cjs", "trusted_root.json", "desktop.js", "desktop.css", "icon.png")
ASSET_TYPES = {".html", ".css", ".js", ".svg", ".png", ".woff2"}
# macOS controls the language of its own permission prompts. Localize them
# before signing, with English fallback for other system languages.
PERMISSIONS = {
    "en": {
        "NSCameraUsageDescription": "Send video from the camera you choose to the computer connected to the KVM.",
        "NSMicrophoneUsageDescription": "Send your voice to the computer connected to the KVM.",
        "NSLocalNetworkUsageDescription": "Connect to your KVM on your private network or through Tailscale.",
    },
    "es": {
        "NSCameraUsageDescription": "Envía la cámara que elijas al equipo conectado al KVM.",
        "NSMicrophoneUsageDescription": "Envía tu voz al equipo conectado al KVM.",
        "NSLocalNetworkUsageDescription": "Conecta con tu KVM en la red privada o mediante Tailscale.",
    },
    "de": {
        "NSCameraUsageDescription": "Sende das Bild der ausgewählten Kamera an den mit dem KVM verbundenen Computer.",
        "NSMicrophoneUsageDescription": "Übertrage deine Stimme an den mit dem KVM verbundenen Computer.",
        "NSLocalNetworkUsageDescription": "Verbinde dich über dein privates Netzwerk oder Tailscale mit deinem KVM.",
    },
    "fr": {
        "NSCameraUsageDescription": "Envoyez la vidéo de la caméra de votre choix à l’ordinateur connecté au KVM.",
        "NSMicrophoneUsageDescription": "Transmettez votre voix à l’ordinateur connecté au KVM.",
        "NSLocalNetworkUsageDescription": "Connectez-vous à votre KVM sur votre réseau privé ou via Tailscale.",
    },
}


def permission_strings(descriptions):
    return "".join(f'"{key}" = "{text}";\n' for key, text in descriptions.items()).encode("utf-16")


ELECTRON = "45.8.2"
ELECTRON_TYPES_SHA256 = "a5d2e8ee8538632f00bfccca67c7d2454f2da9804352f6ac690e22c9f1db8151"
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
    return fetch_asset(filename, digest, cache)


def fetch_asset(filename, digest, cache):
    archive = cache / filename
    if not archive.exists():
        url = f"https://github.com/electron/electron/releases/download/v{ELECTRON}/{filename}"
        print("Downloading", filename, flush=True)
        with tempfile.TemporaryDirectory(dir=cache) as tmp:
            temp = Path(tmp) / filename
            with urllib.request.urlopen(url, timeout=90) as src, temp.open("wb") as dst:
                shutil.copyfileobj(src, dst)
            if sha256(temp) != digest:
                raise ValueError("The download does not match the official Electron SHA-256 checksum.")
            temp.rename(archive)
    if sha256(archive) != digest:
        raise ValueError(f"SHA-256 checksum mismatch for {archive}")
    return archive


def app_files():
    for name in DESKTOP_FILES:
        yield name, HERE / name
    yield "assets/release.txt", ASSETS / "release.txt"
    for source in sorted(ASSETS.iterdir()):
        if source.is_file() and source.suffix in ASSET_TYPES:
            yield "assets/" + source.name, source


def populate(resources, target):
    (resources / "default_app.asar").unlink()
    dest = resources / "app"
    dest.mkdir()
    (dest / "assets").mkdir()
    for name, source in app_files():
        shutil.copy2(source, dest / name)
    shutil.copytree(HERE / "node_modules" / "ws", dest / "node_modules" / "ws")
    shutil.copytree(HERE / "node_modules" / "@sigstore", dest / "node_modules" / "@sigstore")
    shutil.copytree(PROJECT / "THIRD_PARTY", dest / "THIRD_PARTY")
    go = {"Windows-x64": "windows", "Linux-x64": "linux"}.get(target, "darwin")
    arch = "arm64" if target.endswith("arm64") else "amd64"
    helper = "cielo-update.exe" if go == "windows" else "cielo-update"
    flags = "-s -w -H=windowsgui" if go == "windows" else "-s -w"
    subprocess.run(["go", "build", "-trimpath", "-buildvcs=false", "-ldflags", flags,
                    "-o", dest / helper, "."], cwd=PROJECT / "updater", check=True,
                   env={**os.environ, "CGO_ENABLED": "0", "GOOS": go, "GOARCH": arch})


def verify_client(archive, target):
    base = (NAME + ".app/Contents/Resources/app/" if target.startswith("macOS")
            else NAME + "/resources/app/")
    with zipfile.ZipFile(archive) as z:
        for name, source in app_files():
            if z.read(base + name) != source.read_bytes():
                raise ValueError(f"The packaged copy of {source.name} differs from the source file.")
        z.getinfo(base + "node_modules/ws/index.js")
        z.getinfo(base + "node_modules/@sigstore/verify/dist/index.js")
        helper = z.getinfo(base + ("cielo-update.exe" if target == "Windows-x64" else "cielo-update"))
        if target != "Windows-x64" and not (helper.external_attr >> 16) & 0o111:
            raise ValueError("The update helper lacks execute permission.")
        page = z.read(base + "assets/index.html").decode("utf-8")
        for ref in re.findall(r'<(?:script|link)\b[^>]*?\s(?:src|href)="([^"]+)"', page):
            z.getinfo(base + "assets/" + ref)
        if target.startswith("macOS"):
            info = plistlib.loads(z.read(NAME + ".app/Contents/Info.plist"))
            if info.get("CFBundleShortVersionString") != VERSION:
                raise ValueError("The macOS bundle version does not match the package version.")
            contents = NAME + ".app/Contents/"
            for lang, descriptions in PERMISSIONS.items():
                strings = z.read(contents + "Resources/" + lang + ".lproj/InfoPlist.strings")
                if strings != permission_strings(descriptions):
                    raise ValueError(f"Incorrect macOS permission messages for {lang}")
            z.getinfo(contents + "_CodeSignature/CodeResources")
            current = z.getinfo(contents + "Frameworks/Electron Framework.framework/Versions/Current")
            if not stat.S_ISLNK(current.external_attr >> 16):
                raise ValueError("The symbolic link to the current Electron Framework version is missing.")
            binary = contents + "MacOS/" + NAME
        elif target == "Windows-x64":
            binary = NAME + "/" + NAME + ".exe"
            with z.open(binary) as stream:
                header = stream.read(64)
                stream.seek(int.from_bytes(header[60:64], "little"))
                if not header.startswith(b"MZ") or stream.read(6) != bytes.fromhex("504500006486"):
                    raise ValueError("The Windows executable must be a 64-bit x86 PE file.")
        else:
            binary = NAME + "/cielo-kvm"
            with z.open(binary) as stream:
                header = stream.read(20)
                if not header.startswith(bytes.fromhex("7f454c460201")) or header[18:20] != bytes.fromhex("3e00"):
                    raise ValueError("The Linux executable must be a 64-bit x86 ELF file.")
        if target != "Windows-x64" and not (z.getinfo(binary).external_attr >> 16) & 0o111:
            raise ValueError(f"The file {binary} lacks execute permission.")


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
            CFBundleDevelopmentRegion="en",
            CFBundleLocalizations=list(PERMISSIONS),
            LSApplicationCategoryType="public.app-category.utilities",
            **PERMISSIONS["en"],
        )
        for key in ("ElectronAsarIntegrity", "NSBluetoothAlwaysUsageDescription",
                    "NSBluetoothPeripheralUsageDescription", "NSAudioCaptureUsageDescription"):
            metadata.pop(key, None)
        resources = contents / "Resources"
        for lang, descriptions in PERMISSIONS.items():
            localized = resources / (lang + ".lproj")
            localized.mkdir(exist_ok=True)
            (localized / "InfoPlist.strings").write_bytes(permission_strings(descriptions))
        (resources / "electron.icns").unlink()
        shutil.copy2(HERE / "icon.icns", resources / "cielo.icns")
        for license_file in ("LICENSE", "LICENSES.chromium.html"):
            shutil.copy2(bundle.parent / license_file, resources / license_file)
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
                raise ValueError(f"Broken symbolic link at {item}")
            continue
        if not item.is_file():
            continue
        with item.open("rb") as stream:
            header = stream.read(8)
        if header[:4] == bytes.fromhex("cffaedfe"):
            if int.from_bytes(header[4:], "little") != cpu:
                raise ValueError(f"Unexpected CPU architecture in {item.name}")
            binaries.append(item)
    if bundle / "Contents" / "MacOS" / NAME not in binaries:
        raise ValueError("The Cielo KVM executable is missing.")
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
    populate(root / "Contents" / "Resources", target)
    bundle = rewrite_bundle(root, BUNDLE, main=True)
    order = signing_order(bundle, target)
    if signer:
        subprocess.run([signer, "sign", bundle], check=True)
        info = subprocess.check_output([signer, "print-signature-info", bundle / "Contents" / "MacOS" / NAME],
                                       text=True)
        if "ADHOC" not in info or BUNDLE not in info or "sha256" not in info:
            raise ValueError("Could not confirm the ad hoc signature.")
    elif sys.platform == "darwin":
        for item in order:
            subprocess.run(["/usr/bin/codesign", "--force", "--sign", "-", "--timestamp=none", item],
                           check=True)
        subprocess.run(["/usr/bin/codesign", "--verify", "--deep", "--strict", "--verbose=2", bundle],
                       check=True)
    else:
        raise ValueError("Building macOS packages on Linux requires --rcodesign.")
    return bundle


def build(target, cache, output, signer):
    archive = fetch(target, cache)
    print("Building", NAME, VERSION, target, flush=True)
    with tempfile.TemporaryDirectory(dir=output) as temp:
        folder = Path(temp) / "Cielo KVM"
        folder.mkdir()
        subprocess.run(["unzip", "-q", archive, "-d", folder], check=True)
        if target.startswith("macOS"):
            top = macos(folder, signer, target)
        else:
            populate(folder / "resources", target)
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
    parser.add_argument("--rcodesign", type=Path, help="Path to rcodesign for ad hoc signing of macOS bundles on Linux.")
    args = parser.parse_args()
    lock = json.loads((HERE / "package-lock.json").read_text())
    if lock["version"] != VERSION or lock["packages"][""]["version"] != VERSION:
        parser.error("The versions in package-lock.json and package.json must match.")
    cache, output = args.cache.resolve(), args.output.resolve()
    cache.mkdir(parents=True, exist_ok=True)
    output.mkdir(parents=True, exist_ok=True)
    if not (HERE / "node_modules" / "ws" / "package.json").is_file():
        parser.error("Run npm ci --ignore-scripts in this directory.")
    for target in args.targets:
        build(target, cache, output, args.rcodesign.resolve() if args.rcodesign else None)


if __name__ == "__main__":
    main()
