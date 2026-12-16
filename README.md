# EKG-/HRV-Logger

Progressive Web App für Android/Chrome: misst RR-Abstände und Roh-EKG eines Polar-H10-Brustgurts, speichert alles
dauerhaft und nur lokal auf dem Gerät und wertet jede Messung sofort aus (Puls, RMSSD, Atmung aus dem EKG,
Extraschläge, Stressindex, PNS-Index, Stehtest …).

**Kein Medizinprodukt, keine Diagnosen. Bei Druck oder Schmerz in der Brust, Ohnmacht oder starker Atemnot: 112.**

Adresse: **https://bokajsukriz.github.io/ecg/** (Einrichtung: `docs/DEPLOYMENT.md`)

Dieses Repository ist öffentlich und enthält **keine echten Daten**, nur Code, Dokumentation und synthetische
Testdaten (siehe „Datenschutz im Repository“).

## Bedienung

**Erster Start:** „Backup einspielen“ (ZIP im Format `hrv-backup` aus `IMPORT_FORMAT.md`, einzelne
Aufnahme-ZIPs oder `summaries.csv`; Mehrfachauswahl) oder „Leer starten“. Vor dem Import zeigt die App, was neu
ist und was schon vorhanden ist; vorhandene Daten werden nie überschrieben.

**Messen (2 Tipps):** Messart wählen (sie bleibt gespeichert) → „Messung starten“. Beim ersten Mal Polar H10
auswählen, danach verbindet die App den gemerkten Gurt direkt.

| Messart | Ablauf |
|---|---|
| Ruhe | Einschwingen (Standard 60 s, 0–120 s einstellbar) + 5 min |
| Stehtest | Einschwingen + 5 min liegen, dann Signal „Jetzt aufstehen“ (Vibration, Ton, Vollbild), 3/5/10 min stehen. Übliche Kriterien beziehen sich auf 10 min |
| Frei | Dauer frei wählbar |
| Atemübung | 10 min geführtes Atmen (4 s ein, 6 s aus); zählt nicht in Trends und Normalbereich |
| Gehen | Start mit einem Tipp, sofort losgehen. Dauer offen, 5, 10, 15 oder 20 min; bei fester Dauer vibriert das Handy zum Stehenbleiben, sonst großer Knopf „Stehen bleiben“. Danach 2 min Erholung (stehend oder sitzend), automatisches Ende 125 s nach dem Marker |

- Blindmodus (Standard): Puls und EKG sind während der Messung ausgeblendet, damit das Hinschauen die Messung nicht beeinflusst.
- Hinweise bei Kontaktverlust, Verbindungsabbruch und wenn die App in den Hintergrund geht (wird in der Aufnahme vermerkt).
- „Angaben (optional)“: Lage, Tageszeit (sonst automatisch), Befinden 0–10, Symptome, Mahlzeit, Koffein, Notiz,
  Garmin-Nacht-HRV. Alles lässt sich auch später in der Einzelansicht ergänzen.
- „Tageseintrag ohne Messung“: z. B. nur Garmin-Nacht-HRV und Befinden.

**Gehen:** Live-Puls groß sichtbar (der Blindmodus gilt hier nicht). Optionale Pulsgrenze unter „Mehr“
(Standard aus); als Hilfe zeigt die App zwei Faustregeln, ohne eine vorzuwählen: Ruhepuls + 15 (Mittel der
letzten liegenden Ruhemessungen) und 55 % von (220 − Alter). Liegt das 10-s-Mittel über der Grenze, vibriert das
Handy kurz, höchstens einmal pro Minute. **Taschenmodus:** schwarzer Vollbild-Overlay mit Touch-Sperre, der
Bildschirm bleibt an; Entsperren und „Stehen bleiben“ per 2-s-Druck. Strecke optional, als Chips aus den zuletzt
genutzten Strecken. Keine Ziele, keine Belohnung für längeres oder schnelleres Gehen. Gespeichert werden
`walk_end_seconds`, `recovery_posture`, `route`, `hr_limit_bpm` und `planned_walk_seconds` in `study_meta.json`.

**Ergebnis:** direkt nach der Messung eine Karte mit Kennzahlen, Klartext und – ab 5 vergleichbaren Messungen
(gleiche Lage und Tageszeit) – dem persönlichen Normalbereich. Darunter Details (Puls mit markierten
Extraschlägen, Spektrum mit Atemfrequenz, Poincaré-Diagramm, Medianschlag) und ein eigenständiger HTML-Bericht.

