// Einlesen einer Einzelaufnahme (KardioAS- oder EKG-Logger-Export), wie read_export() im Referenzskript.
import { readZip, findByBase } from '../zip.js';

const dec = new TextDecoder('utf-8');
const text = (d) => (typeof d === 'string' ? d : dec.decode(d)).replace(/^﻿/, '');

/** Eine CSV-Zeile mit optionalen Anführungszeichen zerlegen. */
export function splitCsvLine(line, sep = ',') {
  if (!line.includes('"')) return line.split(sep);
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === sep) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

/** Text in CSV-Zeilen; Zeilenumbrüche in Anführungszeichen (mehrzeilige Notiz) gehören zum Feld. Offenes Anführungszeichen: Zeile bleibt für sich. */
function csvLines(src) {
  const raw = src.split(/\r?\n/);
  if (!src.includes('"')) return raw;
  const odd = (l) => (l.split('"').length - 1) % 2 === 1, out = [];
  for (let i = 0; i < raw.length; i++) {
    let end = i;
    if (odd(raw[i])) { end = i + 1; while (end < raw.length && !odd(raw[end])) end++; }
    if (end >= raw.length) end = i;
    out.push(raw.slice(i, end + 1).join('\n')); i = end;
  }
  return out;
}

/** CSV als Spalten. comment: Zeilen, die damit beginnen, werden übersprungen (wie pandas comment="#"). */
export function parseCsv(src, { sep = ',', comment = '#' } = {}) {
  const lines = csvLines(text(src)).filter((l) => l.trim() !== '' && !(comment && l.startsWith(comment)));
  if (!lines.length) return { header: [], rows: [] };
  const header = splitCsvLine(lines[0], sep).map((h) => h.trim());
  const rows = lines.slice(1).map((l) => splitCsvLine(l, sep));
  return { header, rows };
}

function numCol(table, name, required = true) {
  const j = table.header.indexOf(name);
  if (j < 0) { if (required) throw new Error(`Spalte ${name} fehlt`); return null; }
  const a = new Float64Array(table.rows.length);
  for (let i = 0; i < table.rows.length; i++) {
    const v = table.rows[i][j];
    a[i] = v === undefined || v.trim() === '' ? NaN : Number(v);
  }
  return a;
}

export function parseRr(src) {
  const t = parseCsv(src);
  const rr = {
    t_ms: numCol(t, 't_ms'), rr_ms: numCol(t, 'rr_ms'),
    contact_supported: numCol(t, 'contact_supported', false), contact_detected: numCol(t, 'contact_detected', false),
    arrival_ms: numCol(t, 'arrival_ms', false),
  };
  // Zeilen ohne gültige Werte verwerfen
  const keep = [];
  for (let i = 0; i < rr.t_ms.length; i++) if (Number.isFinite(rr.t_ms[i]) && Number.isFinite(rr.rr_ms[i]) && rr.rr_ms[i] > 0) keep.push(i);
  if (keep.length !== rr.t_ms.length) for (const k of Object.keys(rr)) if (rr[k]) rr[k] = Float64Array.from(keep, (i) => rr[k][i]);
  return rr;
}

/**
 * Doppelt gespeicherte Herzschläge: Bis App 2.5 konnten zwei Verbindungsobjekte am selben Gurt hängen, dann steht jede RR-Meldung
 * zweimal hintereinander in rr_raw.csv (gleiche Werte, Ankunft höchstens TWIN_MS auseinander). Das senkt die RMSSD um knapp
 * 30 % und streckt die RR-Zeitachse auf das Doppelte. Entfernt wird nur in Folgen von mindestens TWIN_RUN solchen Paaren:
 * Zwei gleich lange echte Schläge hintereinander bleiben erhalten. Entspricht drop_twins() im Referenzskript.
 */
