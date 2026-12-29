# Android-App „PAISPace“

`android/app` verpackt die Web-App (`docs/`) unverändert in eine APK. Sie heißt dort PAISPace, im Browser weiter EKG-Logger. Der Code ist derselbe; `docs/native.js` tut im Browser nichts.

## Aufbau
- `MainActivity`: WebView, liefert die eingepackten Dateien unter `https://appassets.androidplatform.net/` aus und verteilt die Aufrufe der Brücke `EkgNative`.
- `Strap`: Bluetooth, nachgebaut wie Web Bluetooth. Das Polar-Protokoll bleibt in `docs/ble.js`.
- `Files`, `ShareProvider`: Backup-Ordner, „Speichern unter“, Teilen. Ein vorhandenes Backup wird erst ersetzt, wenn das neue vollständig geschrieben und zurückgelesen ist.
- `KeepAlive`: Dauerhinweis, solange der Gurt verbunden ist.
- `Garmin`, `Vault`: Abruf bei Garmin, verschlüsselter Schlüssel.
- `docs/garmin.js` (Abrufplan, Ordnen, eigene Datenbank, Tagebuch), `docs/garminview.js` (Anzeige).

## Schutz
- Der Web-Teil hat kein Netz (`setBlockNetworkLoads`, alles außer den eingepackten Dateien ist 404, CSP). Ins Internet gehen nur `Garmin.java` (nur zu `personal.connectapi.garmin.com`) und `Updater.java` (nur zu GitHub), beide nur verschlüsselt.
- Der Garmin-Schlüssel wird in einem Android-Dialog eingegeben (keine Bildschirmfotos), mit AES-256-GCM verschlüsselt abgelegt; der Schlüssel dafür liegt im Android-Schlüsselspeicher. Der Web-Teil bekommt ihn nie zu sehen.
- Konto- und Ortsangaben entfernt `Garmin.java`, bevor eine Antwort weitergeht. Keine Protokolle.
- Android-Backup und Geräteumzug sind ausgeschaltet. Garmin-Daten liegen in einer eigenen Datenbank und kommen ins Vollbackup (`garmin.json`), nicht ins Chat-Paket. Der Garmin-Schlüssel kommt in keine Datei.
- `Updater.java` installiert nur Dateien mit demselben Paketnamen, derselben Signatur und höherer Versionsnummer. Das GitHub-Konto allein genügt nicht, um der App etwas unterzuschieben.
- Nach einer abgelehnten Anmeldung wartet die App 15 Minuten, nach einem abgelehnten Schlüssel bis zu einem neuen.

## Neue Version herausgeben
1. Alle Änderungen seit der letzten Version durchsehen, mergen, dann vom gemergten Stand `android/app/final.sh` ausführen.
2. Veröffentlichung bei GitHub anlegen: Tag `app-X.Y.Z` auf genau diesem Stand, Datei `paispace-X.Y.Z.apk`, im Text in einfachen Sätzen, was neu ist (steht so in der App). Erst als Entwurf anlegen, Datei hochladen, dann veröffentlichen: Die App sieht immer die neueste Veröffentlichung.

## Bauen und prüfen
`android/app/build.sh` (Voraussetzungen im Kopf der Datei). `VORAB=1` baut eine Vorabversion mit eigenem Paketnamen. `android/app/final.sh` baut und signiert die endgültige App (`de.paispace`); vorher alle Änderungen seit der letzten Version durchsehen. Schlüssel und Passwort gehören nie ins Repository.
`check/run.sh` prüft mit Robolectric, `check/emulator.sh` im Emulator, `tests/e2e/android_huelle.spec.js` den Web-Teil gegen eine nachgestellte Brücke.
