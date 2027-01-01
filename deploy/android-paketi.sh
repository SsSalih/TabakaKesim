#!/usr/bin/env bash
# Android uygulamasını imzalar ve sitedeki indirme klasörüne koyar.
# Kullanım: HOST=kullanici@sunucu ADRES=http://sunucu:4300 SURUM=1 bash deploy/android-paketi.sh
# SURUM her yayında artmalı. İmza anahtarı ~/kesimci-imza içindedir, hep aynı kalmalı.
set -euo pipefail
: "${HOST:?HOST=kullanici@sunucu ver}" "${ADRES:?ADRES=http://sunucu:4300 ver}" "${SURUM:?SURUM=1 ver}"
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
IMZA="$HOME/kesimci-imza/imza.p12" IMZA_SIFRE_DOSYASI="$HOME/kesimci-imza/sifre.txt" bash "$root/android/derle.sh" "$tmp/Kesimci.apk"
ssh "$HOST" 'mkdir -p ~/tabakakesim/indir && cat > ~/tabakakesim/indir/apk.tmp && mv ~/tabakakesim/indir/apk.tmp ~/tabakakesim/indir/Kesimci.apk' < "$tmp/Kesimci.apk"
echo "Yüklendi: /indir/Kesimci.apk"