export const TWIN_MS = 50, TWIN_RUN = 5, TWIN_LEN = 4;
/** → { rr, dropped: Zahl entfernter Werte, mapT: alte → neue RR-Zeit in ms, mapI: alter → neuer RR-Index } */
export function dropTwins(rr) {
  const n = rr.rr_ms.length, a = rr.arrival_ms, x = rr.rr_ms, drop = new Uint8Array(n);
  let run = [], dropped = 0;
  const close = () => { if (run.length >= TWIN_RUN) for (const [i, L] of run) for (let k = i + L; k < i + 2 * L; k++) { drop[k] = 1; dropped++; } run = []; };
  for (let i = 0; a && i < n;) {
    let L = 1;
    for (; L <= TWIN_LEN; L++) {
      if (!(i + 2 * L <= n && a[i + 2 * L - 1] - a[i] <= TWIN_MS)) { L = TWIN_LEN + 1; break; }
      let same = true; for (let k = 0; k < L; k++) if (x[i + k] !== x[i + L + k]) { same = false; break; }
      if (same) break;
    }
    if (L <= TWIN_LEN) { run.push([i, L]); i += 2 * L; } else { close(); i++; }
  }
  close();
  if (!dropped) return { rr, dropped, mapT: (t) => t, mapI: (i) => i };
  // neue Zeit am Ende jedes alten Abstands: alte Zeit minus Summe der bis dahin entfernten Abstände
  const tNew = new Float64Array(n), keep = [];
  let cut = 0;
  for (let i = 0; i < n; i++) { if (drop[i]) cut += x[i]; else keep.push(i); tNew[i] = rr.t_ms[i] - cut; }
  const out = {};
  for (const k of Object.keys(rr)) out[k] = rr[k] ? Float64Array.from(keep, (i) => (k === 't_ms' ? tNew[i] : rr[k][i])) : rr[k];
  const mapT = (t) => {
    if (t <= rr.t_ms[0]) return t;
    if (t >= rr.t_ms[n - 1]) return t - cut;
    let i = 1; while (rr.t_ms[i] < t) i++;
    const w = (t - rr.t_ms[i - 1]) / (rr.t_ms[i] - rr.t_ms[i - 1]);
    return tNew[i - 1] + w * (tNew[i] - tNew[i - 1]);
  };
  const mapI = (i) => { let k = 0; for (let j = 0; j < Math.min(i, n); j++) if (!drop[j]) k++; return k; };
  return { rr: out, dropped, mapT, mapI };
}
/** Angaben auf der RR-Zeitachse (study_meta.json) nach dropTwins umrechnen; EKG-Zeiten bleiben */
const RR_TIME_KEYS = ['stand_at_seconds', 'walk_end_seconds', 'pacer_start_seconds'];
function metaTwins(meta, d) {
  const m = { ...meta, rr_twins_removed: d.dropped };
  for (const k of RR_TIME_KEYS) if (typeof m[k] === 'number') m[k] = d.mapT(m[k] * 1000) / 1000;
  if (Array.isArray(m.warnings)) m.warnings = m.warnings.map((w) => String(w).replace(/ab RR-Index (\d+)/g, (_, i) => `ab RR-Index ${d.mapI(Number(i))}`));
  return m;
}
function markerTwins(t, d) {
  const j = t.header.indexOf('t_ms');
  if (j < 0) return t;
  return { ...t, rows: t.rows.map((r) => r.map((v, k) => (k === j && v.trim() !== '' && Number.isFinite(Number(v)) ? String(d.mapT(Number(v))) : v))) };
}

export function parseEcg(src) {
  const s = text(src);
  const nl = s.indexOf('\n');
  const header = s.slice(0, nl).replace(/\r$/, '').split('\t').map((h) => h.trim());
  const j = header.indexOf('ecg_uV'), jt = header.indexOf('time_s');
  if (j < 0) throw new Error('Spalte ecg_uV fehlt');
  const lines = s.slice(nl + 1).split('\n');
  const v = new Float64Array(lines.length), t = new Float64Array(lines.length);
  let n = 0;
  for (const l of lines) {
    if (!l) continue;
    const c = l.split('\t');
    v[n] = Number(c[j]); if (jt >= 0) t[n] = Number(c[jt]); n++;
  }
  // ohne Spalte time_s: null (die Auswertung nimmt dann fortlaufende Abtastung an)
  return { ecg_uV: v.subarray(0, n), time_s: jt >= 0 ? t.subarray(0, n) : null };
}

/** belly.csv → { t, x, y, z }; unlesbare Zeilen entfallen */
function parseBelly(src) {
  const o = { t: [], x: [], y: [], z: [] };
  for (const l of text(src).split('\n').slice(1)) {
    const v = l.split(',').map(Number);
    if (v.length !== 4 || !v.every(Number.isFinite) || v[0] <= (o.t.at(-1) ?? -Infinity)) continue;
    o.t.push(v[0]); o.x.push(v[1]); o.y.push(v[2]); o.z.push(v[3]);
  }
  return o;
}

/** files: Map name → Uint8Array|string oder Objekt. Liefert { meta, rr, ecg|null, extra } */
export function parseRecordingFiles(files) {
  const get = (base) => {
    const entries = files instanceof Map ? [...files] : Object.entries(files);
    const hit = entries.find(([n]) => n.split('/').pop() === base);
    return hit ? hit[1] : null;
  };
  const metaSrc = get('study_meta.json');
  if (!metaSrc) throw new Error('study_meta.json fehlt');
  let meta = JSON.parse(text(metaSrc));
  const rrSrc = get('rr_raw.csv');
  if (!rrSrc) throw new Error('rr_raw.csv fehlt');
  const twins = dropTwins(parseRr(rrSrc)), rr = twins.rr;
  if (twins.dropped) meta = metaTwins(meta, twins);
  const ecgName = String(meta.ecg_raw_path || 'ecg_raw.tsv').split('/').pop();
  const ecgSrc = get(ecgName);
  const ecg = ecgSrc ? parseEcg(ecgSrc) : null;
  const bellySrc = get('belly.csv');
  const markersSrc = get('markers.csv');
  const markers = markersSrc ? parseCsv(markersSrc) : null;
  return { meta, rr, ecg, markers: markers && twins.dropped ? markerTwins(markers, twins) : markers, belly: bellySrc ? parseBelly(bellySrc) : null };
}

/** ZIP-Bytes einer Einzelaufnahme → Map name → Uint8Array (nur die bekannten Dateien) */
export async function unzipRecording(bytes) {
  const z = await readZip(bytes);
  const out = new Map();
  for (const [name, f] of z) out.set(name, await f.read());
  if (!findByBase(z, 'study_meta.json')) throw new Error('study_meta.json fehlt');
  return out;
}

export async function parseRecordingZip(bytes) {
  return parseRecordingFiles(await unzipRecording(bytes));
}
