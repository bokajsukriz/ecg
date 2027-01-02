# Parität der JS-Auswertung mit dem Referenzskript

Quelle aller Definitionen: `reference/kardio_report.py` (Version 3.3, `ANALYSIS_VERSION = "3.3.0"`, gleich
`ANALYSIS_VERSION` in `docs/analysis/auswertung.js`) mit NeuroKit2 0.3.0, SciPy 1.18.1,
NumPy 2.5, Pandas 3.1 (`tools/requirements-reference.txt`). Die JS-Portierung liegt in `docs/analysis/`.

## Ergebnis

| Prüfung | Fälle | Ergebnis |
|---|---|---|
| `tests/fixtures/synthetic/*.zip` gegen `expected_values.json` | 9 | alle Kennzahlen innerhalb der Toleranzen |
| synthetische Härtefälle `tools/make_stress.py` (lokal, siehe „Härtefälle lokal prüfen“; bis Dezember 2026 als CI-Job `paritaet-erweitert`) | 26 Ruhe/Stehtest/Übung + 8 Gehen | alle Kennzahlen innerhalb der Toleranzen |

Die Fixtures enthalten 6 Ruhe-/Stehtest-Aufnahmen (`synth_08`: Stehtest mit 8-s-Signallücke) und 3 Spaziergänge
(`synth_06`, `synth_07`, `synth_09`: Startstörung, Sitzpause, Signallücke).

Tatsächliche Abweichung: Bei allen Kennzahlen liegt sie unter der Rundung der Sollwerte (3 Nachkommastellen),
also weit innerhalb der Toleranzen. Extraschlag-Indizes, Messfehler, Zahl der R-Zacken, Auswertefenster,
P-Welle und unruhiger Start stimmen exakt. Keine Toleranz musste aufgeweitet werden.

Über die Datei hinaus prüft der Test streng (siehe `tests/parity/expected.js`): `anzahl_rr`,
`extraschlag_rr_indizes`, `messfehler`, `auswertefenster_s`, `ekg_r_zacken`, `startdrift` exakt;
`ln_rmssd` ±0,01; `vlf` ±10 %; `lfnu`/`hfnu` ±1; Pulstrend ±0,05. Ab 3.3 zusätzlich exakt:
`extraschlag_form` (nur wenn die App die 1:1-Zuordnung RR ↔ EKG der Referenz nutzt, siehe unten), `ekg_luecken`,
`rr_luecken`, `kontaktverlust`, `qualitaet_unsicher`, `frequenz_unsicher`, beim Gehen
`dfa_a1_unabhaengig_unter_075`; `ekg_luecken_s` und `korrigiert_anteil_pct` ±0,001, `ekg_fehlend_anteil` ±0,0001.

### Gehen (`analysis/walk.js`, entspricht `walk_analysis`/`analyse_walk`)

Geprüft werden alle Werte aus `make_expected.py`: Gehdauer, Beginn des gleichmäßigen Abschnitts, Puls je Minute,
gleichmäßig, Spitze (10-s-Mittel), Zeit über der Grenze, Erholung 60/120 s, α1 je Fenster (gleiche Anzahl und
Lage), α1-Median/-Minimum/-Anteil unter 0,75, Schwellenpuls und r². Größte gemessene Abweichung: Puls 0,005/min,
α1 0,0005, Schwellenpuls 0,05/min (jeweils Rundung der Sollwerte); Zeit über der Grenze, Fenster und Zählwerte
exakt. Die 8 Härtefälle decken kurze Spaziergänge (unter 180 s, kein α1-Fenster), fehlende Erholung (0–30 s),
keine Pulsgrenze, Extraschlag-Muster und verpasste Schläge ab.

Wichtig für die Gleichheit: pandas `rolling(10, center=True, min_periods=1)` hat bei geradem Fenster den Bereich
[i−5, i+4]; das 1-s-Raster reicht bis ⌊letzter Schlag⌋; die Fensterstarts sind `np.arange(0, Ende − 120 + 1e-9, 30)`;
markierte Schläge werden auf der Roh-Zeitachse `t_ms` gezählt, die Fenster aber auf der bereinigten Zeitachse.

