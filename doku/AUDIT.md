# Unabhängiges technisches und physiologisches Audit der EKG-/HRV-Auswertung

Stand: Dezember 2026, Analyse-Version 3.2.0, App 2.3.0. Dieses Dokument enthält **keine** Messdaten und keine
personenbezogenen Angaben; reale Aufnahmen wurden nur lokal und lesend verarbeitet, nichts wurde hochgeladen oder
committet. Reproduktionsskripte liegen unter `tools/audit/` und benutzen ausschließlich synthetische Signale.

**Grundsatz:** Die Python-Referenz `reference/kardio_report.py` und die Paritätstests gelten hier nicht als
Wahrheit. Prüfmaßstab waren die Definitionen aus der Literatur, eine unabhängige Nachrechnung mit NumPy/SciPy und
NeuroKit2 (nicht die Referenzskript-Funktionen) sowie der Vergleich mit dem Gurt selbst.

## Was tatsächlich geprüft wurde – und was nicht

| Prüfung | Stand |
|---|---|
| `npm test` | bestanden (82/82 nach den Ergänzungen dieses Audits) |
| `npm run test:e2e` | **nicht ausgeführt** |
| Reale Aufnahmen | 5 Dateien (Einzelexporte der App 2.2/2.3): 1 leer (abgebrochen), 4 auswertbar: 2 Ruhe/Atemübung (5–6 min), 2 Aktivität/Gehen (26–31 min) |
| Unabhängige Referenz (zweites EKG, Atemgurt, manuell annotierte R-Zacken) | **nicht vorhanden** |
| Stehtest, Extrasystolen-Morphologie, Paketlücken in realen Daten | **nicht in den realen Dateien** (0 Lücken, 0 Reconnects in allen vier); nur synthetisch geprüft |
| `reference/kardio_report.py`, `live.js`, `breath.js`-Logik, `views.js`, e2e | nur gelesen bzw. nicht im Detail geprüft |

Reale Daten erlauben nur die Ebenen 1 (numerische Korrektheit) und teilweise 2 (Gurt gegen eigenes EKG-Signal).
Ebene 3 (physiologische/klinische Validität) wird durch dieses Audit **nicht** belegt.

## Umsetzungsstand (nach Einarbeiten von `main` 2.4.0 und diesem Branch)

| Befund | Stand |
|---|---|
| 1 EDR unter 0,1 Hz | auf `main` bereits behoben (Suchband 0,05–0,5 Hz); Regressionstest in `tests/unit/audit.test.js` ergänzt |
| 2 Kohärenz bei wenigen Segmenten | behoben: erst ab 6 Segmenten (Analyse 3.4.0) |
| 3 EKG-Lücken | auf `main` bereits behoben (`ecgSlots`, Auswertung je lückenlosem Abschnitt); `tools/audit/gaps.mjs` bestätigt Versatz 0,00 s |
| 4 Roh-RR in Stehtest/Pulstrend | Stehtest auf `main` bereits behoben; Pulstrend in 3.4.0 |
| 6 Sinusrhythmus-Satz | auf `main` bereits entschärft |
| 7 Vorhof/Kammer | behoben: „QRS ähnlich/abweichend“ |
| 8 PNS/SNS | Beschreibung angepasst; Formeln unverändert |
| 10 α1 0,75 | Hinweis ergänzt; Methode (Trendbereinigung wie Kubios) auf `main` bereits vorhanden |
| 5, 9, 11, 12 | offen bzw. nur dokumentiert (Zeitachse `time_s`, LF/HF-Ausblendung, Validierung der Korrektur beim Gehen) |
| zusätzlich | Stressindex/SDNN durch die Trendbereinigung von 2.4.0 verfälscht (gemeldet vom Nutzer, reale Aufnahme 225 statt 112): behoben |

## A. Zusammenfassung

- **Solide (belegt):** BLE-Dekodierung (RR in 1/1024 s, Flags, 24-Bit-Vorzeichen, Zeitstempel des letzten Samples) stimmt
  mit der Spezifikation überein. Die Zeitbereichs- und Spektralkennwerte aus der RR-Folge stimmen mit einer unabhängigen
  Nachrechnung überein (RMSSD 43,17 gegen 43,18 ms, SDNN 71,855 gegen 71,856 ms, LF/HF, DFA α1 auf 3 Stellen; kleine
  Abweichungen nur durch den Fensterrand). Die geschätzte Abtastrate ist stabil (129,752–129,755 Hz, Streuung der
  Paketabstände 0,03 ms); 0 Paketlücken in allen realen Aufnahmen.
