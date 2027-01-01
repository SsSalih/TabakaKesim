#!/usr/bin/env bash
set -euo pipefail
(cd TabakaKesim && exec dotnet bin/Debug/net9.0/TabakaKesim.dll --urls http://0.0.0.0:4300 > /tmp/sunucu.log 2>&1) &
for i in $(seq 30); do curl -fs localhost:4300/api/health && break; sleep 1; done
adb install -g deneme.apk
/tmp/py/bin/python "android/test/$1.py"
