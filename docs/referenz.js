// Referenz-Nachrechnung (optional, nur auf Wunsch): alle Aufnahmen mit dem unveränderten Python-Referenzskript (Pyodide, im
// Web Worker) nachrechnen und mit der JS-Auswertung der App vergleichen. Python und Pakete kommen vom CDN (nur Programmcode),
// Messdaten verlassen das Gerät nie. Vergleichslogik: analysis/paritaet.js (dieselbe wie in den Paritätstests).
import * as store from './store.js';
import { recordingZipBytes, APP_VERSION } from './recfiles.js';
import { ANALYSIS_VERSION } from './analysis/auswertung.js';
import { vergleiche, nurApp, laufFuer, neuerLauf, offene, zuPruefen, ergebnisZeile, zusammenfassung, berichtMarkdown, kurz } from './analysis/paritaet.js';

export const PYODIDE_VERSION = '314.0.8';
export const PYODIDE_BASE = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
/** Pakete aus dem Pyodide-Paketindex (Abhängigkeiten löst Pyodide selbst auf) */
export const PAKETE = ['numpy', 'scipy', 'pandas', 'scikit-learn', 'matplotlib', 'pywavelets', 'requests', 'tzdata'];
/** neurokit2 ist ein reines Python-Wheel von PyPI (CORS: access-control-allow-origin: *); Prüfsumme wie auf PyPI veröffentlicht */
export const NEUROKIT = {
  url: 'https://files.pythonhosted.org/packages/65/b3/a375c16b58a1de8ab72ed4b8ea3fba2dbd1ae84d0eae636e7b45af77d746/neurokit2-0.3.0-py3-none-any.whl',
  sha256: '05cfa7cbe9ff70ca81e928b25a2ddbb9fa5d986fc80339a1085d8fe97fab27b0',
};
const KEY = 'referenzCheck';

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const fmtDatum = (iso) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });

let lauf = neuerLauf(ANALYSIS_VERSION), metas = [];
let laeuft = false, abbrechen = false, wakeLock = null;
let pyWorker = null, pyBereit = null, jsWorker = null, seq = 0;
const wartend = new Map();
let onStatus = () => {};

const laden = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const speichern = () => { try { localStorage.setItem(KEY, JSON.stringify(lauf)); } catch { /* Speicher voll: Lauf geht trotzdem weiter */ } };
const banner = (t) => { $('banner').textContent = t; $('banner').hidden = !t; };

// ---------- Worker
function startPy() {
  if (pyBereit) return pyBereit;
  pyWorker = new Worker(new URL('./referenz-worker.js', import.meta.url), { type: 'module' });
  const w = pyWorker;
  pyBereit = new Promise((resolve, reject) => {
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'status') onStatus(m.text);
      else if (m.type === 'ready') { lauf.versionen = m.versionen; toleranz = m.toleranz; resolve(); }
      else if (m.type === 'result' || m.type === 'error') {
        const p = wartend.get(m.id);
        if (p) { wartend.delete(m.id); m.type === 'error' ? p.reject(new Error(m.error)) : p.resolve(m.werte); }
        else if (m.type === 'error') { pyBereit = null; reject(new Error(m.error)); }
      }
    };
    w.onerror = (e) => {
      const err = new Error('Python-Worker abgestürzt' + (e.message ? `: ${e.message}` : ' (vermutlich zu wenig Arbeitsspeicher)'));
      err.absturz = true; pyWorker = null; pyBereit = null;
      for (const [, p] of wartend) p.reject(err);
      wartend.clear(); reject(err);
    };
    w.postMessage({ type: 'init', base: PYODIDE_BASE, pakete: PAKETE, neurokit: NEUROKIT });
  });
  return pyBereit;
}
let toleranz = null;
const pyRechnen = (zip) => new Promise((resolve, reject) => {
  const id = ++seq; wartend.set(id, { resolve, reject });
  pyWorker.postMessage({ type: 'run', id, zip }, [zip.buffer]);
});
const jsRechnen = (zip) => new Promise((resolve) => {
  jsWorker ??= new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const id = ++seq;
  jsWorker.onmessage = (e) => { if (e.data.id === id) resolve(e.data); };
  jsWorker.onerror = (e) => { jsWorker = null; resolve({ error: e.message || 'Worker-Fehler' }); };
  jsWorker.postMessage({ id, zip, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }, [zip.buffer]);
});

