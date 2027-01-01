#!/usr/bin/env bash
# Android uygulamasını imzalar ve sitedeki indirme klasörüne koyar.
# Kullanım: HOST=kullanici@sunucu ADRES=http://sunucu:4300 SURUM=1 bash deploy/android-paketi.sh
# Yüklü uygulamalar yeni sürümü surum.json dosyasından görür ve kendini günceller.
# SURUM her yayında artmalı. İmza anahtarı ~/kesimci-imza içindedir, hep aynı kalmalı.
set -euo pipefail
: "${HOST:?HOST=kullanici@sunucu ver}" "${ADRES:?ADRES=http://sunucu:4300 ver}" "${SURUM:?SURUM=1 ver}"
root="$(cd "$(dirname "$0")/.." && pwd)"
[[ "$SURUM" =~ ^[1-9][0-9]*$ ]] || { echo "SURUM tam sayı olmalı" >&2; exit 1; }
yayinda="$(ssh -n "$HOST" 'cat ~/tabakakesim/indir/surum.json 2>/dev/null || true' | sed -n 's/.*"surum": *\([0-9]*\).*/\1/p')"
# surum.json'dan önceki tek yayın 1'di
if [ "$SURUM" -le "${yayinda:-1}" ]; then
  echo "Yayındaki sürüm ${yayinda:-1}. Telefonların güncellemesi için SURUM daha büyük olmalı." >&2; exit 1
fi
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
IMZA="$HOME/kesimci-imza/imza.p12" IMZA_SIFRE_DOSYASI="$HOME/kesimci-imza/sifre.txt" bash "$root/android/derle.sh" "$tmp/Kesimci.apk"
ssh "$HOST" 'mkdir -p ~/tabakakesim/indir && cat > ~/tabakakesim/indir/apk.tmp && mv ~/tabakakesim/indir/apk.tmp ~/tabakakesim/indir/Kesimci.apk' < "$tmp/Kesimci.apk"
# Haber en son gider; böylece telefonlar yarım yüklenmiş paketi görmez
printf '{"surum": %s, "sha256": "%s"}\n' "$SURUM" "$(sha256sum < "$tmp/Kesimci.apk" | cut -d' ' -f1)" |
  ssh "$HOST" 'cat > ~/tabakakesim/indir/surum.tmp && mv ~/tabakakesim/indir/surum.tmp ~/tabakakesim/indir/surum.json'
echo "Yüklendi: /indir/Kesimci.apk (sürüm $SURUM)"