## Portierte Bausteine und worauf es ankam

| Referenz | JS | Details für exakte Gleichheit |
|---|---|---|
| `nk.signal_fixpeaks(method="Kubios")` | `analysis/fixpeaks.js` | `pandas.rolling(center=True, min_periods=1)` mit geradem/ungeradem Fenster ([i−⌊w/2⌋, i−⌊w/2⌋+w−1]), lineare Quantile, `np.pad(…, "reflect")`, NaN-Verhalten von `np.max`, die doppelte Erhöhung von `i` in der Kandidatenschleife, Abschneiden (`astype(int)`) beim Einfügen/Verschieben |
| `np.round` in `artifact_check` | `roundHalfEven` | Rundung auf gerade Zahl statt `Math.round` |
| `nk.ecg_clean(method="neurokit")` | `ecgClean` | Butterworth-Hochpass 0,5 Hz 5. Ordnung als `sosfiltfilt`; Netzfilter `filtfilt(ones(int(fs/50)), [len])` |
| `nk.ecg_peaks(method="neurokit")` | `ecgPeaks` | `np.rint` für Fensterlängen, `uniform_filter1d(mode="nearest")`, Prominenzen wie `scipy.signal.peak_prominences` |
| `scipy.signal.butter` + `filtfilt`/`sosfiltfilt` | `butterSos`, `sosfiltfilt` | bilineare Transformation mit Vorverzerrung; Anfangszustand wie `sosfilt_zi`; ungerade Randfortsetzung, `padlen` nach scipy-Formel (stimmt für alle hier benutzten Filter mit `filtfilt(b, a)` überein) |
| `scipy.signal.welch`, `coherence` | `welch`, `coherence` | periodisches Hann-Fenster, Mittelwertabzug je Segment, Dichte-Skalierung, Verdopplung außer DC/Nyquist |
| `scipy.signal.find_peaks` | `findPeaks` | Plateau-Mitte abgerundet; erst `distance` (Priorität nach Höhe), dann `prominence` |
| `np.histogram` mit `np.arange`-Kanten | `baevsky` | letzte Klasse rechts geschlossen |
| `np.interp`, `np.gradient`, `np.percentile`, `np.polyfit(…, 1)` | `analysis/num.js` | |

## Bekannte, bewusst gleich gelassene Eigenheiten der Referenz

- Das Auswertefenster der bereinigten RR-Folge nutzt die kumulierte Summe der *bereinigten* Abstände, das der
  Roh-RR-Tabelle `t_ms`. Nach korrigierten Messfehlern können beide Fenster um einen Schlag auseinanderliegen.
- RR-Zeitachse (`t_ms`) und EKG sind nicht synchron; die EKG-Einordnung eines Extraschlags sucht die nächste
  R-Zacke innerhalb von 1 s.

## Bewusste Erweiterung: Zuordnung RR ↔ EKG

`t_ms` beginnt mit dem ersten gezählten RR-Abstand (die erste Meldung des Gurts wird verworfen), das EKG mit
Aufnahmebeginn. Der Versatz liegt beim echten Gurt meist unter 1–2 s, kann aber größer sein. Liegt er über einem
halben Schlag, landet die Einordnung „Vorhof/Kammer“ beim Nachbarschlag (der normal geformt ist) – ein
Kammer-Extraschlag erschiene dann als „eher Vorhof“. Die App schätzt deshalb vor der Einordnung
`t_EKG = Faktor · t_ms/1000 + Versatz` (Versatz ±5 s, Faktor 1 ± 0,5 %) so, dass möglichst viele RR-Schläge auf
eine R-Zacke fallen (±30 ms). Übernommen wird die Schätzung nur, wenn sie klar besser passt als die Referenz
(1:1); sonst bleibt alles wie im Referenzskript. Ergebnis wird als `rr_ecg_map` in der Auswertung gespeichert.
Auf den synthetischen Sollwerten ändert sich dadurch nichts (Versatz dort 0).
- Der Pulstrend rechnet mit den unkorrigierten RR-Abständen (der Stehtest ab 3.3 mit den bereinigten).

## Ausgelieferte Kopien und gemeinsamer Code

