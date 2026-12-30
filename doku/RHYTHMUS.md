# Rhythmusprüfung: unregelmäßige Folge, Pausen, Serien

Code: `docs/analysis/rhythm.js`. Nachprüfen: `node tools/rhythm_eval.mjs ORDNER --laden` (Ordner außerhalb des Repositorys).

**Wozu:** Bei Vorhofflimmern oder sehr vielen Extraschlägen ist der RMSSD hoch, ohne dass das Erholung bedeutet. Die Regel
entscheidet nur, ob die HRV deutbar ist. Sie ist **keine Rhythmusdiagnose** und kein Mittel, Vorhofflimmern auszuschließen.

**Regel:** Auffällig ist ein Auswertefenster mit mindestens 100 Schlägen, wenn

- mindestens 45 % der Abstände um mehr als 10 % des Medians vom vorigen abweichen **und**
- die Folge an mindestens 50 % der Stellen die Richtung wechselt (trennt Unordnung von ruhiger, starker Atemschwankung).

Gerechnet wird mit den unkorrigierten Abständen. Nicht geprüft werden Atemübungen (dort ist die Schwankung gewollt),
Gehen und Aktivitäten.

**Folge:** Hinweis in Ergebnis und Bericht, keine Vergleichswerte, die Messung zählt weder für den üblichen Bereich noch für
Tageshinweis, Wochenmittel oder Start.

## Prüfung an ärztlich kommentierten Aufnahmen

Frei zugängliche Sammlungen von PhysioNet: MIT-BIH Atrial Fibrillation, MIT-BIH Arrhythmia, MIT-BIH Normal Sinus Rhythm und
Fantasia (Gesunde, 2 h im Liegen). Fenster von 5 Minuten. Die Personen wurden vorab in zwei Hälften geteilt, die Schwelle an
der ersten gewählt.

| Gruppe | Entwicklung | Prüfhälfte |
|---|---|---|
| Vorhofflimmern oder -flattern | 651 von 670 erkannt (97 %) | 329 von 335 (98 %) |
| gesund, jung, liegend | 2 von 238 auffällig | 1 von 232 |
| gesund, alt, liegend | 4 von 230 | 0 von 227 |
| gesund, 24 h | 6 von 2045 | 0 von 2171 |
| 1–10 % Extraschläge | 0 von 36 | 0 von 22 |
| über 10 % Extraschläge | 12 von 22 | 20 von 28 |
| dieselben Flimmer-Patienten ohne Flimmern | 40 von 753 (5 %) | 56 von 944 (6 %) |

In der letzten Gruppe zeigen die geprüften Beispiele meist viele Extraschläge, etwa jeden zweiten Schlag.

**Vorher:** Von 197 Flimmer-Fenstern stufte die App nur 69 als unsicher ein. Der angezeigte RMSSD lag im Median bei 172 ms.

## Pausen

Ein Abstand ab 2 s (und ab dem 1,5-Fachen des Medians) wird im EKG nachgesehen. Als Pause gilt er nur, wenn dazwischen kein Ausschlag
über 30 % der R-Zacke liegt. Sieht man dort einen Schlag, hat der Gurt ihn nur nicht gemeldet. Fehlt das EKG oder hat es eine Lücke, bleibt es offen.

*Prüfung* an acht Aufnahmen der MIT-BIH Arrhythmia Database, auf 130 Hz umgerechnet: 131 von 132 echten langen Abständen als Pause erkannt.
Von 4734 künstlich entfernten Schlägen wurde keiner fälschlich als Pause gewertet. Die meisten echten Pausen (116) stammen aus einer einzigen Aufnahme.

## Serien schneller Schläge

Gemeldet wird eine Folge von mindestens 3 Schlägen über 100/min, die plötzlich beginnt und plötzlich endet. Abwechselnd kurze und lange
Abstände, die zusammen einen normalen ergeben, gelten als doppelt erkannte Schläge.

