#!/usr/bin/env bash
# Uygulamayı bu bilgisayarda derler, sunucuya kopyalar ve yeniden başlatır.
# Kayıtlar sunucuda ~/tabakakesim/veri içindedir, güncellemede korunur.
# Kullanım: HOST=kullanici@sunucu bash deploy/sunucuya-yukle.sh
set -euo pipefail
host="${HOST:?HOST=kullanici@sunucu ver}"
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

bash "$root/deploy/arayuzu-derle.sh"
dotnet publish "$root/TabakaKesim/TabakaKesim.csproj" -c Release -r linux-musl-x64 --self-contained false -v q \
  -o "$(cygpath -m "$tmp" 2>/dev/null || echo "$tmp")/yayin"
rm -f "$tmp/yayin/appsettings.Development.json"
cp "$root/deploy/Dockerfile" "$root/deploy/compose.yml" "$tmp/"

ssh "$host" 'mkdir -p ~/tabakakesim/veri ~/tabakakesim/indir && chmod 700 ~/tabakakesim && rm -rf ~/tabakakesim/yayin'
tar -C "$tmp" -czf - yayin Dockerfile compose.yml | ssh "$host" 'tar -C ~/tabakakesim -xzf -'
ssh "$host" 'cd ~/tabakakesim && { [ -f .env ] || printf "ADRES=%s\n" "$(tailscale ip -4)" > .env; }
docker compose up -d --build --wait && . ./.env && curl -fs "http://$ADRES:4300/api/health" && echo " - hazır: http://$ADRES:4300"'