- **Erhebliche Unsicherheit:** Atemfrequenz/Kohärenz aus dem EKG (Befunde 1–2), Verarbeitung von EKG-Lücken (3), Aussagen
  zu Rhythmus, Extraschlag-Art und autonomer Aktivität (6–9), DFA α1 als Schwellenmaß (10).
- **Größter Einfluss auf angezeigte Werte:** Befund 1 (Atmung unter 6/min wird falsch als gültig gemeldet; 5/min, also
  4/8-Atmung, wird als 6,1/min angezeigt) und Befund 2 (Kohärenz ≡ 1,0 bei kurzen Fenstern).
- Die HRV-Hauptwerte (Puls, RMSSD, SDNN) sind bei sauberen Aufnahmen belastbar. Bei Bewegung (Gehen: ca. 5 % der
  Schläge markiert) hängt alles an der Artefaktkorrektur, die nur teilweise unabhängig bestätigt werden konnte.

## B. Befunde nach Priorität

Einstufung der Art: **I** Implementierungsfehler, **M** fragwürdige Methodenentscheidung, **D** Datenqualität,
**O** offen.

### 1. EDR-Atemfrequenz: Suchbereich 0,1–0,5 Hz schließt langsame Atmung aus – Hoch (I/M)
- Code: `docs/analysis/ecg.js`, `ecgAnalysis`: `fe[i] >= 0.1 && fe[i] <= 0.5`, Auflösung `4 Hz / 512` = 0,0078 Hz.
- Erwartung: Die App bietet Muster mit 5/min (4/8) und 6/min (4/6) an (`breath.js`); 5/min = 0,083 Hz liegt außerhalb.
- Reproduktion (`node tools/audit/edr_coh.mjs`, synthetisch, 300 s, Atmung an RR und R-Amplitude gekoppelt):
  Soll 4/min → Ist 13,6 (als ungültig verworfen); Soll 5/min → **6,09 und als gültig ausgegeben**; Soll 5,5 → 6,09;
  Soll 6 → 6,09; 7 → 7,03; 12 → 12,19; 15 → 15,00; 28 → 28,1; 35 → 30,0 (Obergrenze).
- Auswirkung: Bei 4/8-Atmung wird eine falsche Atemfrequenz (+22 %) angezeigt; daraus hängen „Atmung langsamer als 9/min“,
  RSA-Hub und die Einordnung von LF/HF ab. Bei den realen 6,67/min-Aufnahmen ist das Ergebnis (6,56) plausibel, aber auf
  das untere Bandende gedrückt und auf das 0,47/min-Raster quantisiert.
- Vorschlag: Suchbereich 0,05–0,5 Hz; Mindestdauer so, dass mindestens ca. 5 Zyklen der unteren Grenze enthalten sind
  (60 s / 3 min bei 0,05 Hz → 5 Zyklen = 100 s); Ergebnis nur als „gemessene Frequenz“ ausgeben, getrennt von der
  vorgegebenen Kadenz. Bei einem Maximum am Bandrand „nicht eindeutig“ melden.
- Regressionstest: EDR-Test mit 4,5/5/6/7/12/20 pro min; Ist innerhalb ±0,5/min bzw. „ungültig“, nie ein Randwert als gültig.
- Unsicherheit: Die R-Amplituden-Modulation (EDR) am H10 ist lagen- und haltungsabhängig; reale Referenz (Atemgurt) fehlt.

### 2. Kohärenz Atmung–Herzfrequenz degeneriert bei wenigen Welch-Segmenten – Hoch (I)
- Code: `ecg.js`: `coherence(…, 4, Math.min(256, eg.length))`, `noverlap = nperseg/2`; `ecgAnalysis` läuft schon ab 60 s.
- Reproduktion (nicht gekoppeltes RR, nur die R-Amplitude folgt der Atmung): Fensterlänge 61/70/90 s → Kohärenz **1,00 in
  allen 6 Läufen** (ein Segment); 120 s → 0,16–0,90; 180 s → 0,12–0,67; 300 s → 0,05–0,33; 600 s → 0,01–0,14.
- Auswirkung: Spalte „kohaerenz“ (und `breath_coh`) kann bei Aufnahmen unter ca. 2–3 min einen scheinbar perfekten Wert
  zeigen. Reale Aufnahmen (300 s): 0,84 und 0,88 bei 8 Segmenten, dort methodisch zulässig.
