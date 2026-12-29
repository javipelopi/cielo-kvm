#!/usr/bin/env bash
# Use the same SHA-256 checked Electron runtime as the matching desktop package.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p .cache
python3 - "$tmp" <<'PY'
from pathlib import Path
import platform, subprocess, sys
from package import fetch
target = {("Darwin","arm64"):"macOS-arm64", ("Darwin","x86_64"):"macOS-x64",
          ("Linux","x86_64"):"Linux-x64"}[(platform.system(),platform.machine())]
archive = fetch(target, Path(".cache"))
unpack = ["ditto","-x","-k"] if sys.platform=="darwin" else ["unzip","-q"]
subprocess.run([*unpack,str(archive),sys.argv[1]], check=True)
PY
if [[ "$(uname -s)" == Darwin ]]; then
    "$tmp/Electron.app/Contents/MacOS/Electron" tests/permissions.cjs
else
    "$tmp/electron" --ozone-platform=headless --disable-gpu tests/permissions.cjs
fi
