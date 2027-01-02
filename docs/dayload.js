// Wie anstrengend war der Tag? Eine Zahl von 0 bis 100 aus dem Puls der Uhr und der geistigen Anstrengung aus den Einträgen, gemessen an den eigenen normalen Tagen.
// Körperliche Einträge zählen nicht mit, sie stecken schon im Puls. Was geistig fehlt, ist unbekannt und nicht null: Dann gilt der eigene übliche Wert, am gezeigten Tag wie an den Vergleichstagen.
// Nur Rechnung, Darstellung in dayview.js. 50 = üblicher Tag. Kein medizinischer Wert und kein Guthaben: Wenig heißt nicht, dass mehr geht.
import { SLOT, actFrom, slotsOf, awakeOf, minuteOf } from './daycurve.js';
import { addDays, dayOf } from './survey.js';
import { crashRow, actCat } from './history.js';
import { AFTER_DAYS } from './overview.js';

/** Je 10 min 0–3 Punkte: einer je PER Schläge über dem ruhigen Wachpuls */
export const PER = 10, TOP = 3;
/** Normale Tage für Zahl (vorläufig) und Vergleich in Worten; Tage mit bewerteten geistigen Einträgen, ab denen diese mitzählen; so viel Wachzeit muss ein Vergleichstag mit Puls abdecken */
export const FEW = 3, ENOUGH = 7, RATED = 5, COVER = 0.8, MAX_DAYS = 28;
/** Zusätzlich zur Auswahl im Tagebuch: Anstrengendes, das man am Puls nicht sieht oder leicht vergisst. Beim ersten Benutzen kommt es ins Tagebuch */
export const CURVE_ACTS = { Telefonat: 'k', Duschen: 'p', Aufregung: 'k', 'Lärm und Reize': 'k' };
/** Zählt als geistig. „beides“ auch: Den Körper sieht man am Puls, den Kopf nicht */
export const isMind = (n) => ['k', 'b'].includes(actCat(n) ?? CURVE_ACTS[n]);
const N = 1440 / SLOT;
const quant = (list, q) => { const a = [...list].sort((x, y) => x - y), x = (a.length - 1) * q, i = Math.floor(x); return a[i] + (a[Math.min(i + 1, a.length - 1)] - a[i]) * (x - i); };
const inside = (i, w) => i * SLOT >= w.from && (i + 1) * SLOT <= w.to;
/** Ruhiger Wachpuls eines Tages: das untere Viertel der Wachzeit */
const quiet = (d) => { const w = d.v.filter((x, i) => x !== null && inside(i, d.awake)); return w.length ? quant(w, 0.25) : null; };
/** Anteil der Wachzeit mit Puls, bis Feld end */
export function coverage(d, end = N) { let n = 0, k = 0; for (let i = 0; i < end; i++) if (inside(i, d.awake)) { n++; if (d.v[i] !== null) k++; } return n ? k / n : 0; }
/** Punkte aus dem Puls bis Feld end. Körperliche Angaben stecken darin schon */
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
 * Geistige Anstrengung eines Tages: { at: Stufe je Minute (-1 nichts, 0 ohne Bewertung), min, by: [ohne Bewertung, leicht, mittel, schwer], rated }.
 * Gleichzeitiges zählt einmal, mit der höheren Stufe; was am Vortag begann, zählt ab Mitternacht mit
 */
export function mindOf(acts, before, mind) {
  const at = new Int8Array(1440).fill(-1), by = [0, 0, 0, 0];
  const put = (e, from) => { if (e.act_name && mind(e.act_name)) for (let m = Math.max(0, from); m < Math.min(1440, from + (e.act_min || 0)); m++) at[m] = Math.max(at[m], e.act_strength || 0); };
  for (const e of before || []) put(e, actFrom(e) - 1440);
  for (const e of acts || []) put(e, actFrom(e));
  for (const s of at) if (s >= 0) by[s]++;
  return { at, min: by[0] + by[1] + by[2] + by[3], by, rated: by[1] + by[2] + by[3] > 0 };
}
/** Punkte wie beim Puls: je 10 min leicht 1, mittel 2, schwer 3; ohne Bewertung wie leicht. to: Minute, bis zu der gezählt wird */
const mindPoints = (m, to = 1440) => { let n = 0; for (let i = 0; i < to; i++) if (m.at[i] >= 0) n += Math.max(1, m.at[i]); return n / SLOT; };
/**
 * Geistige Anstrengung aller Tage zum Nachschlagen. entries: Aktivitäten, mind(Name): geistig, now: Minute, bis zu der heute zählt
 * usual(Tag): Mittleres der anderen Tage im Umkreis mit mindestens einem bewerteten Eintrag (Anrufe trägt die App selbst ein, sie allein machen einen Tag nicht bekannt), ohne heute
 */
