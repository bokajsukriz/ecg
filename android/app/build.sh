#!/bin/bash
# Baut die App als APK ohne Android Studio und Gradle: Java-Hülle (src/) und die Web-App (docs/) als Assets.
# Braucht JDK, aapt, dalvik-exchange, zipalign, apksigner (Ubuntu-Pakete) und das Android-Framework als Jar:
# ANDROID_JAR (android.jar des SDK oder org.robolectric:android-all). Signiert mit KEYSTORE, Passwort in KS_PASS.
# DEBUG=1 baut eine Fassung zum Prüfen (Einblick in den Web-Teil möglich), nie zum Weitergeben. Der Signaturschlüssel gehört nie ins Repository.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_JAR:?}" "${KEYSTORE:?}" "${KS_PASS:?}" "${OUT:?}"
export KS_PASS
V=$(sed -n "s/.*APP_VERSION = '\([0-9.]*\)'.*/\1/p" ../../docs/recfiles.js)
CODE=${VERSION_CODE:-$(echo "$V" | awk -F. '{ print $1 * 10000 + $2 * 100 + $3 }')}
# PAKET: Paketname auf dem Handy. Die endgültige App heißt für immer de.paispace; VORAB=1 baut eine Vorabversion, die daneben steht.
PAKET=${PAKET:-${VORAB:+de.ekglogger.vorab}}; PAKET=${PAKET:-de.ekglogger}
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT; mkdir -p "$W/classes" "$W/gen" "$W/assets/www"
cp -r ../../docs/. "$W/assets/www"
# Nur für die Web-Fassung: Service Worker entfällt, die Referenz-Nachrechnung braucht das Internet
rm -rf "$W"/assets/www/{referenz.*,referenz-worker.js,reference,README.md,LICENSES-ICONS.md,.nojekyll,apk}
cp -r AndroidManifest.xml res "$W"
sed -i "s/de\.ekglogger\.teilen/$PAKET.teilen/" "$W/AndroidManifest.xml"
[ -z "${VORAB:-}" ] || sed -i 's/>PAISPace</>PAISPace Vorab</' "$W/res/values/strings.xml"
aapt package -f -M "$W/AndroidManifest.xml" -S "$W/res" --rename-manifest-package "$PAKET" -A "$W/assets" -I "$ANDROID_JAR" -J "$W/gen" --version-code "$CODE" --version-name "$V${VERSION_SUFFIX:-}" ${DEBUG:+--debug-mode} -F "$W/a.apk" 2> >(grep -v 'Picked up' >&2)
javac -nowarn -encoding UTF-8 --release 8 -cp "$ANDROID_JAR" -d "$W/classes" $(find src "$W/gen" -name '*.java') 2> >(grep -v 'Picked up\|^Note:\|bootstrap\|obsolete\|suppress\|^4 warnings' >&2)
dalvik-exchange --dex --min-sdk-version=26 --output="$W/classes.dex" "$W/classes"
(cd "$W" && zip -q a.apk classes.dex)
zipalign -f 4 "$W/a.apk" "$W/b.apk"
apksigner sign --ks "$KEYSTORE" --ks-pass env:KS_PASS --out "$OUT" "$W/b.apk"
rm -f "$OUT.idsig"
apksigner verify --verbose "$OUT" | grep -E 'Verified using v[23] '
