#!/bin/bash
# Prüft die APK (mit DEBUG=1 gebaut) im laufenden Emulator: check/emulator.sh /pfad/ekg.apk
set -euo pipefail
cd "$(dirname "$0")"
adb shell 'i=0; until mkdir -p /sdcard/Documents/Sicherung 2>/dev/null; do i=$((i+1)); [ $i -gt 60 ] && exit 1; sleep 2; done' # der Speicher ist erst etwas nach dem Start da
adb install -r "$1"
adb logcat -c
adb shell am start -W -n de.ekglogger/.MainActivity
sleep 5
code=0
node cdp.mjs || code=$?
# Update: Dateien „neu1“, „neu2“ (höhere Nummern), „fremd“ (anderer Schlüssel) liegen neben der App
[ $code != 0 ] || [ ! -f "$1.neu1" ] || node update.mjs "$1" || code=$?
adb logcat -d -s AndroidRuntime:E DEBUG:F ActivityManager:I | grep -i 'fatal\|ekglogger' | tail -40
exit $code
