#!/usr/bin/env bash
# Android uygulamasını derler ve imzalar. JDK 17+ ile Android build-tools ve platform yeterli, Gradle gerekmez.
# Kullanım: ADRES=http://sunucu:4300 SURUM=1 IMZA=imza.p12 IMZA_SIFRE_DOSYASI=sifre.txt bash android/derle.sh cikti.apk
# ADRES boş bırakılırsa uygulama ilk açılışta sorar. IMZA verilmezse deneme anahtarı üretilir.
# DENEME=1 imza verilse de deneme paketi çıkarır.
set -euo pipefail
out="$(realpath -m "${1:?çıktı dosyası}")"
no="${SURUM:-1}"
cd "$(dirname "$0")"
yol() { cygpath -m "$1" 2>/dev/null || echo "$1"; }
sdk="$(yol "${ANDROID_HOME:?ANDROID_HOME ver}")"
bt="$(ls -d "$sdk"/build-tools/* | sort -V | tail -1)"
jar="$(ls -d "$sdk"/platforms/android-[0-9]* | sort -V | tail -1)/android.jar"
[ -n "${JAVA_HOME:-}" ] && export PATH="$(cygpath -u "$JAVA_HOME" 2>/dev/null || echo "$JAVA_HOME")/bin:$PATH"
tmp="$(yol "$(mktemp -d)")"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/res/values" "$tmp/gen" "$tmp/sinif" "$tmp/dex"

printf '<?xml version="1.0" encoding="utf-8"?>\n<resources><string name="adres" translatable="false">%s</string></resources>\n' "${ADRES:-}" > "$tmp/res/values/adres.xml"
"$bt/aapt2" compile --dir res -o "$tmp/res1.zip"
"$bt/aapt2" compile --dir "$tmp/res" -o "$tmp/res2.zip"
# Deneme paketinde sayfanın içi okunabilsin; yayın paketinde kapalıdır
"$bt/aapt2" link $([ -n "${IMZA:-}" ] && [ -z "${DENEME:-}" ] || echo --debug-mode) -I "$jar" --manifest AndroidManifest.xml --java "$tmp/gen" --min-sdk-version 26 --target-sdk-version 35 \
  --version-code "$no" --version-name "1.0.$no" -o "$tmp/ham.apk" "$tmp/res1.zip" "$tmp/res2.zip"
javac -nowarn -encoding UTF-8 --release 17 -cp "$jar" -d "$tmp/sinif" $(find java "$tmp/gen" -name '*.java')
(cd "$tmp/sinif" && jar cf "$tmp/sinif.jar" .)
java -cp "$bt/lib/d8.jar" com.android.tools.r8.D8 --release --min-api 26 --lib "$jar" --output "$tmp/dex" "$tmp/sinif.jar"
(cd "$tmp/dex" && jar uf "$tmp/ham.apk" classes.dex)
"$bt/zipalign" -f 4 "$tmp/ham.apk" "$tmp/hizali.apk"

if [ -z "${IMZA:-}" ]; then
  echo deneme123 > "$tmp/sifre"
  keytool -genkeypair -keystore "$tmp/deneme.p12" -storetype PKCS12 -storepass:file "$tmp/sifre" -alias kesimci \
    -keyalg RSA -keysize 2048 -validity 30 -dname CN=Deneme 2>/dev/null
  IMZA="$tmp/deneme.p12"; IMZA_SIFRE_DOSYASI="$tmp/sifre"
fi
java -jar "$bt/lib/apksigner.jar" sign --ks "$(yol "$IMZA")" --ks-type PKCS12 --ks-key-alias kesimci \
  --ks-pass "file:$(yol "$IMZA_SIFRE_DOSYASI")" --out "$(yol "$out")" "$tmp/hizali.apk"
java -jar "$bt/lib/apksigner.jar" verify --print-certs "$(yol "$out")" | head -2
rm -f "$out.idsig"
"$bt/aapt2" dump badging "$(yol "$out")" | grep -E '^(package|uses-permission|sdkVersion|targetSdkVersion)'