GitHub Pages liefert nur `docs/`. Für die optionale Referenz-Nachrechnung im Browser (`docs/referenz.html`, Pyodide) liegen dort:

- `docs/reference/kardio_report.py`: **byteweise Kopie** von `reference/kardio_report.py` (Original bleibt `reference/`); `tests/unit/referenz.test.js`
  schlägt an, sobald beide auseinanderlaufen. Nach jeder Änderung am Referenzskript die Kopie mit `cp` aktualisieren.
- `docs/reference/expected_values.py`: bildet die Sollwerte einer Aufnahme (`fixture_values`) und enthält die Toleranztabelle (`TOLERANZ`).
  `tools/make_expected.py` nutzt genau diese Datei, es gibt also nur eine Implementierung (ein Test prüft das).
- `docs/analysis/paritaet.js`: Vergleich JS ↔ Sollwerte (`vergleiche`, Toleranzen, Ist-Werte). `tests/parity` und die Referenz-Nachrechnung
  verwenden dieselbe Funktion; `tests/parity/expected.js` re-exportiert sie nur.

## Härtefälle lokal prüfen

```bash
pip install -r tools/requirements-reference.txt
python tools/make_stress.py /tmp/stress
python tools/make_expected.py /tmp/stress/*.zip > /tmp/stress/expected_values.json
HRV_EXTRA_DIR=/tmp/stress npx vitest run tests/parity
```

## Echte Daten lokal prüfen (nie committen)

```bash
export HRV_PRIVATE_DIR=~/hrv-privat      # Ordner außerhalb des Repos mit Aufnahme-ZIPs
python tools/make_expected.py            # schreibt $HRV_PRIVATE_DIR/expected_values.json
npx vitest run tests/parity              # prüft zusätzlich diese Aufnahmen
```

## Nicht in der Referenz

Das Protokoll `aktivitaet` (Arztbesuch, Haushalt, Sonstiges; App 2.1) gibt es in `kardio_report.py` nicht.
Die App wertet es mit derselben Pulsberechnung wie beim Gehen aus (10-s-Mittel, Spitze, Zeit über der Grenze),
nur ohne Erholung und α1; dafür gibt es keinen Paritätstest. Das Referenzskript behandelt solche Aufnahmen wie
eine Ruhemessung.

## Abweichungen ab App 2.2 (Auswertung 3.2.0)

- **Puls je Minute beim Gehen:** Eine angefangene letzte Minute zählt erst ab 30 s (die Referenz v3 nimmt jede
  angefangene Minute). In den synthetischen Testfällen und den Stresstests endet das Gehen auf einer vollen
  Minute oder mit mehr als 30 s Rest, deshalb bleiben die Sollwerte gleich; bei echten Aufnahmen kann die letzte
  Zeile der Minutentabelle fehlen.
- **Letzte Minute der Erholung** (Puls, RMSSD der letzten 60 s, nur wenn das Fenster ≥ 30 s nach dem
  Stehenbleiben beginnt und ≥ 20 Schläge enthält): nur in der App, Spalten `erholung_puls_60s`,
  `erholung_rmssd_60s`.
- **Live-Werte** (Live-Filter, Live-RMSSD, Live-α1, Puls-Hub der Atemübung) gibt es in `kardio_report.py` nicht.
  Für Live-Filter und Live-RMSSD (ab App 3.7.1) gibt es ein eigenes Referenzskript, `live_metrics` in
  `reference/live_metrics.py`. Es schreibt die Sollwerte `tests/fixtures/synthetic/expected_live.json` aus rein
  synthetischen Folgen; `tests/unit/live.test.js` vergleicht die App damit. Neu erzeugen: `python3 reference/live_metrics.py`.
- **Puls-Hub im Takt** (`puls_hub_takt`, `puls_hub_vorher`): eigene Auswertung der App aus den RR-Abständen
  nach dem Live-Filter, Median je Atemzyklus ab `pacer_start_seconds`; Ausgangswert als Median über
  10-s-Abschnitte vor dem Taktstart.

## Auswertung 3.12.0: Extraschläge in Folge und kurze Signallücken

