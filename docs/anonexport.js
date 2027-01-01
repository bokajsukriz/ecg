// Alle EKGs ohne persönliche Angaben in einer Datei, zum Prüfen der Erkennung (IMPORT_FORMAT.md, „EKG-Export ohne persönliche Angaben“).
// Es wird nichts entfernt, sondern nur Erlaubtes neu geschrieben: Zahlen und feste Wörter. Freitext, Datum, Kennungen und
// unbekannte Felder können so nicht hineingeraten, auch nicht aus importierten Aufnahmen.
import * as store from './store.js';
import { recordingFileMap } from './recfiles.js';
import { makeZipAsync } from './zip.js';
import { parseRecordingFiles } from './analysis/parse.js';
import { SYMPTOM } from './analysis/ekg.js';

export const ANON_FORMAT = 'ekg-anonym', ANON_NAME = 'ekg-anonym.zip';
const NUMBERS = ['actual_duration_seconds', 'ecg_sampling_rate_hz', 'ble_ecg_sequence_gaps', 'missing_ecg_samples', 'duplicate_ecg_packets', 'disconnects',
  'settle_seconds', 'stand_at_seconds', 'walk_end_seconds'];
const WORDS = {
  mode: ['morgen', 'ruhe', 'aktivitaet', 'atemuebung', 'ekg'],
  protocol: ['ruhe', 'stehtest', 'frei', 'uebung', 'gehen', 'aktivitaet', 'ekg', 'handyvergleich'],
  posture: ['liegend', 'sitzend', 'stehend', 'gehend', 'aktiv'],
};
/** „Ich spüre was“ (Messart EKG) und „Markieren“ (übrige Messarten) */
const MARKS = [SYMPTOM, 'Markierung'];
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
/** Zeiten zählen ab Aufnahmebeginn. Steht in einer fremden Datei stattdessen eine Uhrzeit (Beginn später als ein Tag), auf 0 setzen */
const startOf = (a, day) => (a && Math.abs(a[0]) > day ? a[0] : 0);
const cell = (v) => (isNum(v) ? String(v) : '');

/** Eine Aufnahme (Ergebnis von parseRecordingFiles) → { meta, files } oder null, wenn sie kein EKG enthält */
export function anonRecording({ meta, rr, ecg, markers }, id) {
  const n = ecg?.ecg_uV.length;
  if (!n) return null;
  const out = { study_id: id };
  for (const k of NUMBERS) if (isNum(meta[k])) out[k] = meta[k];
  for (const [k, l] of Object.entries(WORDS)) if (l.includes(meta[k])) out[k] = meta[k];
  const fs = out.ecg_sampling_rate_hz ||= 130;
  if (isNum(meta.ecg_sampling_rate_estimated_hz)) out.ecg_sampling_rate_estimated_hz = Math.round(meta.ecg_sampling_rate_estimated_hz * 10) / 10;
  if (Array.isArray(meta.motion_seconds)) out.motion_seconds = meta.motion_seconds.filter((x) => Array.isArray(x) && isNum(x[0]) && isNum(x[1])).map((x) => [x[0], x[1]]);
  if (meta.synthetic === true) out.synthetic = true; // Demo-Gurt
  out.ecg_sample_count = n;
  // Zeitspalte nur bei Lücken: ohne sie ist die Datei viel kleiner, und parseEcg() nimmt fortlaufende Abtastung an
  const t = ecg.time_s && ecg.time_s.map((x, _, a) => x - startOf(a, 86400));
  let even = true;
  for (let i = 0; t && even && i < n; i++) even = Math.abs(t[i] * fs - i) < 0.5;
  const lines = [even ? 'ecg_uV' : 'time_s\tecg_uV'];
  for (let i = 0; i < n; i++) lines.push(even ? cell(ecg.ecg_uV[i]) : `${t[i].toFixed(6)}\t${cell(ecg.ecg_uV[i])}`);
  const cols = ['t_ms', 'rr_ms', 'contact_supported', 'contact_detected', 'arrival_ms'].filter((c) => rr[c]), beats = [cols.join(',')], from = cols.map((c) => (/^(t|arrival)_ms$/.test(c) ? startOf(rr[c], 86400000) : 0));
  for (let i = 0; i < rr.rr_ms.length; i++) beats.push(cols.map((c, j) => cell(rr[c][i] - from[j])).join(','));
  const col = (r, k) => { const j = markers.header.indexOf(k); return j < 0 || !r[j]?.trim() ? NaN : Number(r[j]); }, label = markers?.header.indexOf('label');
  const felt = ['t_ms,ecg_sample,label,uncertain'];
  for (const r of markers?.rows || []) if (MARKS.includes(r[label])) felt.push(`${cell(col(r, 't_ms') - from[0])},${cell(col(r, 'ecg_sample'))},${r[label]},${col(r, 'uncertain') === 1 ? 1 : 0}`);
  return {
    meta: out,
    files: [
      { name: 'study_meta.json', data: JSON.stringify(out, null, 1) },
      { name: 'ecg_raw.tsv', data: lines.join('\n') + '\n' },
      { name: 'rr_raw.csv', data: beats.join('\n') + '\n' },
      { name: 'markers.csv', data: felt.join('\n') + '\n' },
    ],
  };
}

/** Alle gespeicherten Aufnahmen mit EKG (ohne Papierkorb) → { blob, count, without: ohne EKG, failed: nicht lesbar } */
export async function buildAnonExport(progress = () => {}) {
  const metas = (await store.allMeta()).filter((m) => !m.deleted_at && m.status !== 'recording');
  // EKG-Aufnahmen zuerst, dann nach Länge: so verrät auch die Nummer keine zeitliche Reihenfolge
  metas.sort((a, b) => (b.mode === 'ekg') - (a.mode === 'ekg') || (b.duration || 0) - (a.duration || 0) || (a.id < b.id ? -1 : 1));
  const packed = [], recordings = [], then = new Date(1980, 0, 1); // Zeitstempel im ZIP: fester Wert statt Exportzeit
  let without = 0, failed = 0, i = 0;
  for (const m of metas) {
    progress(++i, metas.length);
    let r;
    try { r = anonRecording(parseRecordingFiles(await recordingFileMap(m)), `ekg-${String(recordings.length + 1).padStart(3, '0')}`); } catch (e) {
      console.warn('EKG-Export: Aufnahme nicht lesbar', e); failed++; continue;
    }
    if (!r) { without++; continue; }
    recordings.push(r.meta.study_id);
    // je Aufnahme sofort packen, damit nie alle Rohdaten entpackt im Speicher liegen
    packed.push({ name: `${r.meta.study_id}.zip`, data: new Uint8Array(await (await makeZipAsync(r.files, then)).arrayBuffer()), store: true });
  }
  const manifest = { format: ANON_FORMAT, format_version: 1, recordings };
  return { blob: await makeZipAsync([{ name: 'manifest.json', data: JSON.stringify(manifest, null, 1) }, ...packed], then), count: recordings.length, without, failed };
}
