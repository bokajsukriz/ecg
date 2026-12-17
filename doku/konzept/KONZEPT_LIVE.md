# Konzept: Menüpunkt „Live“ (Entwurf, noch nicht umgesetzt)

Mockup: `live.html` (simulierte Werte, nutzt `docs/style.css`), Bilder `live_konzept.png`, `live_dunkel.png`.

## Idee
Neuer Reiter **Live** zwischen „Messen“ und „Tagebuch“: der Gurt wird verbunden, die Werte laufen mit, **ohne** dass eine
Aufnahme läuft und ohne zu speichern. Ein Tipp auf „Aufnahme starten“ wechselt in die normale Messung (gleiche Verbindung).

## Aufbau (Handy, von oben nach unten)
1. **Statuszeile:** Gurt verbunden, Akku, Hautkontakt, Uhrzeit.
2. **Drei Kennzahlen** (groß): **Puls** (größte Zahl, Trendpfeil gegen das Minutenmittel, Ø 5 min), **RMSSD**
   (Fenster 60 s, alle 5 s, Ø 5 min), **DFA α1** (Fenster 2 min, alle 20 s; Chip „locker“ / „unter der Schwelle“ nach
   der in den Einstellungen gewählten Schwelle, bis genug Daten da sind: „wird berechnet, noch 80 s“).
3. **Verlauf** mit Umschalter **Puls | HRV | α1 | EKG** und Zeitraum 2 min / 5 min / 15 min / alles
   (EKG: fest die letzten 8 s mit 25 mm/s und markierten R-Zacken). α1 mit gestrichelter 0,75-Linie.
4. **Qualität:** Anteil korrigierter Schläge, Lücken, Live-Dauer; Hinweis, dass Live-Werte vorläufig sind.
5. **Aktionen:** „Aufnahme starten“, „Atemtakt“ (Taktgeber wie bei der Atemübung).

## Technik (vorhanden bzw. nötig)
- Rechenkern existiert: `LiveFilter`/`LiveCalc` in `live.js` im Worker (`live-worker.js`); bisher nur während einer Aufnahme.
  Nötig: Verbindung und Worker auch ohne Aufnahme; Ringpuffer (z. B. 30 min RR, 10 s EKG), nichts persistent.
- Verlauf zeichnet auf Canvas wie `charts.js`; Umschalter ändert nur die Datenreihe.
- Akku, Kontakt, Verbindungsabbruch kommen aus `ble.js`; bei Abbruch Lücke im Verlauf statt Interpolation.
- Energie: Bildschirm wach (Wake Lock) nur im Live-Reiter; EKG-Stream nur, solange der EKG-Tab offen ist (spart Akku).

## Fachliche Leitplanken (aus dem Audit)
- Keine Deutungen („Stress“, „Sympathikus“): nur Zahlen, Verlauf und die Schwelle als vom Nutzer gewählte Marke.
- α1 erst nach 2 min und nur bei < 5 % ersetzten Schlägen; sonst „unsicher“. RMSSD nach 20 Schlägen.
- Kein LF/HF, keine Atemfrequenz-Interpretation live.

## Offene Fragen
- Soll Live auch eine Pulsgrenze/α1-Warnung vibrieren (wie beim Gehen)? Standard: aus.
- Zeitraum „alles“ = seit Live-Start, maximal 30 min?
- Soll der Verlauf auf Wunsch als Aufnahme „nachträglich gespeichert“ werden können (die letzten 15 min)?

## Ergänzung: Stressindex und Capture

### Stressindex (Baevsky)
- Kachel „Stressindex“ und Verlaufs-Tab „Stress“.
- Fenster 5 min gleitend, Aktualisierung alle 10 s, erster Wert nach 2 min Daten.
- Gerechnet auf den nicht detrendeten RR-Werten (wie im Bericht ab Version 3.4.0).
- Anzeige nur als Zahl mit Hinweis „Ruhe meist 80–150“, ohne Deutung („gestresst“). Bei mehr als 5 % korrigierten Schlägen oder Bewegung als unsicher markiert.

### Capture
- Button neben „Aufnahme starten“: „Capture – letzte mm:ss min speichern“.
- Ringpuffer im Gerätespeicher mit RR und EKG, maximal 15 min. Nichts wird dauerhaft gespeichert, bis Capture gedrückt wird. Eine Leiste zeigt die Füllung.
- Capture legt eine normale Aufnahme an (Modus „live/offen“, Auswertung wie „Ruhe (offen)“). Lage und Kontext sind danach editierbar.
- Ist der Puffer kürzer als 15 min, kommt ein Hinweis mit der tatsächlichen Länge. Die RR-Zeitachse beginnt am Pufferanfang, es gibt kein Einschwingfenster.
- Atemtakt rutscht in einen kleineren Zweitbutton.

### Offene Fragen
- Vibration bei α1 unter der Schwelle (Standard: aus)?
- Maximaler Zeitraum „alles“ = 30 min?
