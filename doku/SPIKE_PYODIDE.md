# Spike: Referenzskript per Pyodide im Browser

**Frage:** Statt der JS-Portierung das Python-Referenzskript (`reference/kardio_report.py`) unverändert mit
Pyodide (CPython als WebAssembly) im Browser laufen lassen?

**Entscheidung: Nein, die App bleibt bei der JS-Portierung.** Pyodide wird nicht ausgeliefert. Die Begründung
steht unten; die Messungen sind mit `tools/pyodide_spike/` reproduzierbar.

## Aufbau des Spikes

- Pyodide 314.0.8 (CPython 3.14), **selbst gehostet** (kein CDN): Kern aus `pyodide-core-314.0.8.tar.bz2`,
  dazu aus der vollen Distribution nur die benötigten Pakete: numpy 2.4.6, scipy 1.18.0, pandas 3.0.2,
  scikit-learn 1.8.0, matplotlib 3.10.8, pywavelets 1.9.0, requests, tzdata und Abhängigkeiten (24 Wheels);
  neurokit2 0.3.0 als reines Python-Wheel von PyPI.
- neurokit2 importiert beim Start zwingend matplotlib, scikit-learn, pywavelets und requests, auch wenn das
  Referenzskript diese Teile nicht nutzt. Ohne Eingriff in neurokit2 lässt sich das nicht vermeiden.
- Seite mit strenger CSP: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self';
  connect-src 'self'`. Das Referenzskript wird unverändert importiert und `analyse()` auf
  `synth_01_ruhe_normal.zip` aufgerufen.

```bash
tools/pyodide_spike/fetch.sh                                     # lädt alles nach tools/pyodide_spike/web/ (ignoriert)
python3 -m http.server 8130 --directory tools/pyodide_spike/web  # dann http://127.0.0.1:8130/
```

## Ergebnisse

| | Pyodide | JS-Portierung (App) |
|---|---|---|
| Ergebnis synth_01 (Puls / RMSSD) | 62,116 / 38,325 | 62,116 / 38,325 |
| Download (einmalig, dann Offline-Cache) | ≈ 50 MB (Kern 13,6 MB, Pakete 37 MB) | ≈ 0,3 MB ganze App |
| Kaltstart Desktop-Chromium (Kern + Pakete + Import) | ≈ 14 s | – |
| Auswertung einer 6-min-Aufnahme, Desktop | ≈ 1,0 s (zusätzlich zum Start) | ≈ 0,1 s |
| Start + Auswertung, Cache warm, CPU 4× gedrosselt (grobe Handy-Näherung) | ≈ 91 s | ≈ 0,5 s (geschätzt) |
| nötige CSP-Lockerung | `'wasm-unsafe-eval'` | keine |
| offline | ja, wenn ~50 MB im Service-Worker-Cache liegen | ja |

Gemessen in einem Cloud-Container (Chromium 1.63-Playwright-Build, lokaler Server, also ohne Netzlatenz);
auf einem echten Android-Gerät dürfte der Start zwischen den beiden Zeilen liegen, eher näher an der gedrosselten.
Die Werte sind Größenordnungen, keine Benchmarks.

Die strenge CSP blieb im Spike bis auf `'wasm-unsafe-eval'` unverändert; `'unsafe-eval'` war nicht nötig.

## Begründung

1. **Parität ist schon erreicht.** Die JS-Portierung liefert auf allen synthetischen Sollwerten dieselben Zahlen
   (Abweichung unter der 3. Nachkommastelle, `doku/PARITAET.md`), geprüft in CI auch gegen frisch mit dem
   echten Python-Stack berechnete Härtefälle. Der Hauptvorteil von Pyodide – „garantiert gleich“ – bringt hier
   kaum noch etwas; Pyodide nutzt zudem andere Paketversionen (numpy 2.4, scipy 1.18.0, pandas 3.0) als die
   Referenzumgebung und wäre damit auch nur „sehr wahrscheinlich gleich“.
2. **Aufwand für jede Messung.** Ein Kaltstart von 15 s bis über eine Minute direkt nach der Messung
   widerspricht dem Ziel „Ergebniskarte sofort“, und das Speichern von ~50 MB im Offline-Cache ist auf einem
   Handy spürbar (und wird bei Speicherdruck als Erstes verworfen).
3. **Sicherheit.** Die App kommt ohne jede CSP-Lockerung aus. `'wasm-unsafe-eval'` wäre vertretbar, aber
   unnötig.
4. **Wartung.** Updates von Pyodide, neurokit2 und den Wheels müssten selbst gehostet und versioniert werden; der
   JS-Code hat keine Abhängigkeiten und keinen Build-Schritt.

**Umgesetzt als optionale Referenz-Nachrechnung (CDN, nur auf Wunsch).** Die Auswertung bleibt bei der JS-Portierung. Zusätzlich gibt es die
eigene Seite `docs/referenz.html` (Link unter „Mehr“): Sie lädt Pyodide 314.0.8 und die Pakete erst nach Tipp auf „Starten“ von
`cdn.jsdelivr.net` (nicht in den Service-Worker-Cache), neurokit2 0.3.0 von `files.pythonhosted.org` (CORS `access-control-allow-origin: *`,
SHA-256 wird vor der Ausführung geprüft), rechnet jede Aufnahme im Web Worker mit dem unveränderten `kardio_report.py` nach und vergleicht
mit der frischen JS-Auswertung (`docs/analysis/paritaet.js`, dieselbe Logik wie `tests/parity`). Die Seite hat eine eigene CSP mit
`'wasm-unsafe-eval'` und den drei Hosts; die CSP von `index.html` blieb unverändert. Der E2E-Test `tests/e2e/referenz.spec.js` leitet
CDN und PyPI auf `tools/pyodide_local/` um (`tools/pyodide_local.sh`) und läuft sonst nicht. Details und Messwerte: `README.md`, `CHANGELOG.md`.

**Wann neu bewerten:** wenn das Referenzskript größere neue Verfahren bekommt, deren Portierung aufwendig wäre
(z. B. umfangreiche neurokit2-Funktionen). Dann wäre eine optionale „Referenz-Nachrechnung“ denkbar, die
Pyodide nur auf ausdrücklichen Wunsch lädt – nicht im Messablauf.
