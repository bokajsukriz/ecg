#!/bin/bash
# Prüft die fertige APK mit Robolectric: check/run.sh /pfad/ekg-test.apk
# Maven nimmt Android-Bibliotheken (.aar) nicht selbst in den Klassenpfad auf, deshalb werden sie hier ausgepackt.
set -euo pipefail
apk=$(realpath "$1"); cd "$(dirname "$0")"
mvn -q -B test-compile "-Dapk=$apk"
mkdir -p target/aar; cp=
while read -r a; do j="$PWD/target/aar/$(basename "$a" .aar).jar"; unzip -p "$a" classes.jar > "$j"; cp="$cp${cp:+,}$j"; done < <(find "${HOME}/.m2/repository/androidx" -name '*.aar')
mvn -q -B test "-Dapk=$apk" "-Dmaven.test.additionalClasspath=$cp"
