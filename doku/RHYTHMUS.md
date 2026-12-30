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

Seit App 3.25, Erkennung überarbeitet in 3.27. Code: `docs/analysis/ecgrhythm.js` (Schläge, Muster), `docs/analysis/ectomodel.js` (gelernte Einordnung), `docs/analysis/ekg.js` (Sätze, Beispiele), `docs/ekglive.js` (laufende
Ansicht mit derselben Rechnung auf den letzten 30 s). Die Prüfung oben arbeitet mit den Abständen des Gurts, diese hier sucht jeden
Herzschlag selbst im EKG. Die Auswertung aller anderen Messarten ist davon nicht berührt.

## Regeln

| Bezeichnung | Regel |
|---|---|
| früher Schlag | Abstand unter 80 % des üblichen (Median der Umgebung), bis 87 %, wenn der nächste Abstand wieder deutlich länger ist, und kürzer als der Abstand davor |
| breiter | Formwert aus Breite, Größe und Abstand zum mittleren normalen Schlag (Zacke bis T-Welle); je früher der Schlag, desto kleiner die nötige Abweichung |
| doppelte Zacke | zwei Zacken in weniger als 0,36 s: die deutlich flachere zählt nicht als Schlag. Ausnahme ab 3.32: Nach mindestens 0,22 s bleibt sie, wenn der nächste Schlag erst nach 1,6 bis 2,3 üblichen Abständen kommt und die acht Abstände davor ruhig waren |
| zwei hintereinander, Serie | 2 frühe Schläge, ab 3 Serie; auch langsame Folgen breiterer Schläge, wenn die Form stark abweicht und die übliche P-Welle davor fehlt |
| jeder zweite, jeder dritte Schlag | mindestens dreimal in Folge |
| Pause | ab 2 s und deutlich länger als üblich, dazwischen ruhige Nulllinie; ab 3 s „ärztlich abklären“ |
| ausgelassener Schlag | etwa doppelter Abstand unter der Pausengrenze |
| unregelmäßig | wie oben, je 100 Schläge; nicht, wenn neben vielen frühen Schlägen ein ruhiger Grundtakt erkennbar bleibt |
| schnell, langsam | über 100 oder unter 50/min für mindestens 30 s |

Störungen (fehlende Pakete, abgefallener Kontakt, Unruhe zwischen den Schlägen, Bewegung laut Sensor) werden vorher markiert. Dort meldet die
App keine Muster. Live warnt sie nur bei einem Puls über 150/min für 30 s, und das ruhig und ohne Ton.

**Gelernte Einordnung.** Nach den Regeln prüfen kleine Entscheidungsbäume (60 Runden, 80 Merkmale, 69 kB) jeden Schlag noch einmal. Die Merkmale
vergleichen ihn mit dem eigenen normalen Schlag und dem eigenen Takt. Widersprechen die Bäume der Regel, müssen sie sich sicherer sein (0,7) als bei
Zustimmung (breiter 0,3, normal geformt 0,1). Alles rechnet auf dem Gerät. Gelernt wurde nur mit PhysioNet-Aufnahmen (MIT-BIH, SVDB, INCART, Fantasia,
NSRDB, AFDB), nie mit Aufnahmen aus der App. Nach jeder Änderung an Zackensuche oder Merkmalen neu lernen:
`python3 tools/ecg_model_train.py REPO DATEN ARBEIT --export` (etwa 4 min, wiederholbar), danach `EKG_VERSION` in `docs/analysis/ekg.js` hochzählen.

## Prüfung an ärztlich kommentierten Aufnahmen

PhysioNet, umgerechnet auf 130 Hz, Stücke von 5 min. Aufruf: `node tools/ecg_rhythm_eval.mjs ORDNER SET --laden` (`--frueh` zeigt zusätzlich, wie früh
die übersehenen Schläge waren). „Gefunden“ = Anteil der kommentierten Extraschläge, „richtig“ = Anteil der Meldungen, die stimmen.

### Schlussprüfung (Aufnahmen, die beim Einstellen und Lernen nicht benutzt wurden)

European ST-T (90 Aufnahmen, 172 h) und Long-Term AF (84 Aufnahmen, 161 h ausgewählte Abschnitte). Verglichen wurden 3.25, die neuen Regeln allein und
Regeln mit gelernter Einordnung; genommen wurde die letzte Fassung, weil sie in beiden Sammlungen mehr findet. Danach wurde nichts mehr verändert.

| Sammlung, Extraschläge | 3.25: gefunden / richtig | neue Regeln | 3.27: gefunden / richtig | falsche je Stunde, 3.25 → 3.27 |
|---|---|---|---|---|
| European ST-T, breitere (3563) | 79 % / 16 % | 89 % / 69 % | **95 % / 70 %** | 83 → 8 |
| European ST-T, normal geformte (867) | 49 % / 31 % | 58 % / 66 % | **65 % / 61 %** | 6 → 2 |
| Long-Term AF, breitere (7606) | 68 % / 36 % | 66 % / 63 % | **81 % / 73 %** | 57 → 14 |
| Long-Term AF, normal geformte (15 470) | 18 % / 46 % | 63 % / 61 % | **67 % / 68 %** | 20 → 31 |

