# Veröffentlichen auf GitHub Pages

Feste Adresse der App: **https://bokajsukriz.github.io/ecg/**

Diese Adresse darf sich nach dem ersten Deployment nicht mehr ändern: Die Daten (IndexedDB), die installierte
App und der Offline-Cache hängen am Origin `https://bokajsukriz.github.io` **und** am Pfad `/ecg/`. Deshalb:
Repository nicht umbenennen, nicht auf eine eigene Domain umziehen, Pages-Quelle nicht wechseln.

## Einmalig einrichten

1. Den Branch dieser Arbeit (Pull Request) nach `main` mergen. Ist das Repository noch leer, zuerst `main`
   anlegen (z. B. auf GitHub „Create branch: main“ aus dem Arbeits-Branch) und ihn als Default-Branch setzen.
2. GitHub → Repository → **Settings → Pages → Build and deployment → Source: „GitHub Actions“**.
3. Bei **Settings → Environments → github-pages** sicherstellen, dass `main` deployen darf (Standard).
4. Der Workflow `.github/workflows/pages.yml` läuft bei jedem Push auf `main` (oder per Hand unter
   **Actions → Pages → Run workflow**): Er prüft auf echte Daten, führt alle Tests aus und veröffentlicht dann
   nur den Ordner `ekg-logger/`.
5. Nach dem ersten Lauf die Adresse oben in Chrome auf Android öffnen → Menü → **„App installieren“**
   bzw. „Zum Startbildschirm hinzufügen“. Erst die installierte App bekommt verlässlich dauerhaften Speicher
   (`navigator.storage.persist()`; Anzeige unter „Mehr → Speicher“).

## Updates

- Jeder Push auf `main` veröffentlicht eine neue Version. In `ekg-logger/sw.js` muss dafür `VERSION` erhöht
  sein, sonst liefert der Offline-Cache weiter die alte App aus.
- Die App lädt die neue Version beim nächsten Öffnen im Hintergrund; aktiv wird sie nach dem Schließen aller
  Fenster der App. Daten bleiben erhalten: Die Datenbank wird nur per Migration erweitert (`store.js`).
- Der Service Worker löscht nur eigene Caches (Präfix `ekg-logger-`). Andere Pages-Projekte unter
  `bokajsukriz.github.io` teilen sich den Origin, also auch Speicherplatz und könnten technisch auf dieselbe
  IndexedDB zugreifen – dort deshalb keine fremden Skripte veröffentlichen.

## Vorsicht

- **Website-Daten löschen** (Chrome → Einstellungen → Website-Einstellungen → bokajsukriz.github.io) oder
  App deinstallieren mit „Daten löschen“ entfernt alle Messungen. Vorher ein Vollbackup machen.
- Nichts aus `private/` oder echte Aufnahmen committen; Pre-Commit-Hook und CI prüfen das, der Pages-Workflow
  ebenfalls vor jedem Deployment.
