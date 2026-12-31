#!/usr/bin/env bash
# Build release archives on macOS or Linux. Run from the repository
# root with one or more targets. Publishing runs in a separate job.
set -euo pipefail
cd "$(dirname "$0")"
if (( $# == 0 )); then
    printf '%s\n' 'Usage: bash mac/release.sh TARGET [TARGET ...]' >&2
    exit 2
fi

options=()
for target in "$@"; do
    case "$target" in
        macOS-arm64|macOS-x64)
            if [[ -n "${RCODESIGN:-}" && -x "$RCODESIGN" ]]; then
                options=(--rcodesign "$RCODESIGN")
            elif [[ "$(uname -s)" != Darwin || ! -x /usr/bin/codesign ]]; then
                printf '%s\n' 'Set RCODESIGN on Linux or use a macOS runner.' >&2
                exit 2
            fi ;;
        Linux-x64|Windows-x64) ;;
        *)
            printf 'Unknown build target %s\n' "$target" >&2
            exit 2 ;;
    esac
done
for tool in go node npm python3 openssl unzip zip; do
    command -v "$tool" >/dev/null || { printf 'Required tool %s was not found\n' "$tool" >&2; exit 1; }
done

version="$(node -p "require('./package.json').version")"
if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    printf '%s\n' 'The version must contain three numeric components.' >&2
    exit 1
fi

bash ../tools/compile.sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
# package.py checks upstream SHA-256, signed bundle structure, the executable
# architecture, ZIP integrity, and each desktop and shared file before delivery.
python3 package.py ${options[@]+"${options[@]}"} "$@"
for target in "$@"; do
    archive="dist/Cielo-KVM-$version-$target.zip"
    if [[ ! -s "$archive" ]]; then
        printf 'Missing or empty release archive %s\n' "$archive" >&2
        exit 1
    fi
    printf 'Verified release archive %s\n' "$archive"
done
(cd ../updater && CIELO_ARCHIVES=../mac/dist go test ./...)
