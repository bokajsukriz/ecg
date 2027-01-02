// Wie anstrengend war der Tag? Eine Zahl von 0 bis 100 aus dem Puls der Uhr, gemessen an den eigenen normalen Tagen, und getrennt davon die Minuten mit
// geistiger Anstrengung, die man am Puls kaum sieht. Zusammengezählt wäre ein Tag ohne Einträge nicht mit einem mit Einträgen vergleichbar.
// Nur Rechnung, Darstellung in dayview.js. 50 = üblicher Tag. Kein medizinischer Wert und kein Guthaben: Wenig heißt nicht, dass mehr geht.
import { SLOT, actFrom, slotsOf, awakeOf, minuteOf } from './daycurve.js';
import { addDays } from './survey.js';
import { crashRow } from './history.js';
import { AFTER_DAYS } from './overview.js';

/** Je 10 min 0–3 Punkte: einer je PER Schläge über dem ruhigen Wachpuls */
export const PER = 10, TOP = 3;
/** Normale Tage für Zahl (vorläufig) und Vergleich in Worten; Tage mit geistigen Einträgen für deren Vergleich; so viel Wachzeit muss ein Vergleichstag mit Puls abdecken */
export const FEW = 3, ENOUGH = 7, RATED = 5, COVER = 0.8, MAX_DAYS = 28;
const N = 1440 / SLOT;
const quant = (list, q) => { const a = [...list].sort((x, y) => x - y), x = (a.length - 1) * q, i = Math.floor(x); return a[i] + (a[Math.min(i + 1, a.length - 1)] - a[i]) * (x - i); };
const inside = (i, w) => i * SLOT >= w.from && (i + 1) * SLOT <= w.to;
/** Ruhiger Wachpuls eines Tages: das untere Viertel der Wachzeit */
const quiet = (d) => { const w = d.v.filter((x, i) => x !== null && inside(i, d.awake)); return w.length ? quant(w, 0.25) : null; };
/** Anteil der Wachzeit mit Puls, bis Feld end */
export function coverage(d, end = N) { let n = 0, k = 0; for (let i = 0; i < end; i++) if (inside(i, d.awake)) { n++; if (d.v[i] !== null) k++; } return n ? k / n : 0; }
/** Punkte bis Feld end: nur der Puls. Körperliche Angaben stecken darin schon, geistige zählen getrennt (mindLoad) */
export function points(d, calm, end = N) {
  let n = 0;
  for (let i = 0; i < end; i++) if (d.v[i] !== null && inside(i, d.awake)) n += Math.min(TOP, Math.max(0, (d.v[i] - calm) / PER));
  return n;
}
/** Tage, die nicht als Vergleich taugen: Einbruch und Infekt, dazu jeweils die AFTER_DAYS Tage danach (wie isCalm in overview.js). rows: Tagebuchzeilen */
export function offDays(rows) {
  const out = new Set();
  for (const r of rows) if (r.kind === 'day' && (crashRow(r) || r.infekt === 1)) for (let k = 0; k <= AFTER_DAYS; k++) out.add(addDays(r.datum, k));
  return out;
}
/**
 * days: Map Tag → { v (slotsOf), last, awake }, day: gezeigter Tag, normal(Tag): zählt als Vergleich, end: letztes Feld + 1 (heute: bis zum letzten Puls).
 * → null ohne Puls, sonst { score (null: zu wenig Tage), lo, hi (üblich bis end), word, n, prelim, gaps }
 */
