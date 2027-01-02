// Tageskurve: Puls der Garmin-Uhr über den Tag, Abschnitte mit höherem Puls als sonst um diese Zeit, dazu die benannten Aktivitäten.
// Nur Rechnung, Darstellung in dayview.js. Ein hoher Puls heißt nicht „zu viel“, ein ruhiger nicht „hat nichts gekostet“ (Kopfarbeit, Gespräche).
import { addDays, dayOf } from './survey.js';

/** Raster in Minuten; Vergleich: ab REF_MIN anderen Tagen, höchstens REF_DAYS, mit den Werten von WIN Feldern davor und danach (± 30 min) */
export const SLOT = 10, REF_MIN = 7, REF_DAYS = 28, WIN = 3, REACH = 45;
/** Auffällig: Felder mindestens MIN_OVER über dem mittleren Tag und höher als 80 % der Vergleichswerte, mindestens MIN_LEN davon, im Mittel MEAN_OVER darüber; gefragt wird nach höchstens ASK_MAX */
export const MIN_OVER = 8, MEAN_OVER = 10, MIN_LEN = 2, ASK_MAX = 3;
const N = 1440 / SLOT;
/** Minuten seit Mitternacht nach der Uhr, auch bei Zeitumstellung */
export const minuteOf = (t) => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };
export const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m) % 60).padStart(2, '0')}`;
export const timeAt = (day, min) => new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8), 0, min).getTime();

/** Brauchbare Werte einer Pulsreihe an diesem Tag: [Minute, Puls, ms] */
function* valid(values, day) {
  for (const p of Array.isArray(values) ? values : []) {
    const t = p?.[0], v = p?.[1];
    if (Number.isFinite(t) && Number.isFinite(v) && v >= 25 && v <= 240 && dayOf(t) === day) yield [minuteOf(t), v, t];
  }
}
/** Garmins Pulsreihe [[ms, Puls], …] → Mittel je 10 min (null ohne Werte) und Zeitpunkt des letzten Werts */
export function slotsOf(values, day) {
  const sum = Array(N).fill(0), n = Array(N).fill(0); let last = null;
  for (const [m, v, t] of valid(values, day)) { const i = Math.floor(m / SLOT); sum[i] += v; n[i]++; if (last === null || t > last) last = t; }
  return { v: sum.map((s, i) => (n[i] ? s / n[i] : null)), last };
}
/**
 * Gezeigter Ausschnitt in Minuten. now: Minute von jetzt, null bei vergangenen Tagen (dann bis Mitternacht). Der laufende Tag wächst mit:
 * bis AHEAD min nach jetzt, mindestens SPAN_MIN breit und nie kürzer als ein Eintrag. Vor der üblichen Anfangszeit beginnt er um Mitternacht
 */
export const AHEAD = 60, SPAN_MIN = 180;
export function viewSpan(awake, acts, now = null) {
  let from = Math.max(0, Math.min(8, Math.floor(Math.min(awake.from, ...acts.map(actFrom)) / 60))) * 60;
  if (now === null) return { from, to: 1440 };
  if (now < from) from = 0;
  return { from, to: Math.min(1440, Math.ceil(Math.max(now + AHEAD, from + SPAN_MIN, ...acts.map((e) => actFrom(e) + (e.act_min || 0))) / SLOT) * SLOT) };
}
/** Feinere Schritte für die Linie, wenn jeder mindestens STEP_PX breit wird; sonst das Raster. perMin: Breite einer Minute */
export const STEP_PX = 1.7;
export const fineStep = (perMin) => [2, 5].find((s) => s * perMin >= STEP_PX) ?? SLOT;
/** Mittel je step Minuten als zusammenhängende Stücke [[[Minute, Puls], …], …]; getrennt wird erst, wo 2 Felder des Rasters lang Werte fehlen */
export function finePieces(values, day, step) {
  const sum = new Map();
  for (const [m, v] of valid(values, day)) { const i = Math.floor(m / step), s = sum.get(i) || [0, 0]; s[0] += v; s[1]++; sum.set(i, s); }
  const out = []; let last = -Infinity;
  for (const [i, [s, n]] of [...sum].sort((a, b) => a[0] - b[0])) { const m = (i + 0.5) * step; if (m - last > 2 * SLOT) out.push([]); out.at(-1).push([m, s / n]); last = m; }
  return out;
}
const quant = (a, q) => { const x = (a.length - 1) * q, i = Math.floor(x); return a[i] + (a[Math.min(i + 1, a.length - 1)] - a[i]) * (x - i); };
/**
 * Üblich je Uhrzeit: { med, lo, hi } (Median, 20 % und 80 %) aus den nächstgelegenen anderen Tagen. days: Map Tag → slotsOf(…).
 * skip(Tag): zählt nicht mit (heute, Einbruch, Infekt). awake(Tag) → { from, to }: nur Wachzeit zählt, sonst fiele jeder Abend auf, an dem man länger wach ist als sonst
 */
export function usualOf(days, day, skip = () => false, awake = () => ({ from: 0, to: 1440 })) {
  const far = (k) => Math.abs(Date.parse(k) - Date.parse(day));
  const ref = [...days].filter(([k, d]) => k !== day && d.last !== null && !skip(k)).sort((a, b) => far(a[0]) - far(b[0])).slice(0, REF_DAYS).map(([k, d]) => { const a = awake(k); return d.v.map((x, i) => (i * SLOT >= a.from && (i + 1) * SLOT <= a.to ? x : null)); });
  const at = Array.from({ length: N }, (_, i) => {
    let n = 0; const all = [];
    for (const v of ref) { const w = v.slice(Math.max(0, i - WIN), i + WIN + 1).filter((x) => x !== null); if (w.length) { n++; all.push(...w); } }
    if (n < REF_MIN) return null;
    all.sort((a, b) => a - b);
    return { med: quant(all, 0.5), lo: quant(all, 0.2), hi: quant(all, 0.8) };
  });
  return { n: ref.length, at };
}
/** Ersatz, solange Vergleichstage fehlen: die übrige Wachzeit desselben Tages (ab OWN_MIN Feldern) */
export const OWN_MIN = 24;
export function ownUsual(v, awake, n = 0) {
  const inside = (i) => i * SLOT >= awake.from && (i + 1) * SLOT <= awake.to, w = v.filter((x, i) => x !== null && inside(i)).sort((a, b) => a - b);
  const u = w.length >= OWN_MIN ? { med: quant(w, 0.5), lo: quant(w, 0.2), hi: quant(w, 0.8) } : null;
  return { n, own: true, at: v.map((_, i) => (inside(i) ? u : null)) };
}
/** Wach von/bis in Minuten aus den Schlafzeiten der Uhr (Ortszeit, als wäre sie UTC); ohne Angabe ab 6 Uhr */
export function awakeOf(day, night, next) {
  const m = (ms) => (Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === day ? Math.floor((ms % 86400000) / 60000) : null);
  return { from: m(night?.sleep_end) ?? 360, to: m(next?.sleep_start) ?? 1440 };
}
/** Abschnitte mit höherem Puls als sonst, die stärksten zuerst: [{ from, to (Minuten), v, med, score }]. Eine Lücke von einem Feld trennt nicht */
export function sections(v, usual, awake = { from: 0, to: 1440 }) {
  const over = v.map((x, i) => { const u = usual.at[i]; return x !== null && u && i * SLOT >= awake.from && (i + 1) * SLOT <= awake.to && x > u.hi && x - u.med >= MIN_OVER; });
  const out = [];
  for (let i = 0; i < N; i++) {
    if (!over[i]) continue;
    let j = i, k = 1;
    for (let x = i + 1; x < N && x - j <= 2; x++) if (over[x]) { j = x; k++; }
    if (k >= MIN_LEN) { const m = measure(v, usual, i * SLOT, (j - i + 1) * SLOT); if (m.v - m.med >= MEAN_OVER) out.push({ from: i * SLOT, to: (j + 1) * SLOT, ...m, score: (m.v - m.med) * k }); }
    i = j;
  }
  return out.sort((a, b) => b.score - a.score);
}
/** Mittlerer Puls eines Abschnitts und das Übliche zur selben Zeit; null, wo Werte fehlen */
export function measure(v, usual, from, min) {
  const a = [], b = [];
  for (let i = Math.floor(from / SLOT); i < Math.min(N, Math.ceil((from + min) / SLOT)); i++) if (v[i] !== null) { a.push(v[i]); if (usual.at[i]) b.push(usual.at[i].med); }
  const mean = (x) => x.reduce((s, y) => s + y, 0) / x.length;
  return { v: a.length ? mean(a) : null, med: a.length && b.length === a.length ? mean(b) : null };
}

// ---------------------------------------------------------------- Benannte Aktivitäten (Einträge der Art „act“, survey.js)
const fromOf = new WeakMap(); // die Uhrzeit in Ortszeit zu bestimmen ist teuer und wird je Eintrag hundertfach gebraucht
export function actFrom(e) { let m = fromOf.get(e); if (m === undefined) fromOf.set(e, m = minuteOf(Date.parse(e.datetime))); return m; }
/** Noch nicht benannte Abschnitte, höchstens ASK_MAX, in zeitlicher Folge. Beantwortet (auch mit „weiß nicht“) ist einer, wenn Einträge ihn zur Hälfte abdecken */
export function openSections(list, acts) {
  const cover = (s) => { let n = 0; for (let m = s.from; m < s.to; m += SLOT) if (acts.some((e) => actFrom(e) < m + SLOT && actFrom(e) + (e.act_min || 0) > m)) n += SLOT; return n; };
  return list.slice(0, ASK_MAX).filter((s) => cover(s) < (s.to - s.from) / 2).sort((a, b) => a.from - b.from);
}
/** Namen zur Auswahl, häufigste zuerst: benannte Abschnitte zählen dreifach, Tagebuch einfach; dann in der Reihenfolge von base */
export function rankNames(base, acts, rows) {
  const n = {};
  for (const e of acts) if (e.act_name) n[e.act_name] = (n[e.act_name] || 0) + 3;
  for (const r of rows) for (const k of Object.keys(r.act_levels || {})) n[k] = (n[k] || 0) + 1;
  return base.map((name, i) => ({ name, i })).sort((a, b) => (n[b.name] || 0) - (n[a.name] || 0) || a.i - b.i).map((x) => x.name);
}
/**
 * Stufen im Tagebuch nachführen: Je Aktivität gilt die höchste Stufe ihrer Abschnitte. Hat jemand im Tagebuch etwas anderes gewählt, bleibt das.
 * levels: { Name: Stufe } des Tages, before/after: Einträge des Tages vor und nach der Änderung
 */
export function diaryLevels(levels, before, after) {
  const top = (list) => { const o = {}; for (const e of list) if (e.act_name && e.act_strength) o[e.act_name] = Math.max(o[e.act_name] || 0, e.act_strength); return o; };
  const a = top(before), b = top(after), out = { ...levels };
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if ((out[k] || 0) === (a[k] || 0)) { if (b[k]) out[k] = b[k]; else delete out[k]; }
  return out;
}
export const loadSpan = (day) => [addDays(day, -REACH), addDays(day, REACH)];
