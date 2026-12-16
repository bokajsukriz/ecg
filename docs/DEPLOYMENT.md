# Veröffentlichen auf GitHub Pages

Feste Adresse der App: **https://bokajsukriz.github.io/ecg/**

Diese Adresse darf sich nach dem ersten Deployment nicht mehr ändern: Die Daten (IndexedDB), die installierte
App und der Offline-Cache hängen am Origin `https://bokajsukriz.github.io` **und** am Pfad `/ecg/`. Deshalb:
Repository nicht umbenennen, nicht auf eine eigene Domain umziehen, Pages-Quelle nicht wechseln.

## Wie veröffentlicht wird (ohne GitHub Actions)

GitHub Pages liefert den Branch `gh-pages` aus. Er enthält nur den Inhalt von `ekg-logger/` (plus eine leere
`.nojekyll`) und wird mit `tools/publish_pages.sh` aus `main` erzeugt. Entwickelt wird weiter auf `main`;
`gh-pages` wird nie von Hand bearbeitet.

## Einmalig einrichten

1. `main` existiert und ist Default-Branch (Settings → General → Default branch).
2. Einmal veröffentlichen (siehe unten), damit es `gh-pages` gibt.
3. GitHub → Repository → **Settings → Pages → Build and deployment → Source: „Deploy from a branch“**,
   Branch **`gh-pages`**, Ordner **`/ (root)`** → Save.
4. Nach 1–2 Minuten die Adresse oben in Chrome auf Android öffnen → Menü → **„App installieren“**
   bzw. „Zum Startbildschirm hinzufügen“. Erst die installierte App bekommt verlässlich dauerhaften Speicher
   (`navigator.storage.persist()`; Anzeige unter „Mehr → Speicher“).

## Veröffentlichen und Updates

```bash
git switch main
tools/publish_pages.sh --dry-run   # prüft (keine echten Daten, Unit-Tests) und baut gh-pages nur lokal
tools/publish_pages.sh             # dasselbe und pusht gh-pages
```

- Vor jeder Veröffentlichung muss `VERSION` in `ekg-logger/sw.js` erhöht sein, sonst liefert der
  Offline-Cache weiter die alte App aus.
- Die App lädt die neue Version beim nächsten Öffnen im Hintergrund; aktiv wird sie nach dem Schließen aller
  Fenster der App. Daten bleiben erhalten: Die Datenbank wird nur per Migration erweitert (`store.js`).
- Zurück auf eine frühere Version: Jede Veröffentlichung ist ein Commit auf `gh-pages`; einen alten Stand
  dort wiederherzustellen (neuer Commit, `VERSION` dabei höher als zuletzt) genügt.
- Der Service Worker löscht nur eigene Caches (Präfix `ekg-logger-`). Andere Pages-Projekte unter
  `bokajsukriz.github.io` teilen sich den Origin, also auch Speicherplatz und könnten technisch auf dieselbe
  IndexedDB zugreifen – dort deshalb keine fremden Skripte veröffentlichen.

## Vorsicht

- **Website-Daten löschen** (Chrome → Einstellungen → Website-Einstellungen → bokajsukriz.github.io) oder
  App deinstallieren mit „Daten löschen“ entfernt alle Messungen. Vorher ein Vollbackup machen.
- Nichts aus `private/` oder echte Aufnahmen committen; Pre-Commit-Hook, CI und `tools/publish_pages.sh`
  prüfen das.