- **Das Ziel, über 90 % zu finden, ist nur bei breiteren Extraschlägen und nur in einer der beiden Sammlungen erreicht.** Bei normal geformten nicht.
- **Serien breiterer Schläge:** European ST-T 55 von 67 gefunden, 15 Fehlmeldungen; Long-Term AF 118 von 140, 11 Fehlmeldungen.
- **Serien normal geformter Schläge:** 3 von 11 und 31 von 167. Folgen unter etwa 92/min meldet die App absichtlich nicht.
- **Vorhofflimmern (Long-Term AF):** 736 von 820 Fenstern als unregelmäßig erkannt (3.25: 738), ohne Flimmern 94 von 897 (3.25: 166).

### Sammlungen zum Einstellen und Lernen

Für jede Zeile wurde die Einordnung ohne diese Sammlung gelernt. Die Regeln wurden aber an denselben Aufnahmen eingestellt, die Werte sind daher eher zu gut.

| Sammlung | breitere: 3.25 → 3.27 (gefunden / richtig) | normal geformte: 3.25 → 3.27 |
|---|---|---|
| MIT-BIH DS1 | 90 / 92 → 95 / 95 % | 55 / 78 → 69 / 90 % |
| MIT-BIH DS2 | 89 / 94 → 96 / 96 % | 5 / 35 → 13 / 59 % (ohne Person 232: 50 / 53 %) |
| INCART | 92 / 95 → 96 / 99 % | 30 / 60 → 84 / 80 % |
| SVDB | 70 / 69 → 84 / 89 % | 22 / 75 → 63 / 80 % |
| Fantasia, gesund, liegend, 76 h | 68 / 66 → 62 / 71 % | 45 / 76 → 60 / 62 % |

- **Vorhofflimmern (AFDB):** 92 von 101 Fenstern als unregelmäßig erkannt, bei denselben Patienten ohne Flimmern 18 von 385 (3.25: 56).
- **Falsche Meldungen bei Gesunden je Stunde:** im Alltag (NSRDB) 0,4 breitere und 0,9 normal geformte, liegend (Fantasia) 2,5 und 3,9.
- **Laufende Ansicht:** Mit nur einem oder zwei Schlägen danach findet sie breitere zu 93 % (96 % richtig), normal geformte zu 61 % (74 % richtig).

**Warum 3.25 so viel übersah:** Viele frühe Schläge hintereinander galten als „unregelmäßiger Rhythmus“, und dort zählen frühe Schläge mit normaler Form
nicht. Deshalb fehlten auch deutlich zu frühe. Außerdem wurden hohe T-Wellen mancher Personen als breitere Schläge gezählt.

### Einzelne breitere Schläge brauchen einen Beleg (App 3.30)

Bewegung verformt oft einen normalen, pünktlichen Schlag. Ein einzelner breiterer zählt deshalb nur, wenn er früh kommt (unter 87 % des Üblichen) und eine
Pause folgt (über 110 %), wenn ein anderer breiter ihm ähnlich sieht (Korrelation ab 0,9) oder wenn er zu einer Serie ab 3 gehört. Sonst ist er „nicht einzuordnen“.

| Sammlung, breitere | 3.27: gefunden / richtig | 3.30: gefunden / richtig | falsche, 3.27 → 3.30 |
|---|---|---|---|
| European ST-T | 94,8 / 70,3 % | 94,0 / 73,5 % | 1428 → 1211 |
| MIT-BIH DS1 | 95,8 / 97,2 % | 95,5 / 97,5 % | 89 → 80 |
| MIT-BIH DS2 | 96,3 / 97,2 % | 96,0 / 98,0 % | 78 → 55 |
| SVDB | 89,2 / 92,3 % | 88,3 / 93,1 % | 499 → 440 |
| Fantasia | 77,8 / 71,3 % | 77,3 / 76,1 % | 226 → 175 |
| NSRDB (nur 8 echte) | 5 von 8 | 2 von 8 | 12 → 1 |

Mit den Sammlungen außer European ST-T wurde auch gelernt, die Werte dort sind daher zu gut; es zählt der Unterschied. Die Tabellen oben gelten für 3.27.
European ST-T ist seit dieser Änderung keine unbenutzte Prüfung mehr. Long-Term AF wurde nicht noch einmal gerechnet. Selten und einzeln auftretende breitere
Schläge ohne Pause danach übersieht die App jetzt eher.

### Andere Verfahren

