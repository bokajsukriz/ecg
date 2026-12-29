// Resonanztest: Bei welchem Atemtempo schwingt der Puls am stärksten mit? Sechs Tempi, verteilt auf zwei Blöcke pro Tag.
// Reine Funktionen (Plan, Messwert je Tempo, Urteil), ohne Browser testbar. Kein Medizinprodukt: Das Ergebnis beschreibt
// die größte Pulsschwankung im Atemtakt, keinen nachgewiesenen Vorteil gegenüber pauschal 6 Atemzügen pro Minute.
// Die Schwellen sind Annahmen, mit einer Simulation geprüft (tools/resonanz_simulation.mjs), nicht an echten Messreihen.
import { LiveFilter } from './live.js';

export const RES = {
  paces: [4.5, 5, 5.5, 6, 6.5, 7],
  lead: 15, step: 150, tail: 15,   // s: normal atmen, je Tempo (auf ganze Atemzüge gerundet, 144 bis 156), normal atmen → 3 Tempi in etwa 8 min
  settle: 30,                      // s je Tempo, die nicht zählen (Einschwingen)
  days: 4, maxDays: 6,             // Urteil nach 4 Tagen, wenn nicht eindeutig noch einmal nach 6
  maxReplaced: 0.2, minCycles: 6, maxRest: 0.15, // ersetzte Schläge, ganze Atemzüge, Reststreuung/Puls (z. B. Vorhofflimmern); sonst ist ein Tempo nicht auswertbar
  alpha: 0.05, minGain: 0.1, maxWidth: 1,
};
export const BLOCKS_PER_DAY = 2;
/** Ein- und Ausatmen bei jedem Tempo im selben Verhältnis 40:60 */
export const paceSplit = (perMin) => ({ inhale: 24 / perMin, exhale: 36 / perMin });

/** Zufall aus einem Text: derselbe Test hat immer denselben Plan, auch nach dem Wiederherstellen eines Backups */
export function seeded(text) {
  let a = 2166136261;
  for (const c of String(text)) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(a, rnd) {
  const s = [...a];
  for (let i = s.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [s[i], s[j]] = [s[j], s[i]]; }
  return s;
}

/**
 * Tempi je Block. Jeder Block enthält ein langsames, ein mittleres und ein schnelles Tempo, damit schon innerhalb eines Blocks
 * verglichen werden kann. Jeder zweite Tag ist die Umkehrung des vorigen: Was morgens zuerst kam, kommt dann abends zuletzt.
 */
export function resonancePlan(testId, days = RES.maxDays) {
  const rnd = seeded(testId), P = RES.paces, out = [];
  for (let d = 0; d < days; d += 2) {
    const a = [], b = [];
    for (let i = 0; i < P.length; i += 2) { const flip = rnd() < 0.5; a.push(P[i + (flip ? 1 : 0)]); b.push(P[i + (flip ? 0 : 1)]); }
    const one = shuffle(a, rnd), two = shuffle(b, rnd);
    out.push(one, two, [...two].reverse(), [...one].reverse());
  }
  return out.slice(0, days * BLOCKS_PER_DAY);
}

/** Lineares Gleichungssystem (Gauß mit Pivot); null, wenn nicht lösbar */
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-9) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}

/**
 * Messwert je Tempo: Pulsschwankung im Atemtakt (/min, von unten nach oben) aus einem Sinus bei der Taktfrequenz mit Oberwelle und
 * linearem Trend. Unempfindlicher gegen einzelne Extraschläge als höchster minus niedrigster Puls. Vom Fehlerfilter ersetzte Schläge
 * bleiben draußen. steps: [{ per_min, start_s, end_s }] auf der RR-Achse.
 */
export function stepSwings(rrMs, steps) {
  const f = new LiveFilter(), beats = [];
  for (const rr of rrMs) beats.push(...f.push(rr));
  beats.push(...f.flush());
  return steps.map((s) => {
    const L = 60 / s.per_min, from = s.start_s + Math.ceil(RES.settle / L) * L, cycles = Math.floor((s.end_s - from) / L + 0.02), to = from + cycles * L;
    const all = beats.filter((b) => b.t > from && b.t <= to), ok = all.filter((b) => !b.replaced);
    const res = { per_min: s.per_min, cycles: Math.max(0, cycles), replaced: all.length ? 1 - ok.length / all.length : null, swing: null };
    // fehlen Schläge (Lücke), deckt ihre Summe das Fenster nicht ab
    const covered = all.reduce((a, b) => a + b.raw / 1000, 0) / (cycles * L);
    if (cycles < RES.minCycles || covered < 0.9 || res.replaced > RES.maxReplaced) return res;
    const w = 2 * Math.PI / L, X = ok.map((b) => { const t = b.t - b.raw / 2000 - from; return [1, t / (cycles * L), Math.cos(w * t), Math.sin(w * t), Math.cos(2 * w * t), Math.sin(2 * w * t)]; });
    const y = ok.map((b) => 60000 / b.raw), n = 6;
    const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => X.reduce((a, r) => a + r[i] * r[j], 0)));
    const c = solve(A, Array.from({ length: n }, (_, i) => X.reduce((a, r, k) => a + r[i] * y[k], 0)));
    const v = c && 2 * Math.hypot(c[2], c[3]);
    const rest = c && Math.sqrt(X.reduce((a, r, k) => a + (y[k] - r.reduce((p, q, j) => p + q * c[j], 0)) ** 2, 0) / y.length) / (y.reduce((a, b) => a + b, 0) / y.length);
    if (v > 0 && rest <= RES.maxRest) res.swing = v;
    return res;
  });
}

