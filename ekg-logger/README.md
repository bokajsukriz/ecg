# EKG-Logger (PWA)

Zeichnet Roh-EKG (130 Hz, µV, ungefiltert) und RR-Intervalle eines Polar-H10-Brustgurts
über Web Bluetooth auf und exportiert sie als ZIP. **Kein Medizinprodukt.**

## Voraussetzungen
- Chrome oder Edge auf Android, Windows, macOS, Linux (Web Bluetooth).
  **Nicht** unter iOS/iPadOS (Safari & alle iOS-Browser) und nicht in Firefox.
- Auslieferung über **HTTPS** (oder `http://localhost`), sonst gibt es weder Bluetooth noch Service Worker.
  Beliebiger statischer Hoster genügt (GitHub Pages, Netlify, eigener Webserver).
- Lokal testen: `python3 -m http.server 8000` im Ordner, dann `http://localhost:8000`.

## Bedienung
1. Gurt anfeuchten, anlegen → „Mit Brustgurt verbinden“ → Polar H10 auswählen.
2. Dauer wählen, optional Notiz → „Aufnahme starten“. Bildschirm bleibt an (Wake Lock).
   App im Vordergrund lassen: Im Hintergrund drosselt Android die Bluetooth-Daten.
3. „Markierung setzen“ speichert einen Zeitpunkt (z. B. bei Symptomen).
4. Unter „Gespeicherte Aufnahmen“ → „ZIP“.
5. „Demo“ simuliert einen Gurt (zum Ausprobieren). `?demoDrop=15` verwirft jedes 15. Paket (Test der Lückenerkennung).

## Export
| Datei | Inhalt |
|---|---|
| `ecg_raw.tsv` | `time_s`, `ecg_uV` – nominale 130-Hz-Achse, Lücken als Zeitsprung |
| `ecg_packets.csv` | pro BLE-Paket: Sequenz, Samples, Polar-Zeitstempel (ns seit 2000-01-01, letztes Sample), fehlende Samples davor, Ankunft (ms) |
| `rr_raw.csv` | RR aus Heart-Rate-Service (Einheit 1/1024 s → ms), `t_ms` kumulativ, **nicht** mit dem EKG synchron |
| `markers.csv` | Markierungen mit Wanduhr-Offset und EKG-Sample-Index |
| `study_meta.json` | Metadaten, Lücken, Duplikate, Verbindungsabbrüche, Warnungen |

Hinweis: Die echte Abtastrate des H10 weicht leicht von 130 Hz ab (z. B. 129,75 Hz).
Für genaue Zeiten die Paket-Zeitstempel aus `ecg_packets.csv` verwenden.

## Technik
Statisch, keine Abhängigkeiten, kein Build. Daten in IndexedDB, alle 3 s gesichert;
eine durch Schließen der Seite abgebrochene Aufnahme bleibt als „unterbrochen“ exportierbar.
Bei Verbindungsabbruch wird bis zu 20-mal neu verbunden; der Abbruch wird in den Metadaten vermerkt.
Bei Änderungen an Dateien `VERSION` in `sw.js` erhöhen.
