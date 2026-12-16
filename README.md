# EKG-/HRV-Logger

Progressive Web App für Android/Chrome: misst RR-Abstände und Roh-EKG eines Polar-H10-Brustgurts, speichert alles
dauerhaft und nur lokal auf dem Gerät und wertet jede Messung sofort aus (Puls, RMSSD, Atmung aus dem EKG,
Extraschläge, Stressindex, PNS-Index, Stehtest …).

**Kein Medizinprodukt, keine Diagnosen. Bei Druck oder Schmerz in der Brust, Ohnmacht oder starker Atemnot: 112.**

Adresse: **https://bokajsukriz.github.io/ecg/** (Einrichtung: `doku/DEPLOYMENT.md`)

Dieses Repository ist öffentlich und enthält **keine echten Daten**, nur Code, Dokumentation und synthetische
Testdaten (siehe „Datenschutz im Repository“).

## Bedienung

**Erster Start:** „Backup einspielen“ (ZIP im Format `hrv-backup` aus `IMPORT_FORMAT.md`, einzelne
Aufnahme-ZIPs oder `summaries.csv`; Mehrfachauswahl) oder „Leer starten“. Vor dem Import zeigt die App, was neu
ist und was schon vorhanden ist; vorhandene Daten werden nie überschrieben.

**Messen (2 Tipps):** Messmodus wählen (er bleibt mit seinen Optionen gespeichert) → „Messung starten“. Beim
ersten Mal Polar H10 auswählen, danach verbindet die App den gemerkten Gurt direkt.

| Modus | Ablauf |
|---|---|
| Morgen | liegend, Einschwingen (Standard 60 s) + 5 min; optional mit Stehtest: danach Signal „Jetzt aufstehen“ (Vibration, Ton, Vollbild), 3/5/10 min stehen. Übliche Kriterien beziehen sich auf 10 min |
| Ruhe | Lage liegend/sitzend/stehend, Dauer 3/5/10/15 min oder offen |
| Aktivität · Spaziergang | Start mit einem Tipp, sofort losgehen. Dauer offen/5/10/15/20 min; bei fester Dauer vibriert das Handy zum Stehenbleiben, sonst großer Knopf „Stehen bleiben“. Danach 2 min Erholung (stehend oder sitzend), automatisches Ende 125 s nach dem Marker |
| Aktivität · Arztbesuch, Haushalt, Sonstiges | läuft einfach mit: Live-Puls, Pulsgrenze, Taschenmodus, Ende mit „Fertig“; ausgewertet werden Pulsverlauf, Mittel, Spitze (10-s-Mittel) und Zeit über der Grenze |
| Atemübung | 4/6 (Resonanzatmung), 4/8 oder zyklisches Seufzen (2 s ein, 1 s weiter ein, 6 s aus); 3/5/10/15/20 min oder offen; Klangschale zum Ein-, Weiter-Ein- und Ausatmen (abschaltbar) |

- Das Einschwingen lässt sich während der Messung mit „Einschwingen überspringen“ abkürzen (wird in der Aufnahme vermerkt).
- Blindmodus (Standard): Puls und EKG sind bei Morgen, Ruhe und Atemübung ausgeblendet.
- Hinweise bei Kontaktverlust, Verbindungsabbruch und wenn die App in den Hintergrund geht (wird in der Aufnahme vermerkt).
- „Angaben zur Messung (optional)“: Tageszeit (sonst automatisch), Befinden, Symptome, Mahlzeit, Koffein, Notiz.
  Alles lässt sich auch später in der Einzelansicht ergänzen.
- Ältere Aufnahmen der früheren Messarten „Stehtest“, „Frei“ und „Gehen“ bleiben erhalten und erscheinen unter
  Morgen, Ruhe bzw. Aktivität.

**Pulsgrenze und Taschenmodus (Aktivität):** Live-Puls groß sichtbar. Optionale Pulsgrenze unter „Mehr“
(Standard aus); als Hilfe zeigt die App zwei Faustregeln, ohne eine vorzuwählen: Ruhepuls + 15 (Mittel der
letzten liegenden Ruhemessungen) und 55 % von (220 − Alter). Liegt das 10-s-Mittel über der Grenze, vibriert das
Handy kurz, höchstens einmal pro Minute. **Taschenmodus:** schwarzer Vollbild-Overlay mit Touch-Sperre, der
Bildschirm bleibt an; Entsperren und Beenden per 2-s-Druck. Strecke beim Spaziergang optional, als Chips. Keine
Ziele, keine Belohnung für längeres oder schnelleres Gehen.

**Tagebuch:** ein Tag pro Seite, mit Wischen (oder ‹ ›) durch die Tage, um auch vergangene Tage nachzutragen.
Befinden 0–10, Aktivitäten und Symptome als Chips mit Stufen (Tippen: leicht → mittel → stark → aus), eigene
Einträge ergänzbar, Garmin-Nacht-HRV und Notiz. Wird sofort gespeichert; darunter die Messungen des Tages.

**Ergebnis:** direkt nach der Messung eine Karte mit Kennzahlen, Klartext und – ab 5 vergleichbaren Messungen
(gleiche Lage und Tageszeit) – dem persönlichen Normalbereich. Darunter Details (Puls mit markierten
Extraschlägen, Spektrum mit Atemfrequenz, Poincaré-Diagramm, Medianschlag) und ein eigenständiger HTML-Bericht.
Atemübung: Puls, RMSSD, Atmung gegen Vorgabe, Puls-Hub je Atemzug und Kopplung Herz–Atmung.