App und Referenz wurden gemeinsam geändert (`findRuns`/`find_runs`, `splitMissed`/`split_missed`). Die Sollwerte der synthetischen Aufnahmen bleiben gleich, weil keine solche Stelle darin vorkommt.

- Jeder zweite Schlag zu früh: ab 3 Paaren kurz–lang hintereinander (kurz unter 0,80/1,05 des folgenden Abstands, Paarmittel höchstens 15 % vom mittleren Paar entfernt). Zwei zu frühe Schläge mit Pause danach: zusammen etwa so lang wie drei normale. Beide werden durch ihr Mittel ersetzt. Vorher fehlte im Umfeld ein normaler Rhythmus als Maßstab, und der RMSSD stieg auf das Zehn- bis Zwanzigfache.
- Ein Abstand vom 2,5- bis 5,5-Fachen des Umfelds wird in gleiche Teile zerlegt und als verpasster Schlag markiert. Längere Lücken bleiben Sache von `gapMask` und dem Hinweis zur Messqualität.
- Ersetzte Schläge tragen nichts zum RMSSD bei. Sind sehr viele ersetzt, fällt er etwas zu niedrig aus; ab 5 % steht „Messqualität eingeschränkt“ dabei.

## Version 3.3 (Auswertung 3.3.0): geänderte Definitionen

App und Referenz wurden gemeinsam geändert; die Sollwerte sind mit `tools/make_expected.py` neu erzeugt. Gegenüber
Version 3 ändern sich deshalb Werte, die Parität JS = Referenz bleibt. Gespeicherte Auswertungen mit älterer
`analysis_version` rechnet die App neu.

