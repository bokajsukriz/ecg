#!/bin/bash
# Endgültige App bauen und signieren: final.sh "Was neu ist, in einfachen Sätzen" (steht so in der App)
# Legt die App und ihre Beschreibung in docs/apk ab. Wenige Minuten nach dem Merge ist sie öffentlich, und installierte Apps finden sie.
# PAISPACE_SIGN_PW: Passwort des Signaturschlüssels (steht nur in der Umgebung, nie in Dateien oder Ausgaben).
# SCHLUESSEL: verschlüsselter Schlüssel (PKCS12). Mit NEU=1 wird er angelegt, sonst muss er da sein: Ein neuer Schlüssel kann die installierte App nicht aktualisieren.
set -euo pipefail
: "${PAISPACE_SIGN_PW:?fehlt}" "${SCHLUESSEL:?}" "${ANDROID_JAR:?}" "${1:?Was ist neu?}"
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
D=../../docs/apk; F=paispace-$V.apk
[ ! -e "$D/$F" ] || { echo "$F gibt es schon: APP_VERSION erhöhen."; exit 1; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
env -u DEBUG -u VORAB PAKET=de.paispace KEYSTORE="$SCHLUESSEL" KS_PASS="$PAISPACE_SIGN_PW" OUT="$T/$F" ./build.sh
apksigner verify --print-certs "$T/$F" 2>/dev/null | grep -m1 'SHA-256' > "$T/cert"
grep -q 0aa8992f2e69e59028143c570f684f491339b394fb86f916f65f511f66d70239 "$T/cert" || { echo 'Falscher Signaturschlüssel.'; exit 1; }
mkdir -p "$D"; rm -f "$D"/paispace-*.apk; cp "$T/$F" "$D/$F" # nur die neueste bleibt liegen
python3 -c 'import hashlib, json, sys
print(json.dumps({"version": sys.argv[1], "notes": sys.argv[2], "sha256": hashlib.sha256(open(sys.argv[3], "rb").read()).hexdigest()}, ensure_ascii=False, indent=1))' "$V" "$1" "$D/$F" > "$D/paispace.json"
echo "Stand $(git rev-parse --short HEAD): docs/apk/$F"