Ein fertiges Verfahren, das besser ist, ohne Internet läuft und dessen Lizenz passt, haben wir nicht gefunden: OSEA (LGPL), ecgpuwave (GPL), Construe (AGPL) und die Arbeit
von Mondéjar-Guerra (GPLv3) passen nicht zu einer Übernahme, HeartKit wurde mit Daten gelernt, die keine freie Nutzung erlauben, NeuroKit2 (MIT) ordnet Schläge nicht
in breit und normal ein. In Studien mit getrennten Personen liegen normal geformte Extraschläge meist bei 75 bis 80 % gefunden und 75 bis 90 % richtig
(PMC4085082, PMC7924512, PMC8181174, PMC12845891, arXiv 1609.05632; teils nur in Zusammenfassung gelesen). Einzelne Arbeiten nennen mehr (arXiv 1812.07421).

## Laufende Ansicht in Bewegung (App 3.26)

Regel (`docs/ekglive.js`): Meldet der Gurt Bewegung, wird eine Stelle nur beurteilt, wenn in den 2 s davor und danach zusammen höchstens 0,5 s
gestört sind. Frühe Schläge mit normaler Form bleiben dort ohne Zeichen. Aufruf: `node tools/ecg_motion_eval.mjs ORDNER [--pruefung]`.
Eingestellt an Personen 1–11 und DS1, geprüft an Personen 12–22, `wrist` und DS2. Zahlen mit der Erkennung aus 3.27; DS2 gehört dort zu den Lerndaten.

| Echte Aufnahmen Gesunder | beurteilte Schläge | falsche Markierungen |
|---|---|---|
| Gehen, Personen 1–11, 1,5 h | 63 % | 1 |
| Gehen, Personen 12–22, 1,5 h | 79 % | 2 |
| Laufen, Personen 1–11 / 12–22, je 1,5 h | 45 % / 61 % | 3 / 2 |
| Gehen auf dem Laufband (`wrist`), 6 Personen, 0,6 h | 9 % | 1 |

Beim Gehen waren bei 11 von 22 Personen mindestens 90 % der Schläge beurteilbar, bei 3 fast keine. Ohne die Regel wären es mit der Erkennung aus 3.26 bei Personen 1–11 12 falsche statt 3 gewesen.

DS2 mit zugemischter Gehstörung (Geh-EKG der Personen 12–22 ohne mittlere Herzaktion, nach Höhe der R-Zacke skaliert): 70 % der Schläge gelten als
gestört. 163 von 1066 breiteren frühen Schlägen wurden markiert, bei 8 falschen (95 % der Markierungen richtig). Von den nicht als gestört geltenden
breiteren waren es 163 von 188. Die zugemischte Störung ist eher zu stark, weil Reste der Herzaktion darin bleiben.
Keine dieser Aufnahmen stammt von einem Polar H10; wie oft das EKG damit beim Gehen lesbar ist, ist offen.

## Grenzen dieser Prüfung

- Keine Aufnahme stammt vom Polar H10 oder einem Brustgurt, viele stammen von Herzkranken. Wie gut die App bei einer bestimmten Person trifft, bleibt offen.
- Etwa jeden dritten Extraschlag mit normaler Form und die meisten Serien solcher Schläge übersieht die App. Sehr frühe breitere Schläge auf der T-Welle können als doppelte Zacke wegfallen, seit 3.32 nur noch ohne Pause danach oder bei unruhigem Takt davor.
- Wer sehr viele Extraschläge hat, bestimmt die Zahlen einer Sammlung stark (DS2: Person 232).
- Mindestlängen und die 5 %, ab denen Extraschläge „häufig“ heißen, sind eigene Festlegungen, keine Leitlinienwerte.
- Eine Ableitung mit 130 Hz und Filter bis 35 Hz taugt nicht für ST-Strecke, QT-Zeit, Infarkt oder die Art einer Rhythmusstörung.

## Quellen

Daten von PhysioNet (Goldberger et al., Circulation 2000; 101: e215), Sammlungen `mitdb`, `svdb`, `incartdb`, `fantasia`, `nsrdb`, `afdb`, `edb`, `ltafdb`,
laut PhysioNet unter Open Data Commons Attribution (ODC-By 1.0). Die Aufnahmen selbst liegen nicht in diesem Repository.

Beim Planen online gelesen, teils nur in Auszügen: ESC-Leitlinie Synkope 2018 (Pausen über 3 s, unter 40/min im Wachen); ACC/AHA/HRS Bradykardie 2018
(unter 50/min); ESC Vorhofflimmern 2024 (mindestens 30 s in einer Ableitung, ärztlich bestätigt); ESC Ventrikuläre Arrhythmien 2022;
EHRA zu Extrasystolen (PMC11636573) und zu digitalen Geräten 2022 (PMC11636571); AHA/ACC/HRS EKG-Technik 2007 (Bandbreite, Filter);
Polar H10 gegen 12-Kanal-EKG (Sensors 2022, 22, 6536); Deutsche Herzstiftung (Notruf 112).