- Vorschlag: Kohärenz nur ab ≥ 6 Segmenten (effektiv) ausgeben, sonst `NaN`/„zu kurz“; Signifikanzschwelle
  `1 − α^(1/(K−1))` mitführen; Wert nie ohne Segmentzahl anzeigen.
- Regressionstest: Fenster 61–120 s, ungekoppelt → `NaN` oder Qualitätsflag; 600 s gekoppelt → hoher Wert.

### 3. EKG-Lücken: Zeitachse geht in der Analyse verloren – Hoch (I), in realen Daten nicht aufgetreten
- Erfassung/Export sind in Ordnung: `recordEcg` erhöht `rec.seq` um die fehlenden Samples, `ownFiles` schreibt `time_s`
  mit Sprung, `ecg_packets.csv` hat `missing_before`. `parseEcg` liest `time_s` ein, `analyseRecording` verwirft es:
  `ecgAnalysis` bekommt nur `ecg_uV`, alle Zeiten sind `Index/fs`.
- Reproduktion (`node tools/audit/gaps.mjs`): Nach einer Lücke von 3/8/30 s liegen alle späteren R-Zacken um genau die
  Lückenlänge zu früh. Die Zuordnung RR↔EKG (`estimateRrEcgMap`, ein einziger Versatz) erreicht dann nur 212/324 bzw.
  208/324 bzw. **0/324** Treffer; damit werden Extraschläge (`classifyEctopic`) dem falschen EKG-Schlag zugeordnet.
  EDR und Hochpass interpolieren/filtern über die Naht, als gäbe es sie nicht (in der synthetischen Prüfung ohne
  Fehlschläge an der Naht, mit realistischen Drifts nicht untersucht).
- Auswirkung: EDR-Atmung, RSA, QRS/P-Median und Extraschlag-Einordnung nach einer Lücke; HRV aus dem Gurt-RR ist nicht betroffen.
- Vorschlag: Aufnahme am Sample-/Zeitstempel in zusammenhängende Abschnitte teilen, je Abschnitt filtern/detektieren
  (Abschnitt < ca. 10 s verwerfen) und Peaks mit absoluter Zeit weiterführen; EDR je Abschnitt oder mit Lücke (nicht
  interpolieren).
- Regressionstest: synthetisches EKG mit Lücke, Peak-Zeiten nach der Lücke stimmen auf ±1 Sample.

### 4. Roh-RR statt bereinigter RR in `standTest` und `hrTrend` – Mittel (M)
- Code: `auswertung.js` ruft `standTest(rr, standAt)` und `hrTrend(win.raw…)`; alle übrigen Kennwerte laufen auf
  `rrClean`. Mittelung ist ein Mittel der Schlag-für-Schlag-Frequenz (jeder Schlag gleich gewichtet).
- Reproduktion (`node tools/audit/raw_vs_clean.mjs`, synthetisch, Soll-Anstieg 20 bpm): mit einem verpassten und einem
  doppelt erkannten Schlag im 3-min-Fenster: Roh **+23,3**, bereinigt +20,1, ohne Fehler +20,1 bpm.
- Auswirkung: Ein einzelner Messfehler verändert den Anstieg um mehrere bpm (±15-s-Fenster, ca. 30 Schläge).
- Der Hinweis, dass die Python-Referenz das ebenso macht, ist keine Begründung. Vorschlag: auf `rrClean` (Zeitachse der
  bereinigten Folge) umstellen oder mediane Frequenz verwenden; markierte Schläge im Fenster ausweisen.
- Regressionstest: wie das Skript, Toleranz ±1 bpm.

### 5. Kein Gurt-/EKG-Zeitbezug in der Zeitachse (RR vs. EKG) und nominale 130 Hz in `time_s` – Niedrig bis Mittel (D)
- Real gemessen: Die RR-Achse (`t_ms`, beginnt nach dem verworfenen ersten RR) liegt gegenüber dem EKG um **1,1 bis 2,7 s**
  versetzt (konstant auf etwa 0,05 s je Aufnahme; `estimateRrEcgMap` findet das). Der Skalenfaktor wird nur in Schritten
  von 0,05 % gesucht (bei 30 min = 0,9 s).
- `ecg_raw.tsv:time_s` ist `Index/130`, das EKG läuft real mit 129,755 Hz: nach 311 s fehlen 0,6 s, nach 30 min 3,4 s
  gegenüber der echten Zeit. Die Analyse nutzt die geschätzte Rate, ein externer Leser von `time_s` nicht.