Beim **Spaziergang** eine eigene Karte (Gehdauer, Puls gleichmäßig, Spitze, Zeit über der Grenze, DFA-α1-Median,
Erholung 1 min), Pulsverlauf mit Grenzlinie und markierter Erholung, darunter α1 je 2-min-Fenster mit Linie bei
0,75, und ein eigener Geh-Bericht. α1 = 0,75 ≈ erste ventilatorische Schwelle ist an Gesunden gezeigt (Rogers et
al. 2021), gilt nur ohne Ermüdung und ist nach Virusinfekten nicht geprüft; Erholungswerte nur mit eigenen Werten
vergleichen.

**Verlauf:** oben Tabs je Modus. Morgen und Ruhe: kleine Diagramme mit gemeinsamer Zeitachse, 7-Tage-Mittel,
Normalbereich, Befinden und Garmin-Wert aus dem Tagebuch, Tabelle (Ruhe mit Lage-Filter). Aktivität: je Strecke
(Puls gleichmäßig, Erholung 1 min, α1-Median) und je Art. Atemübung: eigener Verlauf je Übung (RMSSD, Puls-Hub,
Puls). Aktivitäten und Atemübungen zählen nie zu Ruhe-Trends, Normalbereich oder Ruhe-Mitteln.

## Daten sichern

- **Automatisches Vollbackup:** Unter „Mehr → Sichern“ einmal einen **Backup-Ordner** wählen (z. B. einen
  synchronisierten Ordner). Danach schreibt die App nach jeder Messung und Tagebuch-Änderung still ein
  vollständiges Backup in immer dieselbe Datei `hrv-backup.zip` – sie wächst mit. Fragt der Browser nach einem
  Neustart wieder nach der Erlaubnis, genügt ein Tipp auf „Jetzt sichern“.
- **Vollbackup teilen** unter „Mehr“ schickt die Datei z. B. an Google Drive (Teilen braucht immer einen Tipp).
- Gelöschte Messungen liegen 30 Tage im Papierkorb.
- **Achtung:** „Website-Daten löschen“ im Browser oder Deinstallieren mit Daten entfernt alle Messungen.

## Für Rückfragen im Chat

- **Chat-Paket** (ZIP, < 5 MB): `verlauf.csv` (Spalten wie im Referenzskript, neue hinten), `zusammenfassung.md`
  (Zeitraum, 7-Tage-Mittel, Auffälligkeiten, Notizen, Methoden) und die Rohdaten der letzten N Messungen (Standard 3).
- **Kurzfassung kopieren:** Markdown-Tabelle der letzten 14 Tage in die Zwischenablage; Spaziergänge in einer eigenen kleinen Tabelle.

## Auswertung

JavaScript-Portierung von `reference/kardio_report.py` im Web Worker, ohne Bibliotheken. Parität mit dem
Python-Referenzskript ist durch Tests gesichert (`doku/PARITAET.md`). Jede Auswertung wird mit
`analysis_version` gespeichert und bei neuer Version automatisch neu berechnet; Rohdaten bleiben unverändert.
Ein Spike mit Pyodide (Python im Browser) wurde verworfen (`doku/SPIKE_PYODIDE.md`).

Nicht ausgewertet: QT-Zeit, ST-Strecke, „Emotionen“ und ähnliche Profile.

## Formate

- Einzelexport wie bisher (KardioAS-kompatibel, lesbar für `kardio_report.py`); neue Felder in
  `study_meta.json` nur ergänzt: `source`, `protocol`, `settle_seconds`, `stand_at_seconds`,
  `ecg_sampling_rate_estimated_hz`, `background_events`, `posture`, `context`, `wellbeing_0_10`, `symptoms`,
  `meal_last_2h`, `caffeine`, `garmin_night_hrv_ms`.
- Backup: Format aus `IMPORT_FORMAT.md`.

## Entwicklung

```bash
npm install            # Testwerkzeuge; aktiviert den Pre-Commit-Hook gegen echte Daten
npm test               # Unit- und Paritätstests
npm run test:e2e       # Browsertests mit dem Demo-Gurt
npm run serve          # App lokal unter http://localhost:8000
```

Kein Build-Schritt: statische ES-Module in `docs/`. Bei jeder Änderung an ausgelieferten Dateien
`VERSION` in `docs/sw.js` erhöhen.

Demo ohne Gurt (nur für Entwicklung und Tests): `?demo` in der Adresse. Weitere URL-Parameter: `&speed=40` (Zeitraffer),
`?demo=pac,pvc,slow,contact,drop` (Vorhof-/Kammer-Extraschläge, langsame Atmung, Kontaktverlust, Paketverluste),
`?demoDrop=15`.

## Datenschutz im Repository

- Echte Aufnahmen gehören nach `private/` (ignoriert) oder ganz außerhalb des Repos.
- Der Pre-Commit-Hook (`.githooks/pre-commit`) und CI lehnen jede ZIP-Datei mit einer `study_meta.json` ohne
  `"synthetic": true` ab, auch verschachtelt in Backups.
- Echte Aufnahmen lokal gegen das Referenzskript prüfen: `doku/PARITAET.md` (`HRV_PRIVATE_DIR`).