// ---------- Bildschirm wach halten
async function requestWakeLock() {
  try {
    wakeLock = (await navigator.wakeLock?.request('screen')) ?? null;
    wakeLock?.addEventListener('release', () => { wakeLock = null; });
  } catch { /* optional, z. B. Energiesparmodus */ }
}
const releaseWakeLock = () => { wakeLock?.release().catch(() => {}); wakeLock = null; };
document.addEventListener('visibilitychange', () => {
  if (!laeuft) return;
  if (document.visibilityState === 'hidden') banner('Die Seite war im Hintergrund. Android kann das Rechnen dann anhalten oder die Seite beenden – bitte im Vordergrund lassen. Nach einem Abbruch macht „Starten“ dort weiter, wo es aufgehört hat.');
  else { banner(''); if (!wakeLock) requestWakeLock(); }
});

// ---------- Lauf
async function pruefen(meta) {
  if (nurApp(meta)) return ergebnisZeile(meta, { nurApp: true });
  const bytes = await recordingZipBytes(meta);
  const js = await jsRechnen(bytes.slice());
  let werte, pyFehler = null;
  try { werte = await pyRechnen(bytes.slice()); } catch (e) { if (e.absturz) throw e; pyFehler = e.message; }
  if (js.error && pyFehler) return ergebnisZeile(meta, { abgelehnt: `App: ${js.error} · Python: ${pyFehler}` });
  if (js.error || pyFehler) return ergebnisZeile(meta, { jsFehler: js.error || null, pyFehler });
  try {
    const diffs = vergleiche(js.result, werte, toleranz).map(({ key, js: a, py, tol }) => ({ key, js: kurz(a, 80), py: kurz(py, 80), tol }));
    return ergebnisZeile(meta, { diffs });
  } catch (e) { return ergebnisZeile(meta, { jsFehler: 'Vergleich nicht möglich: ' + e.message }); } // nie den ganzen Lauf abbrechen
}

async function start() {
  if (laeuft) return;
  laeuft = true; abbrechen = false;
  $('start').disabled = true; $('cancel').hidden = false; $('reset').hidden = true; $('progress').hidden = false;
  await requestWakeLock();
  const alle = zuPruefen(metas), todo = offene(metas, lauf);
  lauf.gestartet ??= new Date().toISOString();
  onStatus = (t) => { $('status').textContent = t; };
  try {
    if (todo.length) {
      const t0 = performance.now();
      await startPy();
      lauf.zeit = { ladenS: Math.round((performance.now() - t0) / 100) / 10, rechnenS: lauf.zeit?.rechnenS || 0 };
      onStatus('Python bereit.');
      for (const m of todo) {
        if (abbrechen) break;
        const nr = alle.length - offene(metas, lauf).length + 1;
        onStatus(`Aufnahme ${nr} von ${alle.length} (${fmtDatum(m.started)}) wird nachgerechnet …`);
        const tNr = performance.now();
        try { lauf.ergebnisse[m.id] = await pruefen(m); }
        catch (e) {
          if (!e.absturz) throw e;
          lauf.ergebnisse[m.id] = ergebnisZeile(m, { pyFehler: e.message }); speichern(); anzeigen();
          throw new Error(`${e.message}. Die Aufnahme ist als Fehler vermerkt; „Starten“ macht mit der nächsten weiter.`);
        }
        lauf.zeit.rechnenS = Math.round((lauf.zeit.rechnenS + (performance.now() - tNr) / 1000) * 10) / 10;
        speichern(); anzeigen();
      }
    }
    const rest = offene(metas, lauf).length;
    onStatus(abbrechen ? `Abgebrochen. ${rest} Aufnahmen offen; „Starten“ macht dort weiter.` : 'Fertig.');
  } catch (e) {
    onStatus('Abgebrochen: ' + e.message);
    banner('Fehler: ' + e.message);
  } finally {
    laeuft = false; releaseWakeLock();
    $('cancel').hidden = true; $('start').disabled = false; speichern(); anzeigen();
  }
}

