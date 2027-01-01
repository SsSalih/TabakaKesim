#!/usr/bin/env bash
# React arayüzünü derleyip API'nin wwwroot klasörüne koyar.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root/panel-cut-frontend"
[ -d node_modules/tesseract.js ] || npm ci
npm run build
rm -rf "$root/TabakaKesim/wwwroot"
cp -r build "$root/TabakaKesim/wwwroot"
find "$root/TabakaKesim/wwwroot" -name '*.map' -delete
