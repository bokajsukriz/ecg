#!/bin/bash
# Endgültige App bauen und signieren: final.sh /pfad/zum/ausgabeordner
# PAISPACE_SIGN_PW: Passwort des Signaturschlüssels (steht nur in der Umgebung, nie in Dateien oder Ausgaben).
# SCHLUESSEL: verschlüsselter Schlüssel (PKCS12). Mit NEU=1 wird er angelegt, sonst muss er da sein: Ein neuer Schlüssel kann die installierte App nicht aktualisieren.
set -euo pipefail
: "${PAISPACE_SIGN_PW:?fehlt}" "${SCHLUESSEL:?}" "${ANDROID_JAR:?}" "${1:?Ausgabeordner}"
[ ${#PAISPACE_SIGN_PW} -ge 20 ] || { echo 'Das Passwort braucht mindestens 20 Zeichen.'; exit 1; }
H=$(cd "$(dirname "$0")" && pwd); cd "$H"
[ -z "$(git status --porcelain -- . ../../docs)" ] || { echo 'Es gibt nicht eingecheckte Änderungen.'; exit 1; }
export PAISPACE_SIGN_PW
if [ -n "${NEU:-}" ]; then
  [ ! -e "$SCHLUESSEL" ] || { echo 'Den Schlüssel gibt es schon.'; exit 1; }
  mkdir -p "$(dirname "$SCHLUESSEL")"
  keytool -genkeypair -storetype PKCS12 -keystore "$SCHLUESSEL" -storepass:env PAISPACE_SIGN_PW -alias paispace -keyalg RSA -keysize 4096 -validity 18250 -dname 'CN=PAISPace' 2>/dev/null
fi
V=$(sed -n "s/.*APP_VERSION = '\([0-9.]*\)'.*/\1/p" ../../docs/recfiles.js)
env -u DEBUG -u VORAB PAKET=de.paispace KEYSTORE="$SCHLUESSEL" KS_PASS="$PAISPACE_SIGN_PW" OUT="$1/paispace-$V.apk" ./build.sh
apksigner verify --print-certs "$1/paispace-$V.apk" 2>/dev/null | grep -m1 'SHA-256'
echo "Stand $(git rev-parse --short HEAD): $1/paispace-$V.apk"