- Vorschlag: `time_s` mit `fsEst` schreiben (oder als „nominell“ kennzeichnen) und `ecg_sampling_rate_estimated_hz`
  dokumentieren; Skalenraster feiner (oder Regression über Treffer).

### 6. „P-Welle sichtbar, das passt zu normalem Sinusrhythmus“ – Mittel (M)
- Code: `auswertung.js`, Klartext. `CHANGELOG 2.2.0` verspricht, „Sinus“ durch vorsichtigere Formulierungen zu ersetzen;
  der Satz steht noch im Code.
- Erwartung: Eine P-ähnliche Welle in einem Medianschlag einer H10-Ableitung belegt keinen Sinusrhythmus (Ableitung,
  Ausrichtung, Mittelung, Artefakte; kein 12-Kanal-EKG). Vorschlag: „In der gemittelten Schlagform ist eine P-ähnliche
  Welle erkennbar.“ ohne Rhythmusaussage.

### 7. Extraschlag-Einordnung „eher Vorhof / eher Kammer“ – Mittel (M)
- Code: `classifyEctopic`: Korrelation des QRS mit dem Median-QRS, Schwelle 0,9. Reale Beobachtung: Bei Bewegung fällt alles
  auf „unklar“ (kein EKG-Ergebnis); bei Ruhe gab es keine Extraschläge, die Schwelle wurde real nicht geprüft.
- Eine breite Form kann auch aberrante Leitung sein, ein schmaler QRS auch eine junktionale/septale Quelle. Vorschlag:
  neutral „QRS ähnlich/abweichend vom Referenz-QRS“, „möglicher vorzeitiger Schlag“, „nicht sicher klassifizierbar“.
- Stand 3.11.0: Auf Wunsch wieder „eher Kammer / eher Vorhof / unklar“, jetzt nach Breite und Ähnlichkeit (`beatForm` in `beatcheck.js`),
  mit EKG-Ausschnitt und dem Hinweis „keine Diagnose“. Die genannten Grenzen gelten weiter.

### 8. PNS-/SNS-Index und „Vagus-Aktivität“ – Mittel (M)
- Code: `hrv.js` `pnsSns` (z-Werte gegen feste Referenz), Klartext „Vagus-Aktivität: RMSSD …“. Abgeleitete Indizes, keine
  direkte Messung autonomer Aktivität; die Referenzwerte (Nunan et al. 2010: RMSSD 42 ± 15 ms) stammen aus Ruhemessungen
  überwiegend jüngerer Gesunder. Vorschlag: „Index aus HRV-Werten (kein direktes Maß)“, Referenzherkunft nennen.

### 9. LF, HF, LF/HF – Mittel (M), von der App teils bereits abgemildert
- Frequenzbänder 0,04–0,15/0,15–0,40 Hz entsprechen dem Task-Force-Standard (Camm 1996). LF/HF ist kein valider
  Sympathovagal-Quotient (Billman 2013). Die App warnt bereits bei Atmung < 9/min. Real bestätigt: bei 6,7/min Atmung LF = 2840,
  HF = 150 ms² (LF/HF 18,9), 5-min-Ruhe: Spektrumsspitze bei 0,008 Hz (VLF/Trend), also im Kurzzeitfenster nicht
  interpretierbar. Vorschlag: LF/HF nur mit gemessener Atemfrequenz ≥ 9/min und ≥ 2 min Fenster anzeigen; sonst Wert
  ausblenden statt Hinweis. Die Welch-Segmente sind 128 s lang; bei 5 min ergeben sich nur etwa 6 überlappende Segmente, die LF-Schätzung ist also grob.

### 10. DFA α1 und der Wert 0,75 als VT1-Näherung – Mittel (M)
- Code: `hrv.js` `dfaAlpha1` (Skalen 4–16, lineares Detrending je Box, kein Glättungsprior-Detrending), `walk.js`.
- Rogers et al. (2021, Eur J Appl Physiol) und Gronwald/Hoos: α1 ≈ 0,75 als erste Schwelle (HRVT1) an gesunden, trainierten
  Personen bei stufenweiser Belastung (Laufen/Rad), mit Artefaktrate < 5 % und Kubios-Glättungsprior-Detrending; Streuung
  zwischen Personen und Protokollen ist groß. Auf Spaziergängen bei 90 bpm ist α1 nicht „im Schwellenbereich“. Real: α1 im
  Gehen im Median 1,44 (sehr hoch; Nicht-Stationarität und Schritt-/Atemkopplung erhöhen α1 ohne Detrending).
