# Veröffentlichen auf GitHub Pages

Feste Adresse der App: **https://bokajsukriz.github.io/ecg/**

Diese Adresse darf sich nach dem ersten Deployment nicht mehr ändern: Die Daten (IndexedDB), die installierte
App und der Offline-Cache hängen am Origin `https://bokajsukriz.github.io` **und** am Pfad `/ecg/`; auch PAISPace
sucht Updates nur dort. Deshalb: nicht auf eine eigene Domain umziehen und den Ordner `ecg/` nicht umbenennen.

## Zwei Repositories

- **`ecg`** (privat): Quellcode, Tests, Dokumentation. Hier wird gearbeitet.
- **`bokajsukriz.github.io`** (öffentlich): nur die fertigen Dateien. Sein Ordner `ecg/` erscheint unter der Adresse
  oben. Nie von Hand ändern, die nächste Auslieferung überschreibt es.

Nach jedem Merge auf `main`, der `docs/` ändert, überträgt `.github/workflows/ausliefern.yml` den Ordner
(`tools/ausliefern.sh`). Nach wenigen Minuten ist er online. Schlägt das fehl, bleibt die alte Fassung stehen; erneut
starten unter Actions → Ausliefern → Run workflow.

In `ecg` muss GitHub Pages ausgeschaltet bleiben: Eine eigene Seite dort hätte unter `/ecg/` Vorrang.

## Einmalig einrichten

1. Schlüsselpaar erzeugen (`ssh-keygen -t ed25519`). Öffentlicher Teil: `bokajsukriz.github.io` → Settings → Deploy keys,
   mit „Allow write access“. Privater Teil: `ecg` → Settings → Secrets and variables → Actions, Name `AUSLIEFERN_KEY`.
2. `bokajsukriz.github.io` → Settings → Pages → „Deploy from a branch“, Branch `main`, Ordner `/ (root)`.
3. Die Adresse oben in Chrome auf Android öffnen → Menü → **„App installieren“** bzw. „Zum Startbildschirm hinzufügen“.
   Erst die installierte App bekommt verlässlich dauerhaften Speicher (`navigator.storage.persist()`; Anzeige unter
   „Mehr → Speicher“).

## Updates

- Vor jedem Push auf `main`, der ausgelieferte Dateien ändert: `VERSION` in `docs/sw.js` erhöhen, sonst liefert
  der Offline-Cache weiter die alte App aus. Vorher `npm test` und `python3 tools/check_no_real_data.py --all`.
- Die App lädt die neue Version beim nächsten Öffnen im Hintergrund; aktiv wird sie nach dem Schließen aller
  Fenster der App. Daten bleiben erhalten: Die Datenbank wird nur per Migration erweitert (`store.js`).
- Zurück auf eine frühere Version: den alten Stand von `docs/` auf `main` wiederherstellen (neuer Commit,
  `VERSION` dabei höher als zuletzt).
- Der Service Worker löscht nur eigene Caches (Präfix `ekg-logger-`). Andere Pages-Projekte unter
  `bokajsukriz.github.io` teilen sich den Origin, also auch Speicherplatz und könnten technisch auf dieselbe
  IndexedDB zugreifen – dort deshalb keine fremden Skripte veröffentlichen.

## Vorsicht

- **Website-Daten löschen** (Chrome → Einstellungen → Website-Einstellungen → bokajsukriz.github.io) oder
  App deinstallieren mit „Daten löschen“ entfernt alle Messungen. Vorher ein Vollbackup machen.
- Nichts aus `private/` oder echte Aufnahmen committen; Pre-Commit-Hook und CI prüfen das.
