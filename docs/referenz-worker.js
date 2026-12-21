// Web Worker der Referenz-Nachrechnung: lädt Pyodide (CPython als WebAssembly) vom CDN und rechnet jede Aufnahme mit dem
// unveränderten Referenzskript (reference/kardio_report.py) nach. Die Rohdaten kommen als ZIP-Bytes in den Worker und
// verlassen ihn nur als Kennzahlen; nichts davon wird gesendet.
// Nachrichten an den Worker: { type: 'init', base, pakete, neurokit: { url, sha256 } }
//                            { type: 'run', id, zip: Uint8Array }
// Antworten: { type: 'status', text } | { type: 'ready', versionen, toleranz } | { type: 'result', id, werte } | { type: 'error', id?, error }
let py = null;
const status = (text) => self.postMessage({ type: 'status', text });
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function init({ base, pakete, neurokit }) {
  status('Python wird geladen (Kern) …');
  const { loadPyodide } = await import(base + 'pyodide.mjs');
  py = await loadPyodide({ indexURL: base, env: { MPLBACKEND: 'Agg' } }); // Agg: nie ein Fenster, nie ein Bericht
  status('Pakete werden geladen (numpy, scipy, pandas, … ca. 40 MB) …');
  const meldung = (t) => status(String(t).slice(0, 120));
  await py.loadPackage(pakete, { messageCallback: meldung, errorCallback: meldung });
  status('neurokit2 wird geladen …');
  const r = await fetch(neurokit.url);
  if (!r.ok) throw new Error(`neurokit2: HTTP ${r.status}`);
  const bytes = await r.arrayBuffer();
  // Programmcode von fremdem Server: Prüfsumme wie auf PyPI veröffentlicht, sonst nicht ausführen
  const got = hex(await crypto.subtle.digest('SHA-256', bytes));
  if (got !== neurokit.sha256) throw new Error('neurokit2: Prüfsumme stimmt nicht – nicht ausgeführt');
  py.unpackArchive(bytes, 'wheel');
  status('Referenzskript wird geladen …');
  py.FS.mkdirTree('/home/pyodide/ref'); py.FS.mkdirTree('/tmp/rec');
  for (const f of ['kardio_report.py', 'expected_values.py']) {
    const res = await fetch(new URL('reference/' + f, self.location.href));
    if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`);
    py.FS.writeFile('/home/pyodide/ref/' + f, new Uint8Array(await res.arrayBuffer()));
  }
  const v = await py.runPythonAsync(`
import sys, warnings, json
warnings.filterwarnings("ignore")
sys.path.insert(0, "/home/pyodide/ref")
import kardio_report as k, expected_values as ev
import numpy, scipy, pandas, neurokit2, matplotlib
json.dumps({"toleranz": ev.TOLERANZ, "python": sys.version.split()[0], "numpy": numpy.__version__, "scipy": scipy.__version__, "pandas": pandas.__version__,
            "neurokit2": neurokit2.__version__, "matplotlib": matplotlib.__version__, "analysis_version": k.ANALYSIS_VERSION})`);
  const { toleranz, ...versionen } = JSON.parse(v);
  self.postMessage({ type: 'ready', versionen: { pyodide: py.version, ...versionen }, toleranz });
}

async function run({ id, zip }) {
  const pfad = `/tmp/rec/${id}.zip`;
  py.FS.writeFile(pfad, zip);
  try {
    py.globals.set('_pfad', pfad);
    const txt = await py.runPythonAsync('ev.fixture_json(k, _pfad)');
    self.postMessage({ type: 'result', id, werte: JSON.parse(txt) });
  } finally { try { py.FS.unlink(pfad); } catch { /* egal */ } }
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'init') await init(m);
    else if (m.type === 'run') await run(m);
  } catch (err) {
    // Python-Fehler: letzte Zeile der Meldung (ohne Traceback) reicht
    const text = String(err?.message || err).trim().split('\n').filter(Boolean).pop() || 'Unbekannter Fehler';
    self.postMessage({ type: 'error', id: m.id, error: text.slice(0, 300) });
  }
};