// ---------- Urteil
const MID = 5.75, lo = RES.paces[0], hi = RES.paces.at(-1);
/** Parabel über das Tempo; jeder Block hat sein eigenes Niveau (Tagesform, morgens/abends), das vorher abgezogen wird */
function prepare(blocks) {
  const rows = [];
  blocks.forEach((b) => {
    const m = [0, 0]; for (const s of b) { m[0] += (s.per_min - MID) / b.length; m[1] += (s.per_min - MID) ** 2 / b.length; }
    for (const s of b) rows.push([s.per_min - MID - m[0], (s.per_min - MID) ** 2 - m[1]]);
  });
  let a = 0, b = 0, d = 0; for (const [p, q] of rows) { a += p * p; b += p * q; d += q * q; }
  const det = a * d - b * b;
  return { rows, inv: (u, v) => [(d * u - b * v) / det, (a * v - b * u) / det], det };
}
const centre = (g) => { const m = g.reduce((a, v) => a + v, 0) / g.length; return g.map((v) => v - m); };
function fit(P, y) {
  let u = 0, v = 0; for (let i = 0; i < y.length; i++) { u += P.rows[i][0] * y[i]; v += P.rows[i][1] * y[i]; }
  const [b1, b2] = P.inv(u, v);
  return { b1, b2, ss: b1 * u + b2 * v };
}
const curve = (c, f) => c.b1 * (f - MID) + c.b2 * (f - MID) ** 2;
function peak(c) {
  if (c.b2 < 0) return Math.min(hi, Math.max(lo, MID - c.b1 / (2 * c.b2)));
  return curve(c, lo) > curve(c, hi) ? lo : hi;
}
const half = (v) => Math.round(v * 2) / 2;

/**
 * Stand je Tempo: rel = Anteil am Durchschnitt der gemessenen Tempi, um das Niveau der Blöcke bereinigt; swing = dasselbe
 * in /min (rel mal mittlere Pulsschwankung); n = Zahl der Messungen. Noch nicht gemessene Tempi: null.
 */
export function profile(blocks) {
  const all = blocks.flat(), P = RES.paces.filter((p) => all.some((s) => s.per_min === p));
  const eff = new Map(P.map((p) => [p, 0])), logs = blocks.map((b) => b.map((s) => [s.per_min, Math.log(s.swing)])), avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  for (let k = 0; k < 200; k++) {
    const lvl = logs.map((b) => avg(b.map(([p, v]) => v - eff.get(p))));
    for (const p of P) eff.set(p, avg(logs.flatMap((b, i) => b.filter(([q]) => q === p).map(([, v]) => v - lvl[i]))));
    const m = avg([...eff.values()]); for (const p of P) eff.set(p, eff.get(p) - m);
  }
  const mid = Math.exp(avg(all.map((s) => Math.log(s.swing))));
  return RES.paces.map((p) => {
    const own = all.filter((s) => s.per_min === p);
    return { per_min: p, rel: own.length ? Math.exp(eff.get(p)) : null, swing: own.length ? mid * Math.exp(eff.get(p)) : null, n: own.length };
  });
}

/**
 * Urteil über gültige Blöcke [[{ per_min, swing }]]:
 *   kind 'clear' (ein Tempo), 'range' (Bereich from–to) oder 'none' (kein klarer Favorit); pace = Vorschlag für die Atemübung.
 * Mischtest: Ist die Kurve stärker gebogen als bei zufällig vertauschten Tempi? Dann 80-%-Bereich des Gipfels aus den Abweichungen.
 */