// ---------- Anzeige
function anzeigen() {
  const alle = zuPruefen(metas), z = zusammenfassung(lauf), rest = offene(metas, lauf).length;
  $('progress').max = Math.max(1, alle.length); $('progress').value = alle.length - rest;
  $('start').textContent = z.geprueft && rest ? 'Fortsetzen' : 'Starten';
  $('start').disabled = laeuft || !alle.length || !rest;
  $('reset').hidden = laeuft || !z.geprueft;
  $('info').textContent = !alle.length ? 'Keine Aufnahmen mit Rohdaten vorhanden.'
    : `${alle.length} Aufnahmen, davon ${alle.length - rest} schon geprüft (Auswertung ${ANALYSIS_VERSION}).${!rest ? ' Alles geprüft.' : ''}${lauf.zeit ? ` Python laden ${lauf.zeit.ladenS} s, Rechnen ${lauf.zeit.rechnenS} s.` : ''}`;
  $('result').hidden = !z.geprueft;
  if (!z.geprueft) return;
  const t = $('summary'); t.replaceChildren();
  for (const [name, wert] of [['Geprüft', z.geprueft], ['Übereinstimmend', z.ok], ['Abweichend', z.abweichung], ['Fehler in Python', z.pyFehler], ['Fehler in JS (App)', z.jsFehler], ['Von beiden abgelehnt', z.abgelehnt], ['Nur in der App (Aktivität)', z.nurApp]]) {
    const tr = el('tr'); tr.append(el('th', name), el('td', String(wert))); tr.firstChild.scope = 'row'; tr.firstChild.style.textAlign = 'left'; t.append(tr);
  }
  const d = $('diffs'); d.replaceChildren();
  const eintraege = Object.values(lauf.ergebnisse).sort((a, b) => String(a.started).localeCompare(String(b.started)));
  const abw = eintraege.filter((e) => e.status === 'abweichung');
  if (abw.length) {
    d.append(el('h3', 'Abweichende Aufnahmen'));
    const tab = el('table'), kopf = el('tr');
    for (const h of ['Datum', 'Modus', 'Kennzahl', 'App', 'Python', 'Toleranz']) kopf.append(el('th', h));
    tab.append(kopf);
    for (const e of abw) for (const x of e.diffs) {
      const tr = el('tr');
      tr.append(el('td', fmtDatum(e.started)), el('td', e.modus), el('td', x.key), el('td', x.js), el('td', x.py), el('td', x.tol));
      tab.append(tr);
    }
    d.append(tab);
  }
  const err = eintraege.filter((e) => e.pyFehler || e.jsFehler);
  if (err.length) {
    d.append(el('h3', 'Fehler'));
    for (const e of err) d.append(el('p', `${fmtDatum(e.started)} ${e.modus}: ${e.pyFehler ? 'Python: ' + e.pyFehler : ''}${e.pyFehler && e.jsFehler ? ' · ' : ''}${e.jsFehler ? 'App (JS): ' + e.jsFehler : ''}`, 'small'));
  }
  if (!abw.length && !err.length) d.append(el('p', 'Alle geprüften Aufnahmen stimmen innerhalb der Toleranzen überein.', 'note'));
}

function bericht() {
  const v = lauf.versionen || {};
  return berichtMarkdown(lauf, {
    appVersion: APP_VERSION, analysisVersion: ANALYSIS_VERSION, referenzVersion: v.analysis_version,
    pyodide: v.pyodide ? `${v.pyodide} (Python ${v.python})` : PYODIDE_VERSION,
    pakete: v.numpy ? { numpy: v.numpy, scipy: v.scipy, pandas: v.pandas, neurokit2: v.neurokit2, matplotlib: v.matplotlib } : null,
    erzeugt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
  });
}

$('start').onclick = start;
$('cancel').onclick = () => { abbrechen = true; $('cancel').hidden = true; onStatus('Wird nach der aktuellen Aufnahme beendet …'); };
$('reset').onclick = () => {
  if (laeuft || !confirm('Alle gespeicherten Ergebnisse dieser Prüfung löschen und neu beginnen?')) return;
  lauf = neuerLauf(ANALYSIS_VERSION); speichern(); $('status').textContent = ''; banner(''); anzeigen();
};
$('share').onclick = async () => {
  const text = bericht(), s = $('share-status');
  try {
    if (navigator.share) { await navigator.share({ title: 'Referenz-Nachrechnung EKG-Logger', text }); s.textContent = 'Geteilt.'; return; }
  } catch (e) { if (e.name === 'AbortError') { s.textContent = 'Abgebrochen.'; return; } }
  try { await navigator.clipboard.writeText(text); s.textContent = 'In die Zwischenablage kopiert.'; }
  catch { s.textContent = 'Kopieren nicht möglich.'; }
};

(async () => {
  try { metas = await store.allMeta(); } catch (e) { banner('Datenbank nicht lesbar: ' + e.message); return; }
  const gespeichert = laden();
  lauf = laufFuer(gespeichert, ANALYSIS_VERSION);
  if (gespeichert && gespeichert !== lauf) $('status').textContent = 'Neue Auswertungsversion: Die Prüfung beginnt von vorn.';
  anzeigen();
})();
