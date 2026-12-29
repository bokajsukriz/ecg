#!/bin/bash
# Baut die Test-APK ohne Android Studio und Gradle. Braucht JDK, aapt, dalvik-exchange, zipalign, apksigner (Ubuntu-Pakete)
# und das Android-Framework als Jar: ANDROID_JAR (android.jar des SDK oder org.robolectric:android-all).
# Signiert mit KEYSTORE (wird bei Bedarf erzeugt). Der Signaturschlüssel gehört nie ins Repository.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_JAR:?}" "${KEYSTORE:?}" "${OUT:?}"
export KS_PASS="${KS_PASS:-ekg-test}"
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT; mkdir "$W/classes"
aapt package -f -M AndroidManifest.xml -S res -I "$ANDROID_JAR" -F "$W/a.apk" 2> >(grep -v 'Picked up' >&2)
javac -nowarn -encoding UTF-8 --release 8 -cp "$ANDROID_JAR" -d "$W/classes" $(find src -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output="$W/classes.dex" "$W/classes"
(cd "$W" && zip -q a.apk classes.dex)
zipalign -f 4 "$W/a.apk" "$W/b.apk"
[ -f "$KEYSTORE" ] || keytool -genkeypair -keystore "$KEYSTORE" -storepass:env KS_PASS -alias test -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=EKG-Test'
apksigner sign --ks "$KEYSTORE" --ks-pass env:KS_PASS --out "$OUT" "$W/b.apk"
rm -f "$OUT.idsig"
apksigner verify --verbose "$OUT" | grep -E 'Verified using v[23] '
