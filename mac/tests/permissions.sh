#!/usr/bin/env bash
# Exercise the pinned release runtime's permission paths with local test windows.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 - <<'PY'
from pathlib import Path
import platform, subprocess, sys, tempfile
from package import ELECTRON, ELECTRON_TYPES_SHA256, fetch, fetch_asset
target = {("Darwin","arm64"):"macOS-arm64", ("Darwin","x86_64"):"macOS-x64",
          ("Linux","x86_64"):"Linux-x64"}[(platform.system(),platform.machine().lower())]
cache = Path(".cache")
cache.mkdir(exist_ok=True)
types = cache / ELECTRON
types.mkdir(exist_ok=True)
definitions = fetch_asset("electron.d.ts", ELECTRON_TYPES_SHA256, types)
subprocess.run(["node", "../node_modules/typescript/bin/tsc", "--noEmit", "--strict",
                "--skipLibCheck", "--target", "ES2022", "--module", "commonjs",
                definitions, "../desktop/contracts.d.ts", "../desktop/runtime.d.ts",
                "tests/electron-api.ts"], check=True)
archive = fetch(target, cache)
with tempfile.TemporaryDirectory() as work:
    root = Path(work)
    if sys.platform == "darwin":
        subprocess.run(["ditto", "-x", "-k", archive, root], check=True)
        launch = [root/"Electron.app/Contents/MacOS/Electron"]
    else:
        subprocess.run(["unzip", "-q", archive, "-d", root], check=True)
        launch = [root/"electron", "--ozone-platform=headless", "--disable-gpu"]
    result = subprocess.run([*launch, "tests/permissions.cjs"], timeout=90,
                            text=True, stdout=subprocess.PIPE, check=True)
    print(result.stdout, end="")
    if "OK · Electron MCP" not in result.stdout:
        raise RuntimeError("The Electron test did not reach its final assertion")
PY
