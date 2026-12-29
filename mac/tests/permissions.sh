#!/usr/bin/env bash
# Launch the same SHA-256 checked Electron runtime as the matching desktop package.
set -euo pipefail
cd "$(dirname "$0")/.."
PYTHON=python3
if [[ ${RUNNER_OS:-} == Windows || ${OS:-} == Windows_NT ]]; then PYTHON=python; fi
"$PYTHON" - <<'PY'
from pathlib import Path
import platform, subprocess, sys, tempfile, zipfile
from package import fetch
target = {("Darwin","arm64"):"macOS-arm64", ("Darwin","x86_64"):"macOS-x64",
          ("Linux","x86_64"):"Linux-x64", ("Windows","amd64"):"Windows-x64",
          ("Windows","x86_64"):"Windows-x64"}[(platform.system(),platform.machine().lower())]
cache = Path(".cache")
cache.mkdir(exist_ok=True)
archive = fetch(target, cache)
with tempfile.TemporaryDirectory() as work:
    root = Path(work)
    if sys.platform == "darwin":
        subprocess.run(["ditto", "-x", "-k", archive, root], check=True)
        launch = [root/"Electron.app/Contents/MacOS/Electron"]
    elif sys.platform == "win32":
        with zipfile.ZipFile(archive) as package:
            package.extractall(root)
        launch = [root/"electron.exe", "--disable-gpu"]
    else:
        subprocess.run(["unzip", "-q", archive, "-d", root], check=True)
        launch = [root/"electron", "--ozone-platform=headless", "--disable-gpu"]
    subprocess.run([*launch, "tests/permissions.cjs"], check=True, timeout=90)
PY
