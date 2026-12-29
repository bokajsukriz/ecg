#!/bin/bash
# Prüft die APK (mit DEBUG=1 gebaut) im laufenden Emulator: check/emulator.sh /pfad/ekg.apk
set -euo pipefail
cd "$(dirname "$0")"
adb shell mkdir -p /sdcard/Documents/Sicherung
adb install -r "$1"
adb logcat -c
adb shell am start -W -n de.ekglogger/.MainActivity
sleep 5
code=0
node cdp.mjs || code=$?
adb logcat -d -s AndroidRuntime:E chromium:W | tail -60
exit $code
