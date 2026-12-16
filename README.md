# EKG-/HRV-Logger

Progressive Web App für Android/Chrome: misst RR-Abstände und Roh-EKG eines Polar-H10-Brustgurts, speichert alles
lokal auf dem Gerät und wertet jede Messung sofort aus. **Kein Medizinprodukt.** Bei Druck oder Schmerz in der
Brust, Ohnmacht oder starker Atemnot: 112.

Dieses Repository ist öffentlich und enthält **keine echten Daten**, nur Code, Dokumentation und synthetische
Testdaten (siehe „Datenschutz im Repository“).

(Wird mit jeder Phase ergänzt.)

## Entwicklung

```bash
npm install            # Testwerkzeuge; aktiviert den Pre-Commit-Hook gegen echte Daten
npm test               # Unit- und Paritätstests
npm run test:e2e       # Browsertests mit dem Demo-Gurt
npm run serve          # App lokal unter http://localhost:8000
```

## Datenschutz im Repository

- Echte Aufnahmen gehören nach `private/` (ignoriert) oder ganz außerhalb des Repos.
- Der Pre-Commit-Hook (`.githooks/pre-commit`) und CI lehnen jede ZIP-Datei mit einer `study_meta.json` ohne
  `"synthetic": true` ab, auch verschachtelt in Backups.
