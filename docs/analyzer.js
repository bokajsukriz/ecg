// Auswertung im Web Worker: Warteschlange, Speicherung mit analysis_version, Neuberechnung bei neuer Version.
import * as store from './store.js';
import { recordingFileMap } from './recfiles.js';
import { ANALYSIS_VERSION } from './analysis/auswertung.js';
import { EKG_VERSION } from './analysis/ekg.js';
import { hrRiseFor } from './analysis/orthostase.js';

let worker = null, seq = 0;
const pending = new Map();
function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => { const p = pending.get(e.data.id); if (p) { pending.delete(e.data.id); p(e.data); } };
    worker.onerror = (e) => { for (const [, p] of pending) p({ error: e.message || 'Worker-Fehler' }); pending.clear(); worker = null; };
  }
  return worker;
}
let AGE = null;
/** Alter aus den Einstellungen; ändert sich dadurch die Pulsschwelle, werden Stehtests neu ausgewertet (needs) */
export function setAge(age) { AGE = Number(age) > 0 ? Number(age) : null; }
export const standLimit = () => hrRiseFor(AGE);
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

let gen = 0;
/** Laufende Auswertungen verwerfen (vor dem Löschen oder Ersetzen aller Daten): nichts Altes wird mehr gespeichert */
export const cancel = () => { gen++; };

/** Eine Aufnahme auswerten und das Ergebnis speichern. Rohdaten bleiben unverändert. */
export async function analyse(meta) {
  const my = gen;
  const files = await recordingFileMap(meta);
  const id = ++seq;
  const res = await new Promise((resolve) => {
    pending.set(id, resolve);
    getWorker().postMessage({ id, files, timeZone: timeZone(), age: AGE }, [...new Set(Object.values(files).map((u) => u.buffer))]);
  });
  const rec = res.error
    ? { id: meta.id, analysis_version: ANALYSIS_VERSION, error: res.error, computed: new Date().toISOString() }
    : { id: meta.id, ...res.result };
  if (my === gen) await store.putAnalysis(rec);
  return rec;
}

/** fehlt, ist veraltet (EKG-Aufnahmen: auch nach älterer EKG-Rechnung) oder mit anderer Pulsschwelle gerechnet */
export const stale = (a) => !a || a.analysis_version !== ANALYSIS_VERSION || (a.kind === 'ekg' && a.ekg_version !== EKG_VERSION) || (!!a.lean && a.lean.limit !== standLimit());
const needs = (meta, a) => meta.status !== 'recording' && !meta.deleted_at && stale(a);

/** Alle fehlenden oder veralteten Auswertungen berechnen. progress(done, total) */
export async function ensureAll(progress = () => {}) {
  const my = gen;
  const [metas, analyses] = await Promise.all([store.allMeta(), store.allAnalyses()]);
  const byId = new Map(analyses.map((a) => [a.id, a]));
  const todo = metas.filter((m) => needs(m, byId.get(m.id)));
  let done = 0;
  progress(done, todo.length);
  for (const m of todo) {
    if (my !== gen) break;
    try { await analyse(m); } catch (e) { if (my === gen) await store.putAnalysis({ id: m.id, analysis_version: ANALYSIS_VERSION, error: e.message }); }
    if (my === gen) progress(++done, todo.length);
  }
  return todo.length;
}