| Sammlung | Dauer | gemeldet | Serien laut Kommentar | davon erkannt |
|---|---|---|---|---|
| gesund, liegend (Fantasia) | 80 h | 9 | 3 | 3 |
| gesund, 24 h | 384 h | 8 | 1 | 0 |
| MIT-BIH Arrhythmia | 24 h | 19 | 42 | 18 |

Mehr als die Hälfte der Serien wird also **nicht** erkannt, vor allem bei ohnehin schnellem Puls. Die Meldungen bei Gesunden sind teils echte
Extraschläge, teils ein plötzlich schnellerer normaler Puls. Deshalb nennt der Hinweis mehrere Ursachen.

## Grenzen

- Welche Kenngrößen überhaupt in Frage kamen, wurde an allen Aufnahmen angesehen. Die Prüfhälfte ist deshalb nicht ganz unabhängig.
- Die Aufnahmen stammen nicht vom Polar H10. Wie der Gurt echte Rhythmusstörungen ausgibt, ist nicht geprüft.
- Kurze Episoden und gleichmäßig schnelles Vorhofflattern erkennt die Regel nicht. Pausen und Serien werden beim Gehen und bei Aktivitäten nicht geprüft. Kein Hinweis heißt nicht „gesunder Rhythmus“.
- Sehr sportliche Menschen mit extremer Atemschwankung kommen in den Sammlungen kaum vor.

# Messart „EKG“: Schläge und Muster aus dem rohen EKG

Seit App 3.25. Code: `docs/analysis/ecgrhythm.js` (Schläge, Muster), `docs/analysis/ekg.js` (Sätze, Beispiele), `docs/ekglive.js` (laufende
Ansicht mit derselben Rechnung auf den letzten 30 s). Die Prüfung oben arbeitet mit den Abständen des Gurts, diese hier sucht jeden
Herzschlag selbst im EKG. Die Auswertung aller anderen Messarten ist davon nicht berührt.

## Regeln

| Bezeichnung | Regel |
|---|---|
| früher Schlag | Abstand unter 80 % des üblichen (Median der Umgebung), bei anderer Form unter 92 %, und kürzer als der Abstand davor |
| breiter | Form passt schlecht zum mittleren normalen Schlag und ist breiter (Faktor 1,25) |
| zwei hintereinander, Serie | 2 frühe Schläge, ab 3 Serie |
| jeder zweite, jeder dritte Schlag | mindestens dreimal in Folge |
| Pause | ab 2 s und deutlich länger als üblich, dazwischen ruhige Nulllinie; ab 3 s „ärztlich abklären“ |
| ausgelassener Schlag | etwa doppelter Abstand unter der Pausengrenze |
| unregelmäßig | wie oben, je 100 Schläge |
| schnell, langsam | über 100 oder unter 50/min für mindestens 30 s |

Störungen (fehlende Pakete, abgefallener Kontakt, Unruhe zwischen den Schlägen, Bewegung laut Sensor) werden vorher markiert. Dort meldet die
App keine Muster. Live warnt sie nur bei einem Puls über 150/min für 30 s, und das ruhig und ohne Ton.

## Prüfung an ärztlich kommentierten Aufnahmen

PhysioNet, umgerechnet auf 130 Hz, Stücke von 5 min, zusammen etwa 263 Stunden. Aufruf: `node tools/ecg_rhythm_eval.mjs ORDNER SET --laden`.
„Gefunden“ = Anteil der kommentierten Extraschläge, „richtig“ = Anteil der Meldungen, die stimmen.

| Sammlung | breitere: gefunden / richtig | normal geformte: gefunden / richtig |
|---|---|---|
| MIT-BIH, Entwicklung (DS1) | 90 % / 92 % | 55 % / 78 % |
| MIT-BIH, Prüfung (DS2) | 89 % / 94 % | 5 % / 35 % |
| INCART | 92 % / 95 % | 30 % / 60 % |
| SVDB | 70 % / 69 % | 22 % / 75 % |
| Fantasia, gesund, liegend, 76 h | 68 % / 66 % | 45 % / 76 % |