- Vorschlag: α1 nur als beschreibendes Maß, nicht als Schwellenpuls für die eigene Person; Detrending nach Tarvainen 2002
  ergänzen und α1 mit/ohne vergleichen.

### 11. Artefaktkorrektur in Bewegung nur teilweise bestätigt – Mittel (O/D)
- Real (Gehen, 26 min): 122 von 2379 Schlägen (5,1 %) markiert (42 verpasst, 12 zusätzlich, 14 Extraschlag-Muster,
  54 lang/kurz). Gegenprobe mit dem eigenen EKG (R-Zacken): bei 24 von 42 „verpassten“ Schlägen liegt genau **eine**
  R-Zacke zwischen den beiden Gurt-Schlägen, die Korrektur ist dort gestützt; bei 3 ist keine R-Zacke dazwischen (dort könnte
  das lange RR echt sein); der Rest ist unentscheidbar, weil das EKG beim Gehen selbst gestört ist (218 Samples an der
  Sättigungsgrenze ±19,5 mV; Erkennung gegen den Gurt nur zu 72–98 % je 2-min-Fenster).
- Ohne manuell annotierte R-Zacken bleibt offen, ob zu viel oder zu wenig korrigiert wird. Das Extraschlag-Muster
  (`findExtrasystoles`: < 0,8·Median, danach > 1,05·Median) ist eine eigene, nicht literaturbasierte Regel.
- Vorschlag: Korrigierten Anteil in der Ansicht ausweisen und Kennwerte ab ca. 5 % „nicht ausreichend belastbar“.

### 12. Weiteres (Niedrig)
- `writeToDir` verschluckte jeden Fehler → Meldung „Backup konnte nicht geschrieben werden“ ohne Ursache; in diesem
  Branch behoben (Fehlername wird angezeigt, Wiederholung mit Neuanlegen). Siehe unten.
- EKG-Sättigung (±19,5 mV) und lange konstante Abschnitte beim Gehen werden nicht markiert.
- Nach einem Reconnect wird der erste RR-Wert nicht verworfen (`skipFirstRr` nur beim Start); ob der Gurt dann Altwerte
  sendet, ließ sich ohne Daten mit Reconnect nicht prüfen.
- ECG-abgeleitete RR (130 Hz) haben eine Streuung von ca. 3 ms gegenüber dem Gurt (reale Aufnahmen, SD 2,9–3,8 ms,
  max. 7,6 ms in Ruhe): als Quelle für RMSSD ungeeignet; die App nutzt sie dafür nicht (richtig).

## C. Reale Datensätze (anonymisiert)

| Typ | Dauer | RR | EKG-Samples | Rate (Hz) | Lücken / Reconnects | markierte RR | Auffälligkeiten |
|---|---|---|---|---|---|---|---|
| Atemübung (Seufzen 2/1/6 s) | 6 min | 394 | 46 720 | 129,755 | 0 / 0 | 0 | sauber; Atmung 6,56/min (Kadenz 6,67), Kohärenz 0,88 |
| Ruhe, liegend | 5 min | 348 | 40 369 | 129,752 | 0 / 0 | 2 lang/kurz | sauber; Atmung 15/min, Kohärenz 0,84 |
| Aktivität „sonstiges“ | 31 min | 1715 | 238 637 | 129,755 | 0 / 0 | 1 Extraschlag, 11 lang/kurz | App 241 s im Hintergrund, ohne Datenverlust |
| Gehen | 26 min | 2379 | 205 568 | 129,754 | 0 / 0 | 122 (5,1 %) | App 642 s im Hintergrund; Sättigung 218 Samples; RR bis 4,7 s und ab 255 ms |
| Gehen (abgebrochen) | 0 s | 0 | 0 | – | – | – | leer (Seite geschlossen) |

Beobachtungen aus realen Daten (nicht aus Synthetik): 4 von 4 verwertbar; keine Paketlücken; Gurt-RR und EKG-R-Zacken
stimmen in Ruhe bei 393/394 bzw. 344/348 Schlägen überein (±30 ms nach Versatz); Hintergrundphasen der App
(bis 615 s) führten hier zu keinem Datenverlust. Synthetische Ergebnisse (Befunde 1–4) sind getrennt davon zu lesen.

## D. Bewertung der Bereiche