| Bereich | Neu | Warum, Quelle |
|---|---|---|
| Trendbereinigung | Vor allen HRV-Werten außer RR-Mittel und Puls: `detrend_rr`/`detrendRr` = rr − Trend + Mittel des Trends (RR-Mittel bleibt gleich); Trend = Smoothness Priors (λ = 500) der 4-Hz-Spline-Kurve, `(I + λ²·D₂ᵀD₂)·x = z`, an den Schlagzeiten linear abgelesen. Python `scipy.linalg.solveh_banded`, JS Band-Cholesky (`smoothnessPriorsTrend`), Abweichung ≤ 10⁻⁹ relativ. Das Spektrum nimmt die Zeitachse aus der ungefilterten Folge. Auch jedes 2-min-α1-Fenster (Gehen, Aktivität) und die RMSSD der Erholungsminute (nur App). Bei konstanter Folge keine Bereinigung. | Kubios HRV Scientific (User's Guide 4.x, Voreinstellung „Smoothness priors, λ = 500, fc ≈ 0,035 Hz“; Tarvainen, Ranta-aho & Karjalainen 2002, IEEE Trans Biomed Eng 49:172). Ohne sie gingen langsame Driften in SDNN, Stressindex, VLF und α1 ein. |
| Spektrum (S-01) | RR-Folge mit kubischem Spline (natürliche Randbedingung, `scipy.interpolate.CubicSpline(bc_type="natural")`) statt linear auf 4 Hz; JS `cubicSplineNatural` in `analysis/num.js` (Thomas-Verfahren, Abweichung zu SciPy ≤ 3·10⁻¹³, `tests/unit/scipy_ref.json`). Außerhalb der Stützstellen setzt sich das Randpolynom fort (wie SciPy `extrapolate=True`). | Lineare Interpolation dämpft HF je nach Puls um 20–60 %. Kubios HRV interpoliert mit kubischem Spline auf 4 Hz (Tarvainen et al. 2014, Comput Methods Programs Biomed 113:210). |
| Atmung aus dem EKG (S-02) | Suchband 0,05–0,5 Hz (3–30/min) statt ab 6/min, Bandpass 0,04–0,6 Hz, längster gezählter Atemzug 20 s. | Atemübung 4/8 (5/min) lag unterhalb des alten Bands. Eine Plausibilitätsprüfung gegen den Takt (`pacer_*`) ist nicht umgesetzt (optional). |
| EKG-Lücken (S-03, P-03) | Das EKG wird über `time_s` auf das Abtastraster gelegt; Sprünge über 1,5 Abtastintervalle sind Lücken. Gefiltert und gesucht wird nur in lückenlosen Abschnitten ≥ 2 s; fehlen mehr als 20 % des Fensters, sind Atmung und Puls-Hub nicht bestimmbar; ein Extraschlag in einer Lücke heißt „unklar“. Ohne `time_s` oder bei nicht steigender Zeit wie bisher fortlaufend. | Vorher wurden Pakete über Lücken hinweg aneinandergehängt (Atmung bei 6,6 % Paketverlust 32,6 statt 12,2/min). |
| Extraschläge beim Gehen (E-04) | `extraschlaege` beim Gehen zählt nur Extraschlag-Muster ohne Erkennungsfehler (`missed`, `extra`) in ±3 Schlägen (`moving_ectopic`); korrigiert werden alle. | Mit echten Aufnahmen: von 14 gemeldeten lagen 5 direkt neben Erkennungsfehlern in Bewegungsstörungen. |
| Mayer-Hinweis (E-03) | `lf_peak_rel` = höchster Wert im LF-Band / Median des LF-Bands (Welch-Spektrum). Hinweis nur bei Atmung ≥ 10,5/min, LF ≥ 0,8 × HF, LF-Gipfel 4,5–9/min und `lf_peak_rel` ≥ 3. | Mit echten Aufnahmen: Gipfel bei 2,8/min am Bandrand (Drift) löste den Hinweis aus; Mayer-Wellen liegen um 6/min (0,1 Hz). |
| Datenqualität (P-02, P-04, P-09, P-10) | Schläge ohne Hautkontakt (`contact_supported = 1`, `contact_detected = 0`) werden wie Messfehler ersetzt. Neue Felder `korrigiert_anteil_pct`, `rr_luecken` (Sprung des gleitenden Medians von `arrival_ms` − `t_ms`, je 15 Schläge davor und danach, um mehr als 0,6 × Median-RR über mindestens 5 aufeinanderfolgende Stellen, nicht an „Neu verbunden ab RR-Index N“; nicht beurteilbar bei Rückstau – mehr als 3 Schläge mit gleicher Ankunftszeit – oder wenn die Differenz ebenso stark fällt, etwa weil die App im Hintergrund lief; mit echten H10-Aufnahmen geprüft: 1 verlorener Schlag zu 93–99 %, 2–3 zu 100 % erkannt, kein Fehlalarm), `qualitaet_unsicher` (mehr als 5 % korrigiert oder RR-Lücke). | Ein Satz im Klartext, wenn die Messung unsicher ist. |
| Stehtest (S-07, P-08) | Bereinigte RR; Bezug ist der Marker „Aufstehen“ (sonst `stand_at_seconds`); Ausgangswert [s−60, s−5); Minute m = Mittel [m·60−15, m·60+15) nach dem Aufstehen, reicht das Stehen nicht so weit, die letzten 30 s (nur wenn mindestens m·60−10 s gestanden); neues Feld `stehtest_min`. | Vorher ging ein halbes Fenster am Ende und jeder Messfehler in den Anstieg ein. |
| Gehen, DFA α1 (S-04, S-05) | Fenster gelten bis 3 % korrigierte Schläge (vorher 5 %); „erreichte vermutlich zeitweise VT1“ erst bei zwei nicht überlappenden Fenstern unter 0,75 oder Median unter 0,75; sonst ein eigener Satz. Neuer Wert `alpha_below_indep`. | Rogers et al. 2021 (Front Physiol 11:596567; Sensors 21:821): α1 reagiert schon auf wenige Prozent korrigierter Schläge; ein einzelnes 2-min-Fenster ist zu unsicher. |
| Frequenzwerte (S-06, S-08) | VLF erst ab 290 s Fenster, LF, LF/HF, LF/HF-Anteile ab 110 s, HF ab 50 s (sonst fehlend); neues Feld `frequenz_unsicher` (Fenster unter 290 s oder mehr als 3 % korrigiert). | Task Force 1996 (Circulation 93:1043): etwa 1 min für HF, 2 min für LF, VLF aus Kurzzeitmessungen meiden; je 10 s Toleranz, weil das Fenster nach dem Einschwingen knapp unter 5 min liegen kann. 3 %: in synthetischen Folgen hebt schon 2 Extraschläge/min (≈ 3 %) LF/HF um etwa ein Viertel. |
| Grenzfälle (S-09) | Baevsky bei < 2 Schlägen oder ganz gleichmäßiger Folge: NaN statt unendlich bzw. Fehler; ln RMSSD und SD1/SD2 bei 0 ebenfalls NaN; SNS-Index folgt. | |
| Klartext (T-03, T-04, T-18) | „P-Welle im Mittelschlag sichtbar (Vorhoferregung erkennbar; keine Rhythmusdiagnose).“, RMSSD „vor allem vom Vagus gesteuert“, „Bezug nicht nach Alter getrennt“, bei der Atemübung ohne Vergleich mit Gesunden; Spanne im Stehtest nur bei min ≠ max, „Minute 3 bis {letzte}“; Pulstrend „/min pro Minute“ mit „vermutlich“; „Keine EKG-Aufnahme“; „1 Extraschlag“/„n Extraschläge“. Zahlformat: exakte Hälften runden wie Python zur geraden Ziffer, fehlende Werte „–“. | Wortgleich in Referenz und App. |

Neue Felder der Ergebniszeile (`EXTRA_COLS`, hinten angehängt, `HIST_COLS` unverändert): `ekg_luecken`,
`ekg_luecken_s`, `korrigiert_anteil_pct`, `rr_luecken`, `qualitaet_unsicher`, `stehtest_min`, `frequenz_unsicher`.

Typische Werte der synthetischen Fixtures, Version 3 → 3.3:

| Fixture | HF ms² | LF/HF | Atmung /min | Stehtest Anstieg 10 min |
|---|---|---|---|---|
| synth_01 Ruhe | 762 → 975 | 0,148 → 0,123 | 12,19 → 12,19 | – |
| synth_02 langsame Atmung | 18 → 27 | 132 → 93 | 6,09 → 6,09 | – |
| synth_03 Extraschläge | 705 → 907 | 0,145 → 0,122 | 12,19 → 12,19 | – |
| synth_04 Messfehler | 760 → 977 | 0,142 → 0,117 | 12,19 → 12,19 | – |
| synth_05 Stehtest | 814 → 1043 | 0,159 → 0,131 | 12,19 → 12,19 | 22,15 → 21,78 |

Atemübung 4/8 (5/min, synthetisch): Atmung 6,09 → 5,16/min; Takt 6/8 (4,3/min): vorher nicht bestimmbar, jetzt 4,22/min.

### Abweichungen App ↔ Referenz ab 3.3

- **Form der Extraschläge** wird nur verglichen, wenn die App die 1:1-Zuordnung RR ↔ EKG nutzt (`rr_ecg_map`
  mit Faktor 1 und Versatz 0). Bei geschätzter Abtastrate (z. B. 129,75 Hz) wählt die App teils eine bessere
  Zuordnung (siehe oben); dann kann die Einordnung von der Referenz abweichen.
- **Nur in der App:** Puls-Hub im Takt, letzte Minute der Erholung, Hinweise zu Hintergrund, Lücken und
  Kontaktverlust, Protokoll `aktivitaet`.
- **RR-Lücken** setzen eine Ankunftszeit `arrival_ms` in Echtzeit voraus; im Demo-Gerät mit veränderter
  Geschwindigkeit können Sprünge entstehen, die keine verlorenen Meldungen sind. Lief die App im Hintergrund
  (Rückstau, stehende Uhr), ist `rr_luecken` leer (nicht beurteilbar) und zählt nicht für `qualitaet_unsicher`.

## Version 3.4 (Auswertung 3.4.0): Änderungen aus dem Audit (`doku/AUDIT.md`)

Referenz und App gemeinsam geändert, Sollwerte neu erzeugt (nur erwartete Abweichungen: Stressindex −3 %, SDNN/SD1/SD2 ≤ 0,5 %).
Zeitbereich (SDNN, RMSSD, pNN50, SD1/SD2) und Stressindex nun aus der bereinigten, **nicht** trendbereinigten Folge;
Kohärenz nur ab 6 Welch-Segmenten (`COH_MIN_SEG`), sonst NaN; Pulstrend aus der bereinigten Folge; Form der Extraschläge
„QRS ähnlich/abweichend vom Referenz-QRS“. Übereinstimmung der beiden Implementierungen ist kein Nachweis der fachlichen Richtigkeit.

## Version 3.11 (Auswertung 3.11.0): auffällige Abstände im EKG nachsehen

Referenz (`EcgBeats`, `check_beats`, `judge_beats`, `walk_noise`) und App (`analysis/beatcheck.js`) gemeinsam geändert, Sollwerte neu erzeugt. Die RR-Korrektur
und alle Kennzahlen daraus sind unverändert; anders gezählt werden nur `extraschlaege` und `messfehler`, neu sind `unklare_abstaende`, `extraschlag_form` und
`extraschlag_ekg_s` (Lage im EKG, Wert/130 in s). In `synth_08` und `synth_09` zählt die Signallücke jetzt als Erkennungsfehler, weil das EKG dort Schläge zeigt.
Neu: `synth_10` (verschluckte Extraschläge, verpasster Normalschlag, Bewegungsstörung). Bestätigte Pausen ab 2 s nennt nur die App mit eigenem Hinweis.
Die Form heißt wieder „eher Kammer/eher Vorhof“ (Breite und Ähnlichkeit mit dem normalen Schlag), mit dem Zusatz „keine Diagnose“; zu den Grenzen siehe `doku/AUDIT.md`, Punkt 7.

## Version 3.6 (Auswertung 3.6.0): Korrekturen aus echten Messungen

Referenz und App gemeinsam geändert, Sollwerte neu erzeugt; auf `synth_01`–`synth_07` ändert sich nur die Spitze von
`synth_06` (−0,4/min, ein 10-s-Fenster mit korrigiertem Schlag fällt weg). Neu in beiden:
- **Signallücke** (`GAP_RR_MS` = 2500 ms, `gap_mask`/`gapMask`): roher RR darüber zählt in `rr_luecken` (beim Stehtest
  auch in der Stehphase, `qualitaet_unsicher` weiter nur aus dem Auswertefenster); die von der Kubios-Korrektur in die
  Lücke gesetzten Schläge (mehr als 0,1 s Überlappung) zählen in `stand_test` und im 1-s-Raster des Gehens nicht als Puls,
  Rasterpunkte in der Lücke sind NaN (pandas `rolling(min_periods=1)` übergeht sie, JS ebenso).
- **Gehen:** stabiler Start (`stable_start`: erster Lauf von 10 Roh-RR innerhalb ±20 % ihres Medians; davor Raster NaN,
  Markierungen und Qualität erst ab dort), Pausen (`find_pauses`, `pauses_of`), Spitze nur aus 10-s-Fenstern ohne
  korrigierten Schlag (±1 s), Störungen (`walk_noise`: über 1 % korrigiert oder über 30 % unbrauchbare α1-Fenster; dann
  keine Extraschläge), `rec_disturbed` für den Erholungstext.
- **3.9:** keine geänderte Kennzahl; nur in der App: Pausen, Serien schneller Schläge, auffälliger Ruhepuls, Pulsschwelle nach Alter. In `verlauf.csv` zählt `messfehler`
  bestätigte Pausen nicht mehr mit; der Vergleich mit dem Referenzskript nutzt weiter die ungekürzte Zahl.
- **3.8:** keine geänderte Kennzahl; neu ist nur in der App die Rhythmusprüfung (`analysis/rhythm.js`, Spalte `rhythmus_unregelmaessig`). Die Sätze zu α1 über 0,75
  und „Keine Extraschläge“ weichen im Wortlaut vom Referenzskript ab.
- **3.7:** keine geänderte Kennzahl; neu ist nur die Einordnung des Stehtests in der App (Abbruch, Pulsabfall, Beschwerden, Blutdruckwerte).
- **Nur in der App:** 30:15-Quotient und Stehtest-Einordnung, Live-Hinweis „Gurt prüfen“, Pulsgrenze mit Verzögerung,
  Vergleich der Erholung mit dem letzten Stehtest.

