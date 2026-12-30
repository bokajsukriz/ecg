# App-Updates ausliefern

PAISPace sucht Updates unter **https://bokajsukriz.github.io/ecg/apk/**. Diese Adresse steht fest in den installierten
Apps (`Updater.java`) und darf sich deshalb nicht ändern. Die frühere Web-App unter `/ecg/` gibt es nicht mehr; `docs/`
ist nur noch der Inhalt der App.

## Zwei Repositories

- **`ecg`** (privat): Quellcode, Tests, Dokumentation. Hier wird gearbeitet.
- **`bokajsukriz.github.io`** (öffentlich): nur `ecg/apk/` mit der neuesten App-Datei und ihrer Beschreibung. Nie von
  Hand ändern, die nächste Auslieferung überschreibt es.

Nach jedem Merge auf `main`, der `docs/apk` ändert, prüft `tools/ausliefern.sh` die Prüfsumme und
`.github/workflows/ausliefern.yml` überträgt den Ordner. Nach wenigen Minuten ist er online. Schlägt das fehl, bleibt die
alte Fassung stehen; erneut starten unter Actions → Ausliefern → Run workflow.

In `ecg` muss GitHub Pages ausgeschaltet bleiben: Eine eigene Seite dort hätte unter `/ecg/` Vorrang.

## Einmalig einrichten

1. Schlüsselpaar erzeugen (`ssh-keygen -t ed25519`). Öffentlicher Teil: `bokajsukriz.github.io` → Settings → Deploy keys,
   mit „Allow write access“. Privater Teil: `ecg` → Settings → Secrets and variables → Actions, Name `AUSLIEFERN_KEY`.
2. `bokajsukriz.github.io` → Settings → Pages → „Deploy from a branch“, Branch `main`, Ordner `/ (root)`.

## Vorsicht

- Nichts aus `private/` oder echte Aufnahmen committen; Pre-Commit-Hook und CI prüfen das.
- Bei jeder Änderung an ausgelieferten Dateien in `docs/` weiter `VERSION` in `docs/sw.js` erhöhen (Tests prüfen die Liste dort).