export function dayLoad(days, day, { normal = () => true, end = N } = {}) {
  const own = days.get(day); if (!own || own.last === null) return null;
  const far = (k) => Math.abs(Date.parse(k) - Date.parse(day));
  const ref = [...days].filter(([k, d]) => k !== day && d.last !== null && normal(k) && coverage(d) >= COVER).sort((a, b) => far(a[0]) - far(b[0])).slice(0, MAX_DAYS).map(([, d]) => d);
  const gaps = coverage(own, end) < COVER, out = { score: null, lo: null, hi: null, word: '', n: ref.length, prelim: ref.length < ENOUGH, gaps };
  if (ref.length < FEW) return out;
  const calm = quant(ref.map(quiet), 0.5), all = points(own, calm, end), sums = (to) => ref.map((d) => points(d, calm, to));
  const usual = quant(sums(N), 0.5); if (!(usual > 0)) return out;
  const scale = (x) => 100 * (1 - 2 ** (-x / usual)), now = sums(end), lo = quant(now, 0.2), hi = quant(now, 0.8);
  out.score = Math.round(scale(all));
  if (!out.prelim) { out.lo = scale(lo); out.hi = scale(hi); if (!gaps) out.word = all > hi + (hi - lo) && out.score >= out.hi + 8 ? 'deutlich mehr als sonst' : all > hi ? 'mehr als sonst' : all < lo ? 'weniger als sonst' : 'wie sonst'; }
  return out;
}
/** Minuten mit geistiger Anstrengung: { min, by: [ohne Bewertung, leicht, mittel, schwer] }. Gleichzeitiges zählt einmal, mit der höheren Stufe; was am Vortag begann, zählt ab Mitternacht mit */
export function mindMinutes(acts, before, mind) {
  const at = new Int8Array(1440).fill(-1), by = [0, 0, 0, 0];
  const put = (e, from) => { if (e.act_name && mind(e.act_name)) for (let m = Math.max(0, from); m < Math.min(1440, from + (e.act_min || 0)); m++) at[m] = Math.max(at[m], e.act_strength || 0); };
  for (const e of before || []) put(e, actFrom(e) - 1440);
  for (const e of acts || []) put(e, actFrom(e));
  for (const s of at) if (s >= 0) by[s]++;
  return { min: by[0] + by[1] + by[2] + by[3], by };
}
/**
 * Kopf und Gefühle eines Tages, getrennt vom Puls: on: Map Tag → Einträge, mind(Name): geistig. usual: Mittleres der normalen Tage MIT solchen Einträgen
 * (ab RATED Tagen, sonst null); Tage ohne Eintrag sind unbekannt und zählen nicht als 0. → null ohne Einträge an diesem Tag
 */
export function mindLoad(on, day, { mind, normal = () => true, reach = 45 }) {
  const of = (k) => mindMinutes(on.get(k), on.get(addDays(k, -1)), mind), own = of(day); if (!own.min) return null;
  const ref = []; for (let i = -reach; i <= reach; i++) { const k = addDays(day, i); if (i && normal(k)) { const m = of(k).min; if (m) ref.push(m); } }
  return { ...own, n: ref.length, usual: ref.length >= RATED ? quant(ref, 0.5) : null };
}
/**
 * Belastung je Tag für Kurve und Überblick: dieselbe Zahl wie über der Pulskurve, für alle Tage mit Puls.
 * pulse: Map Tag → Pulsreihe der Uhr, watch: Garmin-Tage, bad: offDays(…)
 * → Map Tag → { score, part (heute, noch nicht zu Ende) }; Tage mit Lücken im Puls fehlen, sie wären zu niedrig
 */
export function dayScores({ pulse, watch, bad, today, from = '', reach = 45 }) {
  const by = new Map(watch.map((w) => [w.date, w])), out = new Map();
  const all = [...pulse].map(([k, v]) => [k, { ...slotsOf(v, k), awake: awakeOf(k, by.get(k), by.get(addDays(k, 1))) }]);
  for (const [k, d] of all) {
    if (k < from || k > today || d.last === null) continue;
    const a = addDays(k, -reach), b = addDays(k, reach), now = k === today;
    const l = dayLoad(new Map(all.filter(([x]) => x >= a && x <= b)), k, { normal: (x) => x !== today && !bad.has(x), end: now ? Math.floor(minuteOf(d.last) / SLOT) + 1 : N });
    if (l && l.score !== null && !l.gaps) out.set(k, { score: l.score, part: now });
  }
  return out;
}
