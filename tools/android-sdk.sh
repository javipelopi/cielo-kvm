#!/usr/bin/env bash
# Identical tools for offline signing and the Linux release runner.
set -euo pipefail
dest="${1:?Provide an empty SDK folder}"
mkdir -p "$dest/build-tools" "$dest/platforms"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
for file in platform-36_r02.zip build-tools_r36_linux.zip; do
    curl --proto '=https' --proto-redir '=https' --retry 3 -fsSL "https://dl.google.com/android/repository/$file" -o "$file"
done
sha256sum -c <<'SUMS'
37607369a28c5b640b3a7998868d45898ebcb777565a0e85f9acf36f29631d2e  platform-36_r02.zip
5d9ac77fb6ff43d9da518a337b4fcf8f9097113df531d99ccefe80ef7ce8250b  build-tools_r36_linux.zip
SUMS
unzip -q platform-36_r02.zip android-36/android.jar
unzip -q build-tools_r36_linux.zip
mv android-36 "$dest/platforms/"
mv android-16 "$dest/build-tools/36.0.0"
test -x "$dest/build-tools/36.0.0/apksigner"
test -r "$dest/platforms/android-36/android.jar"
