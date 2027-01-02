// Zeit am Computer aus ActivityWatch (freies Programm, das auf dem Computer selbst aufzeichnet): Datei einlesen, je Tag aufheben, zusammenzählen.
// Übernommen werden nur Beginn und Dauer aktiver Zeiten. Programme, Fenstertitel, Internetseiten und der Name des Computers werden beim Einlesen verworfen.
// Eigene Datenbank wie bei der Bildschirmzeit: kommt ins Vollbackup, nie ins Chat-Paket.
import { addDays } from './survey.js';
const DB = 'ekg-computer';
const at = (k) => new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8)).getTime(); // Ortszeit, auch bei Zeitumstellung
const dayKey = (ms) => { const d = new Date(ms), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const MAX_DAYS = 3660, MAX_EVENT = 7 * 86400000;
/** Zeiten vereinen: [[von, bis], …], auch unsortiert; Lücken bis gap verschwinden */
function union(list, gap = 0) {
  const out = [];
  for (const [a, b] of [...list].sort((x, y) => x[0] - y[0])) { const l = out.at(-1); if (l && a <= l[1] + gap) l[1] = Math.max(l[1], b); else out.push([a, b]); }
  return out;
}
/**
 * Datei aus ActivityWatch („Export all buckets as JSON“ oder ein einzelner Bereich) → Tage { date, at, part, seg: [[Beginn, Dauer], …] }, Sekunden ab Mitternacht.
 * Aktiv heißt: Maus oder Tastatur in den letzten Minuten (afkstatus „not-afk“). Fehlt dieser Bereich, zählt die Zeit mit offenem Fenster.
 * at: bis dahin reicht die Aufzeichnung, part: erster Tag der Aufzeichnung, sein Anfang fehlt. Mehrere Computer in einer Datei zählen gemeinsam, Überschneidungen einmal.
 */
export function parseActivityWatch(json, now = Date.now()) {
  let o; try { o = JSON.parse(json); } catch { throw new Error('Die Datei ist keine lesbare JSON-Datei.'); }
  const all = o && typeof o === 'object' ? (o.buckets && typeof o.buckets === 'object' ? Object.values(o.buckets) : [o]) : [], type = (t) => all.filter((b) => b?.type === t && Array.isArray(b.events));
  const afk = type('afkstatus'), win = type('currentwindow'), use = afk.length ? afk : win;
  if (!use.length) throw new Error('Die Datei stammt nicht aus ActivityWatch oder enthält keine Zeiten am Computer.');
  let first = Infinity, last = 0; const on = [];
  for (const b of [...afk, ...win]) for (const e of b.events) {
    const t = Date.parse(e?.timestamp), d = Number(e?.duration) * 1000; if (!(t > 0) || !(d >= 0) || d > MAX_EVENT || t > now) continue;
    const end = Math.min(t + d, now); first = Math.min(first, t); last = Math.max(last, end);
    if (use.includes(b) && end > t && (!afk.length || e.data?.status === 'not-afk')) on.push([t, end]);
  }
  if (!last) throw new Error('In der Datei stehen noch keine Zeiten.');
  const seg = union(on, 1000), days = []; let i = 0;
  for (let k = dayKey(first); at(k) <= last && days.length < MAX_DAYS; k = addDays(k, 1)) {
    const a = at(k), b = at(addDays(k, 1)), list = [], s = (ms) => Math.round((ms - a) / 1000);
    while (i < seg.length && seg[i][1] <= a) i++;
    for (let j = i; j < seg.length && seg[j][0] < b; j++) { const x = s(Math.max(seg[j][0], a)), y = s(Math.min(seg[j][1], b)); if (y > x) list.push([x, y - x]); }
    days.push({ date: k, at: Math.round(Math.min(last, b)), part: first > a, seg: list });
  }
  return days;
}
/** Zwei Stände desselben Tages vereinen, auch von zwei Computern */
export const joinDay = (a, b) => (!a ? b : { date: a.date, at: Math.max(a.at, b.at), part: a.part && b.part, seg: union([...a.seg, ...b.seg].map(([x, l]) => [x, x + l])).map(([x, y]) => [x, y - x]) });
/** Steht die Summe fest? Der erste Tag der Aufzeichnung und der Tag der Datei sind unvollständig */
export const complete = (d) => !d.part && d.at >= at(addDays(d.date, 1));
export const totalOf = (d) => d.seg.reduce((s, [, l]) => s + l, 0);
/** Tage aus overviewDays um die Computerzeit in Minuten ergänzen, nur vollständige */
export function withComputer(days, list) {
  const by = new Map(list.filter(complete).map((d) => [d.date, totalOf(d) / 60]));
  return days.map((d) => ({ ...d, pc: by.get(d.date) ?? null }));
}

// ---------------------------------------------------------------- Datenbank und Vollbackup (computer.json, IMPORT_FORMAT.md)
const rq = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
let dbp = null;
const db = () => (dbp ??= (async () => {
  const o = indexedDB.open(DB, 1);
  o.onupgradeneeded = () => o.result.createObjectStore('days', { keyPath: 'date' });
  const d = await rq(o);
  d.onversionchange = () => { d.close(); dbp = null; };
  return d;
})().catch((e) => { dbp = null; throw e; }));
async function tx(mode, fn) {
  const t = (await db()).transaction('days', mode), done = new Promise((res, rej) => { t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error ?? new Error('Computerzeit nicht gespeichert')); });
  const [v] = await Promise.all([fn(t.objectStore('days')), done]);
  return v;
}
/** Gespeicherte Tage, ältester zuerst */
export const load = () => tx('readonly', (s) => rq(s.getAll()));
export const wipe = () => tx('readwrite', (s) => { s.clear(); });
/** Ergänzt die gespeicherten Tage; dieselbe Datei noch einmal ändert nichts */
export const merge = (days) => tx('readwrite', async (s) => { const have = new Map((await rq(s.getAll())).map((d) => [d.date, d])); for (const d of days) s.put(joinDay(have.get(d.date), d)); });
export const BACKUP_FORMAT = 'computerzeit';
export async function exportBackup() { const days = await load(); return days.length ? { format: BACKUP_FORMAT, format_version: 1, days } : null; }
/** Nur Bekanntes in der erwarteten Form kommt weiter */
export function parseBackup(json) {
  const o = JSON.parse(json), sec = (v) => Number.isInteger(v) && v >= 0 && v <= 90000;
  if (o?.format !== BACKUP_FORMAT || o.format_version !== 1 || !Array.isArray(o.days)) throw new Error('unbekanntes Format');
  return o.days.filter((d) => d && /^\d{4}-\d\d-\d\d$/.test(d.date) && !isNaN(Date.parse(d.date)) && d.at > 0 && d.at <= Date.now() && Array.isArray(d.seg))
    .map((d) => ({ date: d.date, at: d.at, part: d.part === true, seg: d.seg.filter((x) => Array.isArray(x) && sec(x[0]) && sec(x[1])).map(([a, b]) => [a, b]) }));
}