| Bereich | Einschätzung |
|---|---|
| ECG-Erfassung | technisch plausibel, an realen Daten gestützt (Rate, Zeitstempel, 0 Lücken); Lückenfall nur synthetisch |
| R-Peak-Erkennung | in Ruhe plausibel und gegen Gurt/Elgendi/Hamilton bestätigt; bei Bewegung unzureichend validiert |
| RR-Korrektur | grundsätzlich plausibel (Lipponen & Tarvainen 2019), bei hoher Artefaktrate unzureichend validiert |
| HRV (Zeitbereich) | technisch plausibel, unabhängig nachgerechnet |
| Frequenzanalyse | grundsätzlich plausibel; Interpretation (LF/HF) methodisch fragwürdig bei langsamer Atmung |
| Atmung/EDR | methodisch fragwürdig im Suchbereich (Befund 1) |
| Kohärenz | nachweislich fehlerhaft bei < 3 Segmenten (Befund 2) |
| Orthostase | Rohdatenbezug fragwürdig (Befund 4); mit realen Daten nicht beurteilbar (keine Stehtest-Aufnahme) |
| Gehen/DFA | grundsätzlich plausibel, Schwellenaussage nicht validiert |
| Morphologie | methodisch fragwürdig in der Benennung |

## E. Top 5 Maßnahmen
1. Kohärenz nur ab ausreichender Segmentzahl (Befund 2): kleiner Eingriff, behebt scheinbare Perfektion.
2. EDR-Suchbereich auf 0,05–0,5 Hz, Randmaximum kennzeichnen (Befund 1).
3. Analyse mit absoluter Zeit/Lückenabschnitten (Befund 3).
4. Stehtest und Pulstrend auf bereinigte RR (Befund 4).
5. Formulierungen entschärfen (Sinusrhythmus, Vorhof/Kammer, Vagus-Aktivität, α1-Schwelle; Befunde 6–10).

## F. Grenzen der Untersuchung
- Nur 4 verwertbare reale Aufnahmen einer Person; kein Stehtest, keine Extrasystolen, keine Paketlücken, keine Reconnects.
- Keine unabhängige Referenz (Zweit-EKG, Atemgurt, Annotation): Genauigkeit des H10-Signals ist nicht belegt, nur Konsistenz.
- Alle Aussagen zu Rhythmus, Extraschlag-Art, autonomer Aktivität und VT1 sind Plausibilitätsprüfungen, keine Validierung.
- Die Python-Referenz wurde nicht als Maßstab, `neurokit2` nur als Gegenprobe verwendet.

## Backup-Fehler (gemeldet während des Audits)
Gemeldet: Erlaubnis-Abfrage erscheint, danach „Backup konnte nicht geschrieben werden“. Ursache im Code: `writeToDir`
fing jede Ausnahme und lieferte nur `false`; die tatsächliche Fehlermeldung des Browsers war nicht sichtbar. Ohne Gerät
nicht reproduzierbar. Änderung: Fehlername/-text erscheint in der Meldung, ein zweiter Versuch löscht die alte
`hrv-backup.zip` und legt sie neu an; Tests mit einer Attrappe des Ordner-Handles. Falls die Meldung dennoch erscheint,
bitte den neuen Fehlernamen mitteilen (z. B. `NotAllowedError`, `NoModificationAllowedError`, `QuotaExceededError`).

## Quellen
- Task Force of the ESC/NASPE (1996): Heart rate variability – standards of measurement. Circulation 93:1043.
- Lipponen & Tarvainen (2019): A robust algorithm for heart rate variability time series artefact correction. J Med Eng Technol 43:173.
- Nunan, Sandercock, Brodie (2010): A quantitative systematic review of normal values for short-term HRV. PACE 33:1407.
- Billman (2013): The LF/HF ratio does not accurately measure cardiac sympatho-vagal balance. Front Physiol 4:26.
- Rogers, Giles, Draper, Hoos, Gronwald (2021): Detection of the first ventilatory threshold using DFA α1. Eur J Appl Physiol 121:… (Details bitte prüfen).
- Tarvainen, Ranta-aho, Karjalainen (2002): An advanced detrending method with application to HRV analysis. IEEE TBME 49:172.
- Bauer et al. (2006): Deceleration capacity of heart rate. Lancet 367:1674.
- Welch (1967); Carter, Knapp, Nuttall (1973) zur Kohärenzschätzung mit wenigen Segmenten.
Die genauen Seitenzahlen wurden hier aus dem Gedächtnis angegeben und nicht online verifiziert (Netzwerk eingeschränkt); vor einer Zitierung prüfen.
