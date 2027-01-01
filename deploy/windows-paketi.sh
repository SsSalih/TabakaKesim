#!/usr/bin/env bash
# Kurulum istemeyen Windows sürümünü zip yapar ve sitedeki indirme klasörüne koyar.
# Kullanım: HOST=kullanici@sunucu bash deploy/windows-paketi.sh
set -euo pipefail
host="${HOST:?HOST=kullanici@sunucu ver}"
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
out="$(cygpath -m "$tmp" 2>/dev/null || echo "$tmp")"

dotnet publish "$root/TabakaKesim/TabakaKesim.csproj" -c Release -r win-x64 --self-contained true -v q \
  -p:PublishSingleFile=true -p:EnableCompressionInSingleFile=true -p:DebugType=none -o "$out/Kesimci"
rm -f "$tmp/Kesimci/appsettings.Development.json" "$tmp/Kesimci/web.config"
python -c "import shutil,sys; shutil.make_archive(sys.argv[1]+'/Kesimci-Windows','zip',sys.argv[1],'Kesimci')" "$out"

ssh "$host" 'mkdir -p ~/tabakakesim/indir && cat > ~/tabakakesim/indir/yeni.tmp && mv ~/tabakakesim/indir/yeni.tmp ~/tabakakesim/indir/Kesimci-Windows.zip' < "$tmp/Kesimci-Windows.zip"
echo "Yüklendi: /indir/Kesimci-Windows.zip"
