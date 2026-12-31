#!/usr/bin/env bash
# Common entry point for clean Android, desktop, and test checkouts.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ! -f node_modules/typescript/bin/tsc || ! -d node_modules/@types/node || \
      ! -d node_modules/tesseract.js-core || ! -d node_modules/@tesseract.js-data/eng ]]; then
    npm ci --ignore-scripts --no-audit --no-fund
fi
if ! rustup target list --installed | grep -Fxq wasm32-unknown-unknown; then
    rustup target add wasm32-unknown-unknown
fi
npm run build
