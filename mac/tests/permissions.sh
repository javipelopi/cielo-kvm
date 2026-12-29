#!/usr/bin/env bash
# Use the same SHA-256 checked runtime as the Linux release archive.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p .cache
python3 - "$tmp" <<'PY'
from pathlib import Path
import subprocess, sys
from package import fetch
archive = fetch("Linux-x64", Path(".cache"))
subprocess.run(["unzip", "-q", archive, "-d", sys.argv[1]], check=True)
PY
# Some Ubuntu runners restrict unprivileged user namespaces. Use the
# preinstalled Chrome helper there. Leave AppArmor and Electron's sandbox on.
# https://chromium.googlesource.com/chromium/src/+/main/docs/security/apparmor-userns-restrictions.md
if [[ ${GITHUB_ACTIONS:-} == true ]]; then
    # Packaged Electron resolves the helper beside its executable, even
    # when CHROME_DEVEL_SANDBOX is set. Only use a system-installed helper.
    for helper in /opt/google/chrome/chrome-sandbox /usr/lib/chromium/chrome-sandbox; do
        if [[ -u "$helper" && -x "$helper" && $(stat -Lc %u "$helper") == 0 ]]; then
            ln -sf "$helper" "$tmp/chrome-sandbox"
            echo "Using the runner's installed Chrome sandbox."
            break
        fi
    done
fi
"$tmp/electron" --ozone-platform=headless --disable-gpu tests/permissions.cjs
