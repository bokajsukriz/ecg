# Garmin-Server einrichten (Cloudflare Worker)

Garmin lässt Abrufe direkt aus dem Browser nicht zu. Deshalb holt ein kleiner eigener Server die Werte ab und reicht sie an die App
weiter. Er speichert und protokolliert nichts. Der Code steht in [`server/garmin-worker.js`](../server/garmin-worker.js).

**Wichtig:** Den Garmin-Schlüssel nur bei Cloudflare eintragen, nie in der App, im Chat oder im Repository. Wer dein
Cloudflare-Konto übernimmt, kann damit deine Garmin-Daten lesen, deshalb dort die Zwei-Faktor-Anmeldung einschalten.

## Einrichten

Am besten am Computer. Die Beschriftungen bei Cloudflare können leicht abweichen.

1. **Handy anmelden:** Auf dem Handy in Chrome `https://bokajsukriz.github.io/ecg/garmin-test.html` öffnen, „Schlüsselpaar erzeugen“
   tippen und den öffentlichen Schlüssel an den Computer schicken. Er ist nicht geheim.
2. **Cloudflare-Konto** anlegen (kostenloser Tarif) und die Zwei-Faktor-Anmeldung einschalten.
3. **Worker anlegen:** „Workers & Pages“ → neuen Worker mit der einfachen Vorlage („Hello World“) erstellen. Einen neutralen Namen
   wählen, denn die Adresse steht später im öffentlichen Repository. Danach „Edit code“ öffnen, alles durch den Inhalt von
   `server/garmin-worker.js` ersetzen und veröffentlichen („Deploy“).
4. **Protokolle abschalten:** In den Einstellungen des Workers unter „Observability“ die Logs ausschalten. Sie sind anfangs an.
5. **Garmin-Schlüssel erstellen:** [Garmin Connect (Web)](https://connect.garmin.com/app/settings/personalApiToken), Laufzeit 180 Tage.
   Er wird nur einmal angezeigt.
6. **Eintragen:** Einstellungen des Workers → „Variables and Secrets“:
   - `GARMIN_KEY`, Typ **Secret**: der Garmin-Schlüssel
   - `APP_KEY`, Typ Text: der öffentliche Schlüssel aus Schritt 1
7. **Testen:** Auf der Seite aus Schritt 1 die Adresse des Workers (`name.konto.workers.dev`) eintragen und „Verbindung testen“ tippen.
   Der Bericht enthält nur Feldnamen, keine Werte, und kann weitergegeben werden. Die „Antworten im Original“ nicht weitergeben.

## Später

- **Garmin-Schlüssel läuft ab:** Garmin schickt etwa eine Woche vorher eine E-Mail. Neuen Schlüssel erstellen und `GARMIN_KEY` ersetzen.
- **Neues Handy oder Browserdaten gelöscht:** Schritt 1 wiederholen und `APP_KEY` ersetzen. Mehrere Handys: Schlüssel mit Leerzeichen trennen.
- **Handy verloren:** `APP_KEY` löschen und den Garmin-Schlüssel in Garmin Connect widerrufen.
- **Server-Code geändert:** Von Hand neu einfügen. Den Worker nicht mit dem Repository verbinden, sonst käme man über das Repository an den Garmin-Schlüssel.

## Wie der Schutz funktioniert

- Die App unterschreibt jede Anfrage (ECDSA P-256) über Server, Pfad, Parameter und Uhrzeit. Der private Schlüssel ist im Browser als
  nicht auslesbar erzeugt. Der Server lehnt fehlende, fremde, veränderte und mehr als 2 Minuten alte Unterschriften ab, bevor er Garmin fragt.
- Der Server kennt eine feste Liste lesender Abfragen und prüft alle Angaben. Weiterleitungen folgt er nicht.
- Kontoangaben (Name, Kennung) entfernt er immer. Orte liefert er nur bei den dafür vorgesehenen Abfragen `aktivitaeten-ort` und `aktivitaet-datei`.
- **Grenzen:** Cloudflare kann Schlüssel und Daten beim Durchleiten technisch sehen. Andere Seiten unter `bokajsukriz.github.io` könnten den
  Schlüssel im Browser zwar nicht kopieren, aber benutzen; dort keine fremden Skripte veröffentlichen.
