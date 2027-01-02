// Atemübung mit Takt: Folgt der Puls dem vorgegebenen Atemtakt? Reine Rechnung, ohne Browser testbar. Kein Medizinprodukt.
// Der Puls-Hub allein zeigt das nicht: Er ist auch bei falschem Tempo groß. Gezählt wird deshalb je Atemzug, ob die Pulswelle an derselben
// Stelle des Takts liegt wie sonst in dieser Übung. Atmet man im eigenen Tempo, wandert sie. Die Schwellen sind Annahmen, mit einer
// Simulation geprüft (tests/unit/paced.test.js), nicht an echten Messreihen. Die Tiefe der Atmung lässt sich so nicht erkennen.
import { LiveFilter } from './live.js';

export const PACED = {
  phase: 45,          // Grad: so weit darf die Pulswelle von ihrer üblichen Stelle abweichen. Zufällig trifft das etwa jeder vierte Atemzug
  minAmp: 1,          // /min: kleinere Wellen gelten nicht als Mitschwingen
  weak: 1.5,          // /min: schwingt der Puls im Median schwächer, ist keine Aussage über den Takt möglich
  maxReplaced: 0.2,   // Anteil ersetzter Schläge, ab dem ein Atemzug nicht messbar ist
  minCycles: 12, minShare: 0.6, maxExtra: 0.05, // sonst ist die Übung nicht auswertbar
  good: 0.8, low: 0.5, partMin: 3, // Anteil im Takt; Minuten, die Anfang und Rest für „Die ersten … Minuten“ mindestens haben
  bins: 16,
};
const med = (v) => { const s = [...v].sort((a, b) => a - b), n = s.length; return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : null; };
const hrOf = (b) => (b.length ? 60000 * b.length / b.reduce((p, x) => p + x.rr, 0) : null);

/**
 * rrMs ab Beginn der Aufnahme, start = Taktbeginn (s), cycleS = Dauer eines Atemzugs.
 * → { cycles: [1 im Takt | 0 nicht | null nicht messbar], n (messbar), hit, amp (Median der Welle, halbe Höhe, /min),
 *     shape (mittlere Pulswelle eines Atemzugs, Abweichung vom Mittel in /min) | null, hr_before, hr_during }
 */
export function pacedFollow(rrMs, start, cycleS) {
  const f = new LiveFilter(), beats = [];
  for (const r of rrMs) beats.push(...f.push(r));
  beats.push(...f.flush());
  const end = beats.length ? beats.at(-1).t : 0, N = Math.max(0, Math.floor((end - start) / cycleS + 0.1)), cyc = [];
  for (let k = 0; k < N; k++) {
    const a = start + k * cycleS, all = beats.filter((b) => b.t > a && b.t <= a + cycleS), s = all.filter((b) => !b.replaced);
    const covered = all.reduce((p, b) => p + b.raw / 1000, 0) / cycleS;
    if (s.length < 4 || 1 - s.length / all.length > PACED.maxReplaced || covered < 0.7 || covered > 1.3) { cyc.push(null); continue; }
    const P = s.map((b) => [(b.t - b.rr / 2000 - a) / cycleS, 60000 / b.rr]), m = P.reduce((p, x) => p + x[1], 0) / P.length;
    let u = 0, v = 0; for (const [x, y] of P) { u += (y - m) * Math.cos(2 * Math.PI * x); v += (y - m) * Math.sin(2 * Math.PI * x); }
    u *= 2 / P.length; v *= 2 / P.length;
    cyc.push({ amp: Math.hypot(u, v), ph: Math.atan2(v, u), pts: P.map(([x, y]) => [x, y - m]) });
  }
  const ok = cyc.filter(Boolean), ref = Math.atan2(ok.reduce((p, c) => p + Math.sin(c.ph), 0), ok.reduce((p, c) => p + Math.cos(c.ph), 0));
  const lim = Math.cos(PACED.phase * Math.PI / 180), isHit = (c) => c.amp >= PACED.minAmp && Math.cos(c.ph - ref) >= lim;
  const hits = ok.filter(isHit), B = Array.from({ length: PACED.bins }, () => []);
  for (const c of hits) for (const [x, y] of c.pts) B[Math.min(PACED.bins - 1, Math.max(0, Math.floor(x * PACED.bins)))].push(y);
  const t0 = Math.min(10, start / 4); // Einschwingen: die ersten Sekunden vor dem Takt zählen nicht
  const before = beats.filter((b) => b.t > t0 && b.t <= start);
  return {
    cycles: cyc.map((c) => (c ? +isHit(c) : null)), n: ok.length, hit: hits.length, amp: med(ok.map((c) => c.amp)),
    shape: hits.length >= 6 && B.every((b) => b.length >= 3) ? B.map((b) => b.reduce((p, y) => p + y, 0) / b.length) : null,
    hr_before: start - t0 >= 20 && before.length >= 15 ? hrOf(before) : null,
    hr_during: N ? hrOf(beats.filter((b) => b.t > start && b.t <= start + N * cycleS)) : null,
  };
}

/** Anfang im Takt, Rest nicht: Zahl der guten Minuten oder null */
function goodStart(cycles, cycleS) {
  const share = (c) => { const v = c.filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const total = cycles.length * cycleS / 60; let best = null;
  for (let m = PACED.partMin; m <= total - PACED.partMin + 0.01; m++) {
    const k = Math.round(m * 60 / cycleS), a = share(cycles.slice(0, k)), b = share(cycles.slice(k));
    const d = cycles.reduce((p, c, i) => p + (c == null ? 0 : i < k ? c : 1 - c), 0); // passt am besten: davor im Takt, danach nicht
    if (a >= PACED.good && b != null && b < PACED.low && (!best || d > best.d)) best = { m, d };
  }
  return best?.m ?? null;
}

/**
 * Urteil über eine Übung. f = pacedFollow, o = { cycleS, breath (Atemzüge/min aus dem EKG oder null), disconnects, extra (Anteil Extraschläge) }
 * kind: good | part (minutes) | mixed | fast | low | weak | bad (why: short | link | extra | signal)
 */
export function pacedVerdict(f, { cycleS, breath = null, disconnects = 0, extra = 0 }) {
  if (f.cycles.length < PACED.minCycles) return { kind: 'bad', why: 'short' };
  if (disconnects > 0) return { kind: 'bad', why: 'link' };
  if (extra > PACED.maxExtra) return { kind: 'bad', why: 'extra' };
  if (f.n < PACED.minCycles || f.n < PACED.minShare * f.cycles.length) return { kind: 'bad', why: 'signal' };
  const share = f.hit / f.n, pace = 60 / cycleS;
  if (share >= PACED.good) return { kind: 'good' };
  if (f.amp < PACED.weak) return { kind: 'weak' };
  const minutes = goodStart(f.cycles, cycleS);
  if (minutes) return { kind: 'part', minutes };
  if (share >= PACED.low) return { kind: 'mixed' };
  // Atemtempo aus dem EKG: erst ab 0,7/min Abstand, und nicht beim Doppelten, das auch ein Rechenfehler sein kann
  return { kind: breath >= pace + 0.7 && breath <= pace * 1.7 ? 'fast' : 'low' };
}
