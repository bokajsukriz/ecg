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