export function verdict(blocks, { runs = 999, seed = 'urteil' } = {}) {
  const rnd = seeded(seed), P = prepare(blocks), parts = blocks.map((b) => centre(b.map((s) => Math.log(s.swing)))), y = parts.flat();
  const c = fit(P, y), top = peak(c);
  let k = 0;
  for (let i = 0; i < runs; i++) if (fit(P, parts.flatMap((g) => shuffle(g, rnd))).ss >= c.ss - 1e-12) k++;
  const p = (1 + k) / (runs + 1);
  const grid = Array.from({ length: 26 }, (_, i) => curve(c, lo + i / 10)), gain = Math.exp(Math.max(...grid) - Math.min(...grid)) - 1;
  const fitted = P.rows.map((r) => c.b1 * r[0] + c.b2 * r[1]), scale = Math.sqrt(y.length / Math.max(1, y.length - blocks.length - 2));
  const res = y.map((v, i) => (v - fitted[i]) * scale), tops = [];
  // die Parabel hat eigene Spaltenmittel je Block abgezogen, deshalb genügt es, Abweichungen neu zu ziehen
  for (let i = 0; i < runs; i++) tops.push(peak(fit(P, fitted.map((v) => v + res[Math.floor(rnd() * res.length)]))));
  tops.sort((a, b) => a - b);
  const from = tops[Math.floor(0.1 * runs)], to = tops[Math.floor(0.9 * runs)], base = { p, gain, top, from, to, profile: profile(blocks) };
  if (p > RES.alpha || gain < RES.minGain) return { ...base, kind: 'none', pace: 6 };
  if (c.b2 < 0 && to - from <= RES.maxWidth && from > lo + 0.05 && to < hi - 0.05) return { ...base, kind: 'clear', pace: half(top) };
  return { ...base, kind: 'range', pace: half(top), from: half(from), to: half(to), edge: from <= lo + 0.05 && to < hi - 0.05 ? 'low' : to >= hi - 0.05 && from > lo + 0.05 ? 'high' : null };
}

// ---------- Stand des Tests
/**
 * Ein ganzer Tag: die drei stärksten der sechs Tempi. Jeder Wert zählt im Verhältnis zum Mittel seines Blocks, weil der Puls morgens und
 * abends verschieden stark schwankt; beide Blöcke enthalten je ein langsames, mittleres und schnelles Tempo. Spätere Tage ändern nichts daran.
 * swing = so bereinigter Puls-Hub in /min.
 */
export function dayTop(blocks, n = 3) {
  const level = (b) => b.reduce((a, s) => a + Math.log(s.swing), 0) / b.length, day = level(blocks.flat());
  return blocks.flatMap((b) => { const m = level(b); return b.map((s) => ({ per_min: s.per_min, swing: s.swing * Math.exp(day - m) })); })
    .sort((a, b) => b.swing - a.swing).slice(0, n);
}

/** Ergebnis je Aufnahme für die Auswertung; res = study_meta.resonance { test, block, steps }; Störungen machen den Block ungültig */
export function blockResult(rrMs, res, { reason = 'completed', disconnects = 0, extra = 0 } = {}) {
  const steps = stepSwings(rrMs, (res.steps || []).filter((s) => s.end_s != null));
  const why = reason !== 'completed' || steps.length < 3 ? 'vorzeitig beendet'
    : disconnects > 0 ? 'die Verbindung zum Gurt war unterbrochen'
      : extra > 0.05 * rrMs.length ? 'zu viele Extraschläge für diese Auswertung'
        : steps.some((s) => s.swing == null) ? 'der Puls war zu unregelmäßig oder das Signal gestört' : null;
  return { test: res.test, block: res.block, steps, valid: !why, why };
}

/**
 * Stand des laufenden Tests aus allen Aufnahmen: recs = [{ time, day, r: blockResult }] (ohne Papierkorb). Zählt je Block die erste
 * gültige Aufnahme. Nach 4 Tagen Urteil; ist es nicht eindeutig, laufen 2 weitere Tage. shown = Test, dessen Urteil schon vorher
 * gezeigt werden soll. interim = Zwischenstand je Tempo nach jedem gültigen Block (profile), null ohne Block.
 * days = fertige Tage mit ihren Top 3 (dayTop).
 */
export function testState(recs, { test = null, today = null, shown = null } = {}) {
  const sorted = [...recs].sort((a, b) => a.time - b.time), id = test || sorted.at(-1)?.r.test || null;
  const own = sorted.filter((x) => x.r.test === id), got = new Map();
  for (const x of own) if (x.r.valid && !got.has(x.r.block)) got.set(x.r.block, x);
  let next = 0; while (got.has(next)) next++;
  const early = RES.days * BLOCKS_PER_DAY, full = RES.maxDays * BLOCKS_PER_DAY, blocks = (n) => Array.from({ length: n }, (_, i) => got.get(i).r.steps);
  let result = null, unclear = false;
  if (next >= early) {
    const v = verdict(blocks(early));
    if (v.kind === 'clear') result = { ...v, days: RES.days };
    else if (next >= full) result = { ...verdict(blocks(full)), days: RES.maxDays };
    else { unclear = true; if (shown && shown === id) result = { early: true, ...verdict(blocks(next)), days: Math.ceil(next / BLOCKS_PER_DAY) }; }
  }
  const days = Array.from({ length: RES.maxDays }, (_, d) => Array.from({ length: BLOCKS_PER_DAY }, (_, k) => got.get(d * BLOCKS_PER_DAY + k)?.r.steps))
    .map((b, d) => (b.every(Boolean) ? { day: d + 1, top: dayTop(b) } : null)).filter(Boolean);
  return { test: id, next, days, total: unclear || next > early ? full : early, unclear, result, interim: got.size ? profile([...got.values()].map((x) => x.r.steps)) : null, today: [...got.values()].filter((x) => x.day === today).length, last: own.at(-1) || null };
}
