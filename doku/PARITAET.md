# Parität der JS-Auswertung mit dem Referenzskript

Quelle aller Definitionen: `reference/kardio_report.py` (Version 3) mit NeuroKit2 0.3.0, SciPy 1.18.1,
NumPy 2.5, Pandas 3.1 (`tools/requirements-reference.txt`). Die JS-Portierung liegt in `docs/analysis/`.

## Ergebnis

| Prüfung | Fälle | Ergebnis |
|---|---|---|
| `tests/fixtures/synthetic/*.zip` gegen `expected_values.json` | 5 | alle Kennzahlen innerhalb der Toleranzen |
| synthetische Härtefälle `tools/make_stress.py` (CI, Job `paritaet-erweitert`) | 12 Ruhe + 8 Gehen | alle Kennzahlen innerhalb der Toleranzen |

Die Fixtures enthalten 5 Ruhe-/Stehtest-Aufnahmen und 2 Spaziergänge (`synth_06`, `synth_07`).

Tatsächliche Abweichung: Bei allen Kennzahlen liegt sie unter der Rundung der Sollwerte (3 Nachkommastellen),
also weit innerhalb der Toleranzen. Extraschlag-Indizes, Messfehler, Zahl der R-Zacken, Auswertefenster,
P-Welle und unruhiger Start stimmen exakt. Keine Toleranz musste aufgeweitet werden.

Über die Datei hinaus prüft der Test streng (siehe `tests/parity/expected.js`): `anzahl_rr`,
`extraschlag_rr_indizes`, `messfehler`, `auswertefenster_s`, `ekg_r_zacken`, `startdrift` exakt;
`ln_rmssd` ±0,01; `vlf` ±10 %; `lfnu`/`hfnu` ±1; Pulstrend ±0,05.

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
- Pulstrend und Stehtest rechnen mit den unkorrigierten RR-Abständen.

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
- **Live-Werte** (Live-Filter, Live-RMSSD, Live-α1, Puls-Hub der Atemübung) gibt es in der Referenz nicht.
  Geprüft werden sie mit eigenen Unit-Tests gegen die Gesamtauswertung derselben synthetischen Folge
  (`tests/unit/live.test.js`); ein Paket mit Sollwerten `expected_live.json` lag nicht vor.
- **Puls-Hub im Takt** (`puls_hub_takt`, `puls_hub_vorher`): eigene Auswertung der App aus den RR-Abständen
  nach dem Live-Filter, Median je Atemzyklus ab `pacer_start_seconds`; Ausgangswert als Median über
  10-s-Abschnitte vor dem Taktstart.