Beim **Gehen** eine eigene Karte (Gehdauer, Puls gleichmäßig, Spitze, Zeit über der Grenze, DFA-α1-Median,
Erholung 1 min), Pulsverlauf mit Grenzlinie und markierter Erholung, darunter α1 je 2-min-Fenster mit Linie bei
0,75, und ein eigener Geh-Bericht. α1 = 0,75 ≈ erste ventilatorische Schwelle ist an Gesunden gezeigt (Rogers et
al. 2021), gilt nur ohne Ermüdung und ist nach Virusinfekten nicht geprüft; Erholungswerte nur mit eigenen Werten
vergleichen.

**Verlauf:** kleine Diagramme mit gemeinsamer Zeitachse, 7-Tage-Mittel, Normalbereich, Filter, Tabelle.
Spaziergänge erscheinen nie in den Ruhe-Trends, im Normalbereich oder in der Ruhetabelle, sondern in einem eigenen
Abschnitt je Strecke (Puls im gleichmäßigen Abschnitt, Erholung 1 min, α1-Median); verglichen wird nur innerhalb
derselben Strecke.

## Daten sichern

- Nach jeder Messung legt die App automatisch ein Backup der Messung an (abschaltbar unter „Mehr“):
  - Mit gewähltem **Backup-Ordner** (Chrome auf dem Desktop; auf Android meist nicht verfügbar) wird still dorthin geschrieben.
  - Sonst als **Download**. Android fragt beim zweiten automatischen Download evtl. nach der Berechtigung
    „Automatische Downloads“ – erlauben.
  - „Backup teilen“ in der Ergebniskarte schickt die Datei mit einem Tipp z. B. an Google Drive (Teilen braucht immer einen Tipp).
- **Vollbackup** unter „Mehr“ (teilen oder speichern). Ist das letzte Vollbackup älter als 7 Tage, zeigt die
  Startseite einen dezenten Hinweis.
- Gelöschte Messungen liegen 30 Tage im Papierkorb.
- **Achtung:** „Website-Daten löschen“ im Browser oder Deinstallieren mit Daten entfernt alle Messungen.

## Für Rückfragen im Chat

- **Chat-Paket** (ZIP, < 5 MB): `verlauf.csv` (Spalten wie im Referenzskript, neue hinten), `zusammenfassung.md`
  (Zeitraum, 7-Tage-Mittel, Auffälligkeiten, Notizen, Methoden) und die Rohdaten der letzten N Messungen (Standard 3).
- **Kurzfassung kopieren:** Markdown-Tabelle der letzten 14 Tage in die Zwischenablage; Spaziergänge in einer eigenen kleinen Tabelle.

## Auswertung

JavaScript-Portierung von `reference/kardio_report.py` im Web Worker, ohne Bibliotheken. Parität mit dem
Python-Referenzskript ist durch Tests gesichert (`docs/PARITAET.md`). Jede Auswertung wird mit
`analysis_version` gespeichert und bei neuer Version automatisch neu berechnet; Rohdaten bleiben unverändert.
Ein Spike mit Pyodide (Python im Browser) wurde verworfen (`docs/SPIKE_PYODIDE.md`).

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

Kein Build-Schritt: statische ES-Module in `ekg-logger/`. Bei jeder Änderung an ausgelieferten Dateien
`VERSION` in `ekg-logger/sw.js` erhöhen.

Demo ohne Gurt: „Demo-Gurt“ auf der Startseite. URL-Parameter für Tests: `?speed=40` (Zeitraffer),
`?demo=pac,pvc,slow,contact,drop` (Vorhof-/Kammer-Extraschläge, langsame Atmung, Kontaktverlust, Paketverluste),
`?demoDrop=15`.

## Datenschutz im Repository

- Echte Aufnahmen gehören nach `private/` (ignoriert) oder ganz außerhalb des Repos.
- Der Pre-Commit-Hook (`.githooks/pre-commit`) und CI lehnen jede ZIP-Datei mit einer `study_meta.json` ohne
  `"synthetic": true` ab, auch verschachtelt in Backups.
- Echte Aufnahmen lokal gegen das Referenzskript prüfen: `docs/PARITAET.md` (`HRV_PRIVATE_DIR`).
