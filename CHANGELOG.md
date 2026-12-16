# Changelog

## 2.0.0 – unveröffentlicht (erstes Deployment)

### Phase E – Spike, Atemübung, Deployment
- Pyodide-Spike durchgeführt und verworfen: gleiche Ergebnisse, aber ≈ 50 MB und 15–90 s Start
  (`docs/SPIKE_PYODIDE.md`, reproduzierbar mit `tools/pyodide_spike/`).
- Atemübung geprüft: geführtes Atmen 4 s/6 s, nicht in Trends, Normalbereich und Mitteln.
- Veröffentlichung ohne GitHub Actions über den Branch `gh-pages` (`tools/publish_pages.sh`, Anleitung
  `docs/DEPLOYMENT.md`); Manifest mit fester `id`, damit die installierte App an die Adresse gebunden bleibt.
- README vollständig.

### Phase D – Verlauf, Backup, Chat-Paket, Bericht
- Verlauf als kleine Einzeldiagramme mit gemeinsamer Zeitachse (Puls, RMSSD, Stressindex, PNS-Index,
  Stehtest-Anstieg, Befinden, Garmin-Nacht-HRV), 7-Tage-Mittel, persönlicher Normalbereich ab 5 vergleichbaren
  Messungen, Filter, Tabelle.
- Vollbackup im Format aus `IMPORT_FORMAT.md` (teilen oder speichern, optional Backup-Ordner), automatisches
  Backup nach jeder Messung, Hinweis wenn das letzte Vollbackup älter als 7 Tage ist.
- Chat-Paket (verlauf.csv, zusammenfassung.md, Rohdaten der letzten N Messungen) und „Kurzfassung kopieren“.
- E2E-Tests: Backup → leeres Profil → Wiederherstellen verlustfrei; Chat-Paket < 5 MB; Bericht ohne externe Quellen.
- Fehler behoben: versteckte Bedienelemente wurden durch CSS wieder sichtbar; Text des Start-Knopfs war unsichtbar.
- Ergebnisansicht wertet eine noch nicht ausgewertete Aufnahme sofort aus.

### Phase C – Import, Protokolle, Kontext, Ergebniskarte
- Datenbank Version 2 per Migration (neue Speicher für Original-ZIPs, Auswertungen, Einträge ohne Rohdaten,
  Einstellungen); Aufnahmen aus Version 1 bleiben erhalten (E2E-Test).
- Erster Start: „Backup einspielen“ oder „Leer starten“. Import von hrv-backup-Containern, einzelnen
  Aufnahme-ZIPs und summaries.csv mit Vorschau, Duplikat-Erkennung und Prüfsummen. Originale bleiben unverändert;
  nachträgliche Angaben werden nur beim Export in study_meta.json ergänzt.
- Messarten Ruhe, Stehtest (Aufsteh-Signal mit Vibration, Ton und Vollbild-Hinweis, `stand_at_seconds`), Frei und
  Atemübung (4 s ein, 6 s aus); einstellbare Einschwingphase, Blindmodus, Warnung bei Kontaktverlust.
- Optionale Angaben (Lage, Tageszeit, Befinden, Symptome, Mahlzeit, Koffein, Notiz, Garmin-Nacht-HRV),
  Tageseintrag ohne Messung.
- Ergebniskarte direkt nach der Messung, Detailansicht mit Diagrammen, eigenständiger HTML-Bericht.
- Abtastrate des Gurts wird geschätzt (`ecg_sampling_rate_estimated_hz`), Hintergrund-Ereignisse werden vermerkt
  (`background_events`).
- Einordnung von Extraschlägen (Vorhof/Kammer) mit geschätzter Zuordnung RR-Zeitachse ↔ EKG
  (`docs/PARITAET.md`).
- Demo-Gurt: Vorhof-/Kammer-Extraschläge, Pulsanstieg beim Aufstehen, langsame Atmung, Kontaktverlust,
  Verbindungsabbruch.
- Fehler behoben: Lesen eines nicht vorhandenen Datensatzes lieferte ein Objekt statt „nichts“.

### Phase B – Auswertung
- Auswertung in JavaScript im Web Worker (`ekg-logger/analysis/`, `worker.js`), Portierung von
  `reference/kardio_report.py` inkl. NeuroKit2- und SciPy-Bausteinen. Parität: alle Sollwerte innerhalb der Toleranzen
  (`docs/PARITAET.md`).
- Service Worker räumt nur noch eigene Caches auf (gemeinsamer Origin unter github.io).

### Phase A – Infrastruktur
- `.gitignore`, Pre-Commit-Hook und CI-Prüfung gegen echte Daten (`tools/check_no_real_data.py`).
- Tests: Vitest (Unit, Parität), Playwright (Demo-Gurt), GitHub-Actions-Workflow.
- ZIP lesen und komprimiert schreiben ohne Bibliothek (Compression Streams).

## 1.0.0 – Entwurf
- Aufnahme von RR und Roh-EKG (Polar H10, Web Bluetooth), Sicherung alle 3 s, Reconnect, Wake Lock,
  Lückenerkennung, Demo-Gurt, ZIP-Export im KardioAS-Format.
