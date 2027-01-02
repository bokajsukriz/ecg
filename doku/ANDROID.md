# Android-App „PAISPace“

`android/app` verpackt die Web-App (`docs/`) unverändert in eine APK. Sie heißt dort PAISPace, im Browser weiter EKG-Logger. Der Code ist derselbe; `docs/native.js` tut im Browser nichts.

## Aufbau
- `MainActivity`: WebView, liefert die eingepackten Dateien unter `https://appassets.androidplatform.net/` aus und verteilt die Aufrufe der Brücke `EkgNative`.
- `Strap`: Bluetooth, nachgebaut wie Web Bluetooth. Das Polar-Protokoll bleibt in `docs/ble.js`.
- `Files`, `ShareProvider`: Backup-Ordner, „Speichern unter“, Teilen. Ein vorhandenes Backup wird erst ersetzt, wenn das neue vollständig geschrieben und zurückgelesen ist.
- `KeepAlive`: Dauerhinweis, solange der Gurt verbunden ist.
- `Garmin`, `Vault`: Abruf bei Garmin, verschlüsselter Schlüssel.
- `PulseJob`: holt den Puls des laufenden Tages, tagsüber etwa alle 30 Minuten, von 23 bis 9 Uhr alle 2 bis 3 Stunden (zusammen gut 30 Abfragen am Tag), auch bei geschlossener App (`JobScheduler`, eine Abfrage je Lauf, kein Hinweis; `ACCESS_NETWORK_STATE` ist ab Android 14 dafür Pflicht und wird ohne Nachfrage erteilt). Wann genau, entscheidet Android: bei lange unbenutztem Handy seltener, bei niedrigem Akku oder ohne Netz gar nicht. `garmin.auto.set` (`arm` in `docs/garmin.js`) gibt Tageslimit und Verbrauch vor, `garmin.auto.found` und `garmin.auto.got` (`collect`) holen das Ergebnis ab. Nach gescheiterter Anmeldung ruht er bis zum nächsten Öffnen. Der Abrufstand rückt dadurch nicht vor, damit Tage davor weiter vollständig nachgeholt werden.
- `Usage`: Bildschirmzeit aus den Nutzungsdaten von Android (`docs/screentime.js`, `docs/screenview.js`; Unterseiten zur Startseite: `docs/detail.js`, `docs/detailview.js`).
- `Pause`, `PauseView`: Warnung nach langer Handyzeit am Stück, mit „Über anderen Apps einblenden“ als Fenster über dem ganzen Bildschirm, sonst als Hinweis. Seit Android 15 ist auch diese Freigabe außerhalb eines Stores eine „eingeschränkte Einstellung“. Solange die Warnung offen ist, sieht der Dienst jede Sekunde nach, ob sie gerade im Weg wäre. Vordergrunddienst (`specialUse`) in eigenem Prozess ohne WebView, startet nach Neustart und Update von selbst wieder. Sieht nur bei eingeschaltetem Bildschirm nach und erst, wenn die Grenze frühestens erreicht sein kann; kein Wakelock.
  Ist „Telefonate“ eingeschaltet, merkt sich der Dienst auch Messenger- und Videoanrufe (`gespraeche.json`). Ab Android 12 läuft er dafür auch ohne Warnung, mit stillem Hinweis. `pause.set` hat dafür das Feld `talks`.
- `Signal`: Ton und Vibration zu festen Zeiten im Handy-Vergleich (`docs/phonepulse.js`), auch wenn eine andere App offen ist. Läuft nur während der Messung.
- `Calls`: Beginn und Dauer geführter Gespräche aus der Anrufliste (`docs/calls.js` macht daraus Aktivitäten der Tageskurve). Die Brücke `calls.talks` gibt die gemerkten Messenger-Anrufe als `{ alone, list }` zurück (`alone`: geht auch ohne Warnung, `list`: Beginn und Ende in ms). `calls.forget` löscht sie.
- `docs/garmin.js` (Abrufplan, Ordnen, eigene Datenbank, Tagebuch), `docs/garminview.js` (Anzeige).

