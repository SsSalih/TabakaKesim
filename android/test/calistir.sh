#!/usr/bin/env bash
# Kullanım: calistir.sh dene|guncelleme
set -euo pipefail
dene() {
  pkill -f TabakaKesim.dll || true
  rm -rf TabakaKesim/wwwroot/indir
  (cd TabakaKesim && exec dotnet bin/Debug/net9.0/TabakaKesim.dll --urls http://0.0.0.0:4300 > /tmp/sunucu.log 2>&1) &
  for i in $(seq 30); do curl -fs localhost:4300/api/health && break; sleep 1; done
  adb uninstall com.kesimci.app > /dev/null 2>&1 || true
  adb shell content delete --uri content://media/external/images/media || true
  adb logcat -b all -c || true
  adb install -g deneme.apk
  /tmp/py/bin/python "android/test/$1.py"
}
sonuc=0; (dene "$1") || sonuc=$?
if [ "$sonuc" = 75 ]; then
  echo "Uygulamayı Google Play Hizmetleri kapattı, bir kez yineleniyor"
  sonuc=0; (dene "$1") || sonuc=$?
fi
exit "$sonuc"