- **Serien breiterer Schläge:** DS2 9 von 14 gefunden, 3 Fehlmeldungen; INCART 17 von 44, 17 Fehlmeldungen; SVDB 12 von 35, 36 Fehlmeldungen. Bei Gesunden je 1 Fehlmeldung in 76 h und in 35 h.
- **Vorhofflimmern (AFDB):** 90 von 101 Fenstern als unregelmäßig erkannt, bei denselben Patienten ohne Flimmern 56 von 385.
- **Unregelmäßig bei Gesunden:** 2 von 834 Fenstern (Fantasia), 6 von 414 (NSRDB).
- **Gesunde im Alltag (NSRDB, 35 h):** 21 falsche breitere und 39 falsche normal geformte Extraschläge.

## Laufende Ansicht in Bewegung (App 3.26)

Regel (`docs/ekglive.js`): Meldet der Gurt Bewegung, wird eine Stelle nur beurteilt, wenn in den 2 s davor und danach zusammen höchstens 0,5 s
gestört sind. Frühe Schläge mit normaler Form bleiben dort ohne Zeichen. Aufruf: `node tools/ecg_motion_eval.mjs ORDNER [--pruefung]`.
Eingestellt an Personen 1–11 und DS1, geprüft an Personen 12–22, `wrist` und DS2.

| Echte Aufnahmen Gesunder | beurteilte Schläge | falsche Markierungen |
|---|---|---|
| Gehen, Personen 1–11, 1,5 h | 62 % | 3 |
| Gehen, Personen 12–22, 1,5 h | 79 % | 2 |
| Laufen, Personen 1–11 / 12–22, je 1,5 h | 45 % / 60 % | 1 / 6 |
| Gehen auf dem Laufband (`wrist`), 6 Personen, 0,6 h | 8 % | 2 |

Beim Gehen waren bei 11 von 22 Personen mindestens 90 % der Schläge beurteilbar, bei 3 fast keine. Ohne die Regel wären es bei Personen 1–11 12 falsche statt 3.

DS2 mit zugemischter Gehstörung (Geh-EKG der Personen 12–22 ohne mittlere Herzaktion, nach Höhe der R-Zacke skaliert): 73 % der Schläge gelten als
gestört. 135 von 1066 breiteren frühen Schlägen wurden markiert, bei 16 falschen (90 % der Markierungen richtig). Von den nicht als gestört geltenden
breiteren waren es 135 von 165. Die zugemischte Störung ist eher zu stark, weil Reste der Herzaktion darin bleiben.
Keine dieser Aufnahmen stammt von einem Polar H10; wie oft das EKG damit beim Gehen lesbar ist, ist offen.

## Grenzen dieser Prüfung

- DS2 wurde während der Arbeit mehrmals angesehen und ist deshalb nicht ganz unabhängig. Keine Aufnahme stammt vom Polar H10 oder einem Brustgurt.
- Extraschläge mit normaler Form und kurze Serien übersieht die App oft. In MIT-BIH 223 erschien eine Kammertachykardie als „jeder zweite Schlag früh“.
- Mindestlängen und die 5 %, ab denen Extraschläge „häufig“ heißen, sind eigene Festlegungen, keine Leitlinienwerte.
- Eine Ableitung mit 130 Hz und Filter bis 35 Hz taugt nicht für ST-Strecke, QT-Zeit, Infarkt oder die Art einer Rhythmusstörung.

## Quellen

Beim Planen online gelesen, teils nur in Auszügen: ESC-Leitlinie Synkope 2018 (Pausen über 3 s, unter 40/min im Wachen); ACC/AHA/HRS Bradykardie 2018
(unter 50/min); ESC Vorhofflimmern 2024 (mindestens 30 s in einer Ableitung, ärztlich bestätigt); ESC Ventrikuläre Arrhythmien 2022;
EHRA zu Extrasystolen (PMC11636573) und zu digitalen Geräten 2022 (PMC11636571); AHA/ACC/HRS EKG-Technik 2007 (Bandbreite, Filter);
Polar H10 gegen 12-Kanal-EKG (Sensors 2022, 22, 6536); Deutsche Herzstiftung (Notruf 112).
