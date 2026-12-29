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
restriction=/proc/sys/kernel/apparmor_restrict_unprivileged_userns
helper=/opt/google/chrome/chrome-sandbox
if [[ ${GITHUB_ACTIONS:-} == true && -r "$restriction" && -u "$helper" && -x "$helper" ]]; then
    if [[ $(<"$restriction") == 1 && $(stat -Lc %u "$helper") == 0 ]]; then
        export CHROME_DEVEL_SANDBOX="$helper"
    fi
fi
"$tmp/electron" --ozone-platform=headless --disable-gpu tests/permissions.cjs
