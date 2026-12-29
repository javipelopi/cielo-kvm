#!/usr/bin/env bash
# Release entry point for macos-latest and ubuntu-latest. Invoke from the repo
# root with one or more targets. Does not publish artifacts or modify Git state.
set -euo pipefail
cd "$(dirname "$0")"
if (( $# == 0 )); then
    printf '%s\n' 'Uso: bash mac/release.sh macOS-arm64 macOS-x64 | Linux-x64 Windows-x64' >&2
    exit 2
fi

options=()
for target in "$@"; do
    case "$target" in
        macOS-arm64|macOS-x64)
            if [[ -n "${RCODESIGN:-}" && -x "$RCODESIGN" ]]; then
                options=(--rcodesign "$RCODESIGN")
            elif [[ "$(uname -s)" != Darwin || ! -x /usr/bin/codesign ]]; then
                printf '%s\n' 'Configura RCODESIGN en Linux o utiliza un runner de macOS.' >&2
                exit 2
            fi ;;
        Linux-x64|Windows-x64) ;;
        *)
            printf 'Destino desconocido: %s\n' "$target" >&2
            exit 2 ;;
    esac
done
for tool in node npm python3 openssl unzip zip; do
    command -v "$tool" >/dev/null || { printf 'No se encuentra %s\n' "$tool" >&2; exit 1; }
done

version="$(node -p "require('./package.json').version")"
if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    printf '%s\n' 'La versión debe tener tres componentes numéricos.' >&2
    exit 1
fi

npm ci --ignore-scripts --no-audit --no-fund
npm test
# package.py checks upstream SHA-256, signed bundle structure, the executable
# architecture, ZIP integrity, and each desktop and shared file before delivery.
python3 package.py ${options[@]+"${options[@]}"} "$@"
for target in "$@"; do
    archive="dist/Cielo-KVM-$version-$target.zip"
    if [[ ! -s "$archive" ]]; then
        printf 'No se ha creado %s\n' "$archive" >&2
        exit 1
    fi
    printf 'Paquete verificado: %s\n' "$archive"
done
