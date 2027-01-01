// Wie anstrengend war der Tag? Eine Zahl von 0 bis 100 aus dem Puls der Uhr und den bewerteten Aktivitäten, gemessen an den eigenen normalen Tagen.
// Nur Rechnung, Darstellung in dayview.js. 50 = üblicher Tag. Kein medizinischer Wert und kein Guthaben: Wenig heißt nicht, dass mehr geht.
import { SLOT, actFrom } from './daycurve.js';

/** Je 10 min 0–3 Punkte: Puls je PER Schläge über dem ruhigen Wachpuls, Angaben leicht 1, mittel 2, schwer 3; es zählt das Höhere */
export const PER = 10, TOP = 3;
/** Normale Tage für Zahl (vorläufig) und Vergleich in Worten; Tage mit Bewertungen, bis auch sie verglichen werden; so viel Wachzeit muss ein Vergleichstag mit Puls abdecken */
export const FEW = 3, ENOUGH = 7, RATED = 3, COVER = 0.8, MAX_DAYS = 28;
const N = 1440 / SLOT;
const quant = (list, q) => { const a = [...list].sort((x, y) => x - y), x = (a.length - 1) * q, i = Math.floor(x); return a[i] + (a[Math.min(i + 1, a.length - 1)] - a[i]) * (x - i); };
const inside = (i, w) => i * SLOT >= w.from && (i + 1) * SLOT <= w.to;
/** Ruhiger Wachpuls eines Tages: das untere Viertel der Wachzeit */
const quiet = (d) => { const w = d.v.filter((x, i) => x !== null && inside(i, d.awake)); return w.length ? quant(w, 0.25) : null; };
/** Anteil der Wachzeit mit Puls, bis Feld end */
export function coverage(d, end = N) { let n = 0, k = 0; for (let i = 0; i < end; i++) if (inside(i, d.awake)) { n++; if (d.v[i] !== null) k++; } return n ? k / n : 0; }
const part = (e, i) => Math.max(0, Math.min(actFrom(e) + e.act_min, (i + 1) * SLOT) - Math.max(actFrom(e), i * SLOT)) / SLOT;

/** Punkte bis Feld end: pulse (Puls), felt (was die Angaben darüber hinaus beitragen), by: Punkte je Aktivität */
export function points(d, calm, end = N) {
  let pulse = 0, felt = 0; const by = new Map(), acts = d.acts.filter((e) => e.act_name);
  for (let i = 0; i < end; i++) {
    const p = d.v[i] !== null && inside(i, d.awake) ? Math.min(TOP, Math.max(0, (d.v[i] - calm) / PER)) : 0;
    const on = acts.map((e) => ({ e, n: part(e, i) })).filter((x) => x.n > 0), f = Math.max(0, ...on.map((x) => (x.e.act_strength || 0) * x.n)), all = Math.max(p, f);
    pulse += p; felt += all - p;
    const main = on.sort((a, b) => (b.e.act_strength || 0) - (a.e.act_strength || 0) || b.n - a.n)[0]; // gleichzeitig: nur bei der stärksten zählen
    if (main) by.set(main.e.act_name, (by.get(main.e.act_name) || 0) + Math.max(f, p * main.n));
  }
  return { pulse, felt, by };
}
/**
 * days: Map Tag → { v (slotsOf), last, awake, acts }, day: gezeigter Tag, normal(Tag): zählt als Vergleich, end: letztes Feld + 1 (heute: bis zum letzten Puls).
 * → null ohne Puls, sonst { score (null: zu wenig Tage), pulse, felt (Anteile an score), lo, hi (üblich bis end), word, n, prelim, unrated, gaps, top }
 */
export function dayLoad(days, day, { normal = () => true, end = N } = {}) {
  const own = days.get(day); if (!own || own.last === null) return null;
  const far = (k) => Math.abs(Date.parse(k) - Date.parse(day));
  const ref = [...days].filter(([k, d]) => k !== day && d.last !== null && normal(k) && coverage(d) >= COVER).sort((a, b) => far(a[0]) - far(b[0])).slice(0, MAX_DAYS).map(([, d]) => d);
  const gaps = coverage(own, end) < COVER, out = { score: null, pulse: 0, felt: 0, lo: null, hi: null, word: '', n: ref.length, prelim: ref.length < ENOUGH, unrated: false, gaps, top: [] };
  if (ref.length < FEW) return out;
  const calm = quant(ref.map(quiet), 0.5), me = points(own, calm, end), rated = ref.filter((d) => d.acts.some((e) => e.act_strength));
  // Vergleichstage ohne Bewertung: dort ist unbekannt, was nicht am Puls zu sehen war; dafür gilt das Mittlere der bewerteten Tage
  const known = rated.length >= RATED, sums = (to) => { const extra = known ? quant(rated.map((d) => points(d, calm, to).felt), 0.5) : 0; return ref.map((d) => { const p = points(d, calm, to); return p.pulse + (known && rated.includes(d) ? p.felt : extra); }); };
  const usual = quant(sums(N), 0.5); if (!(usual > 0)) return out;
  const scale = (x) => 100 * (1 - 2 ** (-x / usual)), all = me.pulse + me.felt, score = Math.round(scale(all)), now = end < N ? sums(end) : sums(N), lo = quant(now, 0.2), hi = quant(now, 0.8);
  out.unrated = !known && me.felt > 0;
  Object.assign(out, { score, pulse: all ? (score * me.pulse) / all : 0, felt: all ? (score * me.felt) / all : 0, top: [...me.by].filter(([, n]) => n >= TOP).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n) });
  if (!out.prelim) { out.lo = scale(lo); out.hi = scale(hi); if (!out.unrated && !gaps) out.word = all > hi + (hi - lo) && score >= out.hi + 8 ? 'deutlich mehr als sonst' : all > hi ? 'mehr als sonst' : all < lo ? 'weniger als sonst' : 'wie sonst'; }
  return out;
}