## Schutz
- Der Web-Teil hat kein Netz (`setBlockNetworkLoads`, alles außer den eingepackten Dateien ist 404, CSP). Ins Internet gehen nur `Garmin.java` (nur zu `personal.connectapi.garmin.com`) und `Updater.java` (nur zu `bokajsukriz.github.io/ecg/apk/`), beide nur verschlüsselt.
- Der Garmin-Schlüssel wird in einem Android-Dialog eingegeben (keine Bildschirmfotos), mit AES-256-GCM verschlüsselt abgelegt; der Schlüssel dafür liegt im Android-Schlüsselspeicher. Der Web-Teil bekommt ihn nie zu sehen.
- Konto- und Ortsangaben entfernt `Garmin.java`, bevor eine Antwort weitergeht. Keine Protokolle.
- `Usage.java` liest nur nach dem Einschalten und mit „Nutzungsdatenzugriff“. An den Web-Teil gehen Zeiträume mit entsperrtem Bildschirm und die App, die dabei vorn war (nötig, um Apps auszunehmen); `<queries>` im Manifest dient nur ihren Namen. Beides bleibt auf dem Gerät und im Vollbackup. Android 14 löscht die Ereignisse nach 10 Tagen (`UsageStatsDatabase.prune`). Seit Android 15 ist dieser Zugriff für Apps außerhalb eines Stores eine „eingeschränkte Einstellung“.
- `Pause.java` liest dieselben Ereignisse nur im Speicher. Abgelegt werden die Einstellung (`pause.json`: an/aus, Minuten, ausgenommene Apps, Ruhe bis, `talks`), der Stand der Warnung (`pause-stand.json`) und, wenn `talks` an ist, `gespraeche.json`: höchstens 500 Messenger- und Videoanrufe, nur Beginn und Ende. Gespräche erkennt es am Tonmodus, ohne Erlaubnis und ohne zu wissen, mit welcher App oder mit wem.
- `Calls.java` braucht `READ_CALL_LOG`, erfragt erst nach dem Einschalten. Abgefragt werden nur die Spalten Beginn und Dauer; beides bleibt auf dem Gerät und im Vollbackup. Laut AOSP-Quelltext (`EnhancedConfirmationService`, Stand Android 15/16) ist diese Erlaubnis anders als der Nutzungsdatenzugriff keine „eingeschränkte Einstellung“; Hersteller können abweichen.
- Android-Backup und Geräteumzug sind ausgeschaltet. Garmin-Daten liegen in einer eigenen Datenbank und kommen ins Vollbackup (`garmin.json`), nicht ins Chat-Paket. Der Garmin-Schlüssel kommt in keine Datei.
- `PulseJob.java` legt im privaten App-Ordner zwei Dateien ab: `puls-auftrag.json` (an/aus, Tageslimit, Verbrauch, letzte Abfrage) und bis zum nächsten Öffnen `puls-neu.json` (Puls des Tages, ohne Kontodaten). „Verbindung trennen“ löscht beide.
- `Updater.java` installiert nur Dateien mit demselben Paketnamen, derselben Signatur und höherer Versionsnummer. Das GitHub-Konto allein genügt nicht, um der App etwas unterzuschieben.
- Nach einer abgelehnten Anmeldung wartet die App 15 Minuten, nach einem abgelehnten Schlüssel bis zu einem neuen.

## Neue Version herausgeben
1. Alle Änderungen seit der letzten Version durchsehen; `APP_VERSION` muss höher sein als in `docs/apk/paispace.json`.
2. Auf dem Stand, der gemergt werden soll, `android/app/final.sh "Was neu ist"` ausführen und `docs/apk` als eigenen Commit hinzufügen. Ändert sich danach noch etwas an der App, neu bauen.
3. Mit dem Merge liegt die Datei auf GitHub Pages, installierte Apps finden sie beim nächsten Öffnen. `docs/apk` kommt weder in die APK noch in den Offline-Speicher der Web-App.

## Bauen und prüfen
`android/app/build.sh` (Voraussetzungen im Kopf der Datei). `VORAB=1` baut eine Vorabversion mit eigenem Paketnamen. `android/app/final.sh` baut und signiert die endgültige App (`de.paispace`); vorher alle Änderungen seit der letzten Version durchsehen. Schlüssel und Passwort gehören nie ins Repository.
`check/run.sh` prüft mit Robolectric, `check/emulator.sh` im Emulator, `tests/e2e/android_huelle.spec.js` den Web-Teil gegen eine nachgestellte Brücke.
