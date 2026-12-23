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

/** files: Map name → Uint8Array|string oder Objekt. Liefert { meta, rr, ecg|null, extra } */
export function parseRecordingFiles(files) {
  const get = (base) => {
    const entries = files instanceof Map ? [...files] : Object.entries(files);
    const hit = entries.find(([n]) => n.split('/').pop() === base);
    return hit ? hit[1] : null;
  };
  const metaSrc = get('study_meta.json');
  if (!metaSrc) throw new Error('study_meta.json fehlt');
  const meta = JSON.parse(text(metaSrc));
  const rrSrc = get('rr_raw.csv');
  if (!rrSrc) throw new Error('rr_raw.csv fehlt');
  const rr = parseRr(rrSrc);
  const ecgName = String(meta.ecg_raw_path || 'ecg_raw.tsv').split('/').pop();
  const ecgSrc = get(ecgName);
  const ecg = ecgSrc ? parseEcg(ecgSrc) : null;
  const markersSrc = get('markers.csv');
  return { meta, rr, ecg, markers: markersSrc ? parseCsv(markersSrc) : null };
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
