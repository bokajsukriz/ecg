# Changelog

## [Unveröffentlicht]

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