export function mindBook({ entries, mind = isMind, today, now = 1440, reach = 45 }) {
  const on = new Map(), cache = new Map();
  for (const e of entries) { const k = dayOf(e.datetime); if (on.has(k)) on.get(k).push(e); else on.set(k, [e]); }
  const of = (k) => { if (!cache.has(k)) { const m = mindOf(on.get(k), on.get(addDays(k, -1)), mind); cache.set(k, { ...m, pts: mindPoints(m) }); } return cache.get(k); };
  const usual = (day) => { const l = []; for (let i = -reach; i <= reach; i++) { const k = addDays(day, i); if (i && k !== today) { const m = of(k); if (m.rated) l.push(m.pts); } } return { n: l.length, pts: l.length >= RATED ? quant(l, 0.5) : null }; };
  return { of, usual, to: (day) => (day === today ? now : 1440) };
}
/**
 * days: Map Tag → { v (slotsOf), last, awake }, day: gezeigter Tag, normal(Tag): zählt als Vergleich, end: letztes Feld + 1 (heute: bis zum letzten Puls), book: mindBook(…)
 * Geistig zählt je Tag das Eingetragene, mindestens aber der übliche Wert (heute der Anteil bis jetzt): Wenig Eingetragenes kann auch heißen, dass etwas fehlt.
 * → null ohne Puls, sonst { score (null: zu wenig Tage), lo, hi (üblich bis end), word, n, prelim, gaps,
 *   head (Anteil der geistigen Anstrengung an score), mind: { min, by, n (bewertete Tage), from: 'own' | 'usual' (übliches Maß zählt) | null (zu wenig Tage, nur Puls) } }
 */
export function dayLoad(days, day, { normal = () => true, end = N, book = null } = {}) {
  const own = days.get(day); if (!own || own.last === null) return null;
  const far = (k) => Math.abs(Date.parse(k) - Date.parse(day));
  const ref = [...days].filter(([k, d]) => k !== day && d.last !== null && normal(k) && coverage(d) >= COVER).sort((a, b) => far(a[0]) - far(b[0])).slice(0, MAX_DAYS);
  const typ = book?.usual(day) ?? { n: 0, pts: null }, mine = book?.of(day), stop = book ? book.to(day) : 1440;
  const awakeShare = (d, to) => Math.min(1, Math.max(0, (to - d.awake.from) / (d.awake.to - d.awake.from || 1)));
  const floor = (d, to) => typ.pts * awakeShare(d, to), head = (k, d, to) => (typ.pts === null ? 0 : Math.max(mindPoints(book.of(k), to), floor(d, to)));
  const gaps = coverage(own, end) < COVER, out = { score: null, lo: null, hi: null, word: '', n: ref.length, prelim: ref.length < ENOUGH, gaps, head: 0,
    mind: { min: mine?.min ?? 0, by: mine?.by ?? [0, 0, 0, 0], n: typ.n, from: typ.pts === null ? null : mindPoints(mine, stop) >= floor(own, stop) ? 'own' : 'usual' } };
  if (ref.length < FEW) return out;
  const calm = quant(ref.map(([, d]) => quiet(d)), 0.5), sums = (to, min) => ref.map(([k, d]) => points(d, calm, to) + head(k, d, min));
  const mental = head(day, own, stop), all = points(own, calm, end) + mental, usual = quant(sums(N, 1440), 0.5); if (!(usual > 0)) return out;
  const scale = (x) => 100 * (1 - 2 ** (-x / usual)), now = sums(end, stop), lo = quant(now, 0.2), hi = quant(now, 0.8);
  out.score = Math.round(scale(all)); out.head = all > 0 ? Math.round((out.score * mental) / all) : 0;
  if (!out.prelim) { out.lo = scale(lo); out.hi = scale(hi); if (!gaps) out.word = all > hi + (hi - lo) && out.score >= out.hi + 8 ? 'deutlich mehr als sonst' : all > hi ? 'mehr als sonst' : all < lo ? 'weniger als sonst' : 'wie sonst'; }
  return out;
}
/**
 * Belastung je Tag für Kurve und Überblick: dieselbe Zahl wie über der Pulskurve, für alle Tage mit Puls.
 * pulse: Map Tag → Pulsreihe der Uhr, watch: Garmin-Tage, bad: offDays(…), book: mindBook(…)
 * → Map Tag → { score, part (heute, noch nicht zu Ende) }; Tage mit Lücken im Puls fehlen, sie wären zu niedrig
 */
export function dayScores({ pulse, watch, bad, today, from = '', reach = 45, book = null }) {
  const by = new Map(watch.map((w) => [w.date, w])), out = new Map();
  const all = [...pulse].map(([k, v]) => [k, { ...slotsOf(v, k), awake: awakeOf(k, by.get(k), by.get(addDays(k, 1))) }]);
  for (const [k, d] of all) {
    if (k < from || k > today || d.last === null) continue;
    const a = addDays(k, -reach), b = addDays(k, reach), now = k === today;
    const l = dayLoad(new Map(all.filter(([x]) => x >= a && x <= b)), k, { normal: (x) => x !== today && !bad.has(x), end: now ? Math.floor(minuteOf(d.last) / SLOT) + 1 : N, book });
    if (l && l.score !== null && !l.gaps) out.set(k, { score: l.score, part: now });
  }
  return out;
}
