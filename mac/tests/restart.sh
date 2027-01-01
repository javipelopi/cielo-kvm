#!/usr/bin/env bash
# Run under Xvfb on the Linux runner with a disposable, isolated profile.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
cleanup() {
    # The replacement runs independently. Stop only the app launched from
    # this test's private installation before removing its live profile.
    local exe="$work/Cielo KVM/cielo-kvm" pid
    while read -r pid; do
        if [[ /proc/$pid/exe -ef "$exe" ]]; then
            kill -TERM "$pid" 2>/dev/null || true
            for i in {1..100}; do
                [[ /proc/$pid/exe -ef "$exe" ]] || break
                sleep .1
            done
        fi
    done < <(pgrep -f -- '--cielo-(update=|rollback)' || true)
    cd /
    # Chromium child processes can finish writes just after the app exits.
    node -e 'require("node:fs").rmSync(process.argv[1], {recursive:true, force:true, maxRetries:10})' "$work"
}
trap cleanup EXIT
python3 package.py --output "$work" Linux-x64
cp tests/restart.cjs "$work/"
cp tests/fixtures/updates-0.12.0.sigstore.json "$work/"
cd "$work"
unzip -q Cielo-KVM-*-Linux-x64.zip
app="Cielo KVM/resources/app"
version=$(cat "$app/assets/release.txt")
# Simulate an older installation. The ZIP and its replacement app are untouched.
echo 0.0.1 > "$app/assets/release.txt"
node -e 'const fs=require("node:fs"), p=process.argv[1], pkg=JSON.parse(fs.readFileSync(p)); pkg.version="0.0.1"; fs.writeFileSync(p,JSON.stringify(pkg))' "$app/package.json"
printf '\nrequire("../../../restart.cjs");\n' >> "$app/main.cjs"
export HOME="$work/profile"
export XDG_CONFIG_HOME="$HOME/.config" XDG_CACHE_HOME="$HOME/.cache"
mkdir -p "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME"
export TEST_RELEASE="$version"
timeout 120 "./Cielo KVM/cielo-kvm" --disable-gpu
# The detached helper and real replacement process run after the old app exits.
for i in {1..90}; do
    for dir in .cielo-update-*; do
        if [[ -f "$dir/complete" && "$(cat "$dir/complete")" == "$version" ]]; then
            [[ "$(cat "$dir/started")" == "$version" ]]
            [[ "$(cat "$app/assets/release.txt")" == "$version" ]]
            [[ "$(cat "$dir/previous/resources/app/assets/release.txt")" == "0.0.1" ]]
            echo "OK · Update and restart launched Cielo $version and loaded its renderer and Rust core"
            exit 0
        fi
    done
    sleep 1
done
echo "The replacement app did not acknowledge startup" >&2
exit 1
