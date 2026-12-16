# Parität der JS-Auswertung mit dem Referenzskript

Quelle aller Definitionen: `reference/kardio_report.py` (Version 2) mit NeuroKit2 0.3.0, SciPy 1.18.1,
NumPy 2.5, Pandas 3.1 (`tools/requirements-reference.txt`). Die JS-Portierung liegt in `ekg-logger/analysis/`.

## Ergebnis

| Prüfung | Fälle | Ergebnis |
|---|---|---|
| `tests/fixtures/synthetic/*.zip` gegen `expected_values.json` | 5 | alle Kennzahlen innerhalb der Toleranzen |
| synthetische Härtefälle `tools/make_stress.py` (CI, Job `paritaet-erweitert`) | 12 | alle Kennzahlen innerhalb der Toleranzen |

Tatsächliche Abweichung: Bei allen Kennzahlen liegt sie unter der Rundung der Sollwerte (3 Nachkommastellen),
also weit innerhalb der Toleranzen. Extraschlag-Indizes, Messfehler, Zahl der R-Zacken, Auswertefenster,
P-Welle und unruhiger Start stimmen exakt. Keine Toleranz musste aufgeweitet werden.

Über die Datei hinaus prüft der Test streng (siehe `tests/parity/expected.js`): `anzahl_rr`,
`extraschlag_rr_indizes`, `messfehler`, `auswertefenster_s`, `ekg_r_zacken`, `startdrift` exakt;
`ln_rmssd` ±0,01; `vlf` ±10 %; `lfnu`/`hfnu` ±1; Pulstrend ±0,05.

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
- Pulstrend und Stehtest rechnen mit den unkorrigierten RR-Abständen.

## Echte Daten lokal prüfen (nie committen)

```bash
export HRV_PRIVATE_DIR=~/hrv-privat      # Ordner außerhalb des Repos mit Aufnahme-ZIPs
python tools/make_expected.py            # schreibt $HRV_PRIVATE_DIR/expected_values.json
npx vitest run tests/parity              # prüft zusätzlich diese Aufnahmen
```
