# Veröffentlichen auf GitHub Pages

Feste Adresse der App: **https://bokajsukriz.github.io/ecg/**

Diese Adresse darf sich nach dem ersten Deployment nicht mehr ändern: Die Daten (IndexedDB), die installierte
App und der Offline-Cache hängen am Origin `https://bokajsukriz.github.io` **und** am Pfad `/ecg/`. Deshalb:
Repository nicht umbenennen, nicht auf eine eigene Domain umziehen, Pages-Quelle nicht wechseln.

## Wie veröffentlicht wird (ohne GitHub Actions, ohne Zusatz-Branch)

Die App liegt im Ordner `docs/` des Branches `main`; GitHub Pages liefert genau diesen Ordner aus. Jeder Push auf
`main` ist damit nach 1–2 Minuten online. `docs/.nojekyll` sorgt dafür, dass GitHub die Dateien unverändert
ausliefert. Die Dokumentation steht deshalb in `doku/`.

## Einmalig einrichten

1. `main` ist Default-Branch (Settings → General → Default branch).
2. GitHub → Repository → **Settings → Pages → Build and deployment → Source: „Deploy from a branch“**,
   Branch **`main`**, Ordner **`/docs`** → Save.
3. Nach 1–2 Minuten die Adresse oben in Chrome auf Android öffnen → Menü → **„App installieren“**
   bzw. „Zum Startbildschirm hinzufügen“. Erst die installierte App bekommt verlässlich dauerhaften Speicher
   (`navigator.storage.persist()`; Anzeige unter „Mehr → Speicher“).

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
