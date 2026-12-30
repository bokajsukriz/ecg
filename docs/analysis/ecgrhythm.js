// Rhythmusanalyse aus dem rohen EKG (Messart „EKG“): jeder Herzschlag wird direkt im EKG gesucht und eingeordnet, daraus werden
// Muster gebildet. Anders als beatcheck.js braucht das keine RR-Abstände vom Gurt. Dieselbe Rechnung läuft live auf den letzten Sekunden.
// Keine Diagnose: Benannt wird nur, was zu sehen ist (früh, breiter, Pause, unregelmäßig). Herleitung und Trefferquoten: doku/RHYTHMUS.md.
import { F, median, max, gradient, uniformFilterNearest, corrcoef, roundHalfEven } from './num.js';
import { butterSos, sosfiltfilt } from './signal.js';
import { ecgSlots, ECG_MIN_SEG_S } from './ecg.js';
import { applyModel } from './ectomodel.js';
import { rhythmCheck, PAUSE_MS, PAUSE_REL } from './rhythm.js';

export const ER = {
  thr: 0.28, refr: 0.2, tWin: 0.4, tFrac: 0.45, back: 1.6, backThr: 0.18, // Suche: Schwelle (Anteil der üblichen Steilheit), Sperrzeit (s), T-Welle, Rücksuche
  same: 0.9, wide: 1.25, other: 0.75, // Form: Korrelation mit dem normalen Schlag, relative Breite
  early: 0.8, prev: 0.87, // früh: Anteil des üblichen Abstands; prev: Anteil des vorigen Abstands
  earlyBack: 0.87, back2: 1.2, // nur etwas früh: zählt, wenn der nächste Abstand gleich wieder um 20 % länger ist (Atmung schwankt weicher)
  form: [-0.122, 3.688, -0.808, 3.404, 0.991, -1.58, 1.178], // Gewichte des Formwerts, siehe shapeScore
  u1: -0.95, early1: 0.86, u2: 1.6, early2: 0.9, u3: 5.25, tooLate: 1.1, uIrr: 1.6, // uIrr: in ungeordneter Folge sagt die Frühzeitigkeit nichts; breit ab diesem Formwert: bei frühen, leicht frühen und nicht frühen Schlägen
  runDf: 1.5, noP: 2.4, // langsame breite Folge aus der Kammer: Abweichung der Form und der P-Welle (Vielfaches des Üblichen)
  runOn: 0.85, runStay: 0.87, runEnd: 1.15, runMax: 0.76, runRr: 0.65, runCalm: 0.06, // schmale Folgen: Beginn, Dauer, Ende, höchster mittlerer Abstand (Anteil, s), Ruhe des Takts davor
  afterV: 0.65, // nach einem breiten Schlag ist der nächste leicht scheinbar früh, weil die Zacke breiter Schläge später liegt
  lone: 0.9, loneEarly: 0.87, lonePause: 1.1, // einzelner breiter Schlag: zählt nur mit ähnlichem zweiten oder früh (Anteil des Üblichen) mit Pause danach
  alike: 0.8, restless: 0.5, // Folgen anders geformter Schläge: untereinander ähnlich, sonst bei Unruhe (Anteil der Störschwelle) als gestört
  irrSoft: 0.35, // ab diesem Anteil an Sprüngen sind frühe Schläge mit normaler Form nicht mehr sicher Extraschläge
  // Doppelzacke: bis zu diesen Abständen (s) fällt die flachere Zacke weg, wenn ihre Steilheit unter dem Anteil liegt; unter dem ersten Abstand
  // auch bei anderer Form. Die spätere Zacke gilt nur, wenn sie um dblLate steiler ist
  dblEnd: [0.27, 0.31, 0.36], dblSlope: [0.9, 0.62, 0.5], dblLate: 1.25,
  dblMin: 0.22, dblCalm: 0.2, dblPause: [0.4, 1.6, 2.3], // Ausnahme: ab diesem Abstand (s) bleibt die zweite Zacke, wenn sie steil genug ist und der nächste Schlag erst nach 1,6 bis 2,3 üblichen Abständen kommt
  noise: 0.13, maxAmp: 3, flat: 4, // Störung: Unruhe zwischen den Schlägen (Anteil der Steilheit), Ausschlag, flache Linie (µV)
  ctx: 10, minBeats: 8, // Umgebung für den üblichen Abstand (Schläge davor und danach); darunter keine Einordnung
  fast: 100, slow: 50, rateBeats: 10, rateS: 30, // anhaltend schnell oder langsam: Median über 10 Schläge, mindestens 30 s
  coreMin: 20, coreNear: 0.7, coreSame: 0.5, // Grundtakt ohne frühe Schläge: Anteil nahe am Median (±10 %) und Anteil ähnlicher Nachbarn (±8 %)
  irrBeats: 100, irrStep: 20, turnMax: 0.85, // unregelmäßig: Fenster von 100 Schlägen; mehr Richtungswechsel hieße abwechselnd kurz und lang
};
/** Klassen: N normal, S früh mit normaler Form, V früh und breiter/anders geformt, U nicht einzuordnen, X im gestörten EKG */
export const CLS = { N: 'normal', S: 'vorhof', V: 'kammer', U: 'unklar', X: 'gestoert' };
const isE = (b) => b.c === 'S' || b.c === 'V';

/** Filtern und Steilheit berechnen; Lücken bleiben NaN. fsNom: Rate der Datei, fs: geschätzte wahre Rate */
export function prepare(ecg, fsNom, fs) {
  const x = F(ecg.ecg_uV), pos = ecgSlots(ecg, fsNom), n = x.length ? pos[pos.length - 1] + 1 : 0;
  const xm = new Float64Array(n).fill(NaN), slope = new Float64Array(n).fill(NaN), segs = [], raw = new Float64Array(n).fill(NaN);
  for (let a = 0; a < pos.length;) {
    let b = a + 1; while (b < pos.length && pos[b] - pos[b - 1] === 1) b++;
    if (b - a >= ECG_MIN_SEG_S * fs) {
      const xs = x.subarray(a, b), y = sosfiltfilt(butterSos(2, 35 / (fs / 2), 'low'), sosfiltfilt(butterSos(1, 0.5 / (fs / 2), 'high'), xs));
      raw.set(xs, pos[a]); xm.set(y, pos[a]);
      slope.set(uniformFilterNearest(gradient(y).map(Math.abs), roundHalfEven(0.06 * fs)), pos[a]);
      segs.push([pos[a], pos[b - 1] + 1]);
    }
    a = b;
  }
  return { fs, n, raw, xm, slope, segs };
}

const span = (v, a, b) => { let lo = Infinity, hi = -Infinity; for (let i = Math.max(0, a); i < Math.min(v.length, b); i++) { if (v[i] < lo) lo = v[i]; if (v[i] > hi) hi = v[i]; } return hi - lo; };

/** QRS-Komplexe unabhängig von ihrer Richtung: [{ p (Hauptzacke), sl (Steilheit), amp, w (Breite in s) }] */
export function findQrs(S) {
  const { fs, slope, xm } = S, out = [], refr = ER.refr * fs, half = roundHalfEven(0.06 * fs);
  for (const [s0, s1] of S.segs) {
    // Ausgangswert: Median der Höchstwerte je 2 s
    const mx = []; for (let a = s0; a < s1; a += roundHalfEven(2 * fs)) mx.push(max(slope.subarray(a, Math.min(s1, a + roundHalfEven(2 * fs)))));
    const start = median(mx), loc = [], found = [];
    for (let i = s0 + 1; i < s1 - 1; i++) if (slope[i] >= slope[i - 1] && slope[i] > slope[i + 1] && slope[i] > ER.backThr * start * 0.5) loc.push(i);
    // je Sperrzeit nur das steilste Maximum
    const peaks = [];
    for (const i of loc) { const l = peaks.length ? peaks[peaks.length - 1] : -Infinity; if (i - l < refr) { if (slope[i] > slope[l]) peaks[peaks.length - 1] = i; } else peaks.push(i); }
    const hist = new Array(6).fill(start), ref = () => median(hist.slice(-8));
    const isT = (i, prev, r) => prev != null && i - prev < ER.tWin * fs && slope[i] < ER.tFrac * Math.max(slope[prev], r);
    const add = (i, r) => { found.push(i); hist.push(Math.min(Math.max(slope[i], 0.5 * r), 1.8 * r)); if (hist.length > 60) hist.splice(0, 30); };
    let missed = [];
    for (const i of peaks) {
      const r = ref(), prev = found[found.length - 1];
      if (slope[i] < ER.thr * r) { missed.push(i); continue; }
      if (isT(i, prev, r)) continue;
      // Rücksuche: ungewöhnlich langer Abstand, dazwischen ein flacherer Ausschlag
      if (found.length > 3) {
        const m = median(found.slice(-8).map((p, k, a) => (k ? p - a[k - 1] : NaN)).filter((v) => v > 0));
        if (i - prev > ER.back * m) {
          const c = missed.filter((p) => p > prev + ER.tWin * fs && i - p > 0.3 * fs && slope[p] >= ER.backThr * r);
          if (c.length) add(c.reduce((p, q) => (slope[q] > slope[p] ? q : p)), r);
        }
      }
      add(i, r); missed = [];
    }
    for (const i of found) {
      const thr = 0.2 * slope[i], m = roundHalfEven(0.16 * fs);
      let a = i, b = i; while (a > s0 && i - a < m && slope[a - 1] > thr) a--; while (b < s1 - 1 && b - i < m && slope[b + 1] > thr) b++;
      // Hauptzacke: größter Ausschlag gegen die Umgebung davor und danach
      const base = (xm[Math.max(s0, a - 2)] + xm[Math.min(s1 - 1, b + 2)]) / 2; let p = i, best = -1;
      for (let k = Math.max(s0, i - 2 * half); k <= Math.min(s1 - 1, i + 2 * half); k++) { const v = Math.abs(xm[k] - base); if (v > best) { best = v; p = k; } }
      out.push({ p, i, sl: slope[i], amp: span(xm, i - roundHalfEven(0.1 * fs), i + roundHalfEven(0.1 * fs)), w: (b - a + 1) / fs });
    }
  }
  return dropSmall(dropDouble(S, out), fs);
}
/** Zwei Zacken so dicht hintereinander können kaum zwei Herzschläge sein (T-Welle, Doppelzacke): die flachere fällt weg, außer beide sind gleich */
function dropDouble(S, Q) {
  const out = [];
  for (const [k, q] of Q.entries()) {
    const a = out[out.length - 1], d = a ? (q.p - a.p) / S.fs : 9;
    if (d < ER.dblEnd[2] && !(q.close = pauseAfter(out, q, Q[k + 1], d))) {
      const lo = Math.min(a.sl, q.sl) / Math.max(a.sl, q.sl), v = shapeAt(S, a.i);
      if (lo < ER.dblSlope[ER.dblEnd.findIndex((x) => d < x)] || (d < ER.dblEnd[0] && !(v && corrBest(S, q.i, v) >= 0.8))) { const [keep, gone] = q.sl > ER.dblLate * a.sl ? [q, a] : [a, q]; keep.twin = gone.i; out[out.length - 1] = keep; continue; }
    }
    out.push(q);
  }
  return out;
}
/**
 * Fehlt nach der zweiten Zacke der nächste pünktliche Schlag, war sie ein sehr früher Extraschlag: Nach einer T-Welle geht der Takt einfach weiter.
 * Gilt nur, wenn die acht Abstände davor ruhig und ohne Doppelzacken waren, sonst ist es eher eine hohe T-Welle.
 */
function pauseAfter(out, q, next, d) {
  const a = out[out.length - 1], h = out.slice(-9);
  if (!next || h.length < 9 || d < ER.dblMin || q.sl < ER.dblPause[0] * a.sl || h.some((x) => x.twin)) return false;
  const dt = h.slice(1).map((x, k) => x.p - h[k].p), rr = median(dt), gap = (next.p - a.p) / rr;
  return gap > ER.dblPause[1] && gap < ER.dblPause[2] && dt.every((x) => Math.abs(x - rr) < ER.dblCalm * rr);
}
/** Flache Zacken, die einen gewöhnlichen Abstand teilen, sind P- oder T-Wellen und keine Herzschläge */
function dropSmall(Q, fs) {
  if (Q.length < 6) return Q;
  const usual = median(Q.slice(1).map((q, k) => q.p - Q[k].p)), sl = median(Q.map((q) => q.sl)), out = [];
  Q.forEach((q, k) => {
    const a = out[out.length - 1], b = Q[k + 1], lone = a && b && a.sl > 1.5 * q.sl && b.sl > 1.5 * q.sl;
    if (!(lone && q.sl < 0.6 * sl && b.p - a.p < 1.2 * Math.max(usual, 0.45 * fs))) out.push(q);
  });
  return out;
}

/** Schlagform als Zahlenfolge um die steilste Stelle */
function shapeAt(S, i) {
  const a = i - roundHalfEven(0.1 * S.fs), n = 2 * roundHalfEven(0.1 * S.fs) + 1;
  if (a < 0 || a + n > S.n) return null;
  const v = S.xm.slice(a, a + n); return v.some(Number.isNaN) ? null : v;
}
const corrBest = (S, i, tpl) => { let c = -1; for (let d = -2; d <= 2; d++) { const v = shapeAt(S, i + d); if (v) c = Math.max(c, corrcoef(v, tpl)); } return c; };

/**
 * Normaler Schlag: Schläge gleicher Form werden gruppiert; normal ist die schmalste Gruppe mit genug Schlägen, nicht die häufigste.
 * So bleibt auch bei „jeder zweite Schlag breit“ der schmale der Vergleich. → { tpl, w, sl, amp, n } oder null
 */
export function normalBeat(S, Q) {
  const step = Math.max(1, Math.floor(Q.length / 400)), G = [];
  let total = 0;
  for (let k = 0; k < Q.length; k += step) {
    const q = Q[k], v = shapeAt(S, q.i); if (!v) continue; total++;
    let best = null, c = ER.same; for (const g of G) { const r = corrBest(S, q.i, g.mean); if (r >= c) { best = g; c = r; } }
    if (!best) { if (G.length < 12) G.push({ mean: v.slice(), q: [q] }); continue; }
    const m = Math.min(best.q.length, 40); for (let j = 0; j < v.length; j++) best.mean[j] = (best.mean[j] * m + v[j]) / (m + 1); best.q.push(q);
  }
  const big = Math.max(0, ...G.map((g) => g.q.length)), ok = G.filter((g) => g.q.length >= Math.max(3, 0.1 * total, 0.25 * big)).map((g) => ({ ...g, w: median(g.q.map((q) => q.w)), sl: median(g.q.map((q) => q.sl)), amp: median(g.q.map((q) => q.amp)) }));
  if (!ok.length) return null;
  const top = ok.reduce((a, g) => (g.q.length > a.q.length ? g : a)); // häufigste, außer eine andere ist deutlich schmaler
  const g = ok.reduce((a, h) => (h.w * 1.2 < a.w ? h : a), top);
  const few = g.q.length > 80 ? g.q.filter((_, i) => i % Math.ceil(g.q.length / 80) === 0) : g.q;
  return { tpl: g.mean, w: g.w, sl: g.sl, amp: g.amp, n: g.q.length, qt: medianShape(S, few, ...QT), pw: medianShape(S, few, ...PW) };
}

const QT = [-0.077, 0.346], PW = [-0.246, -0.062]; // Bereiche um die steilste Stelle (s): QRS mit T-Welle, P-Welle
function medianShape(S, qs, a, b) {
  const i0 = roundHalfEven(a * S.fs), n = roundHalfEven((b - a) * S.fs), use = qs.filter((q) => q.i + i0 >= 0 && q.i + i0 + n <= S.n);
  return !use.length ? null : Float64Array.from({ length: n }, (_, j) => { const v = use.map((q) => S.xm[q.i + i0 + j]).filter(Number.isFinite); return v.length ? median(v) : 0; });
}
/** Abweichung von der Vorlage: Effektivwert des Unterschieds geteilt durch den der Vorlage, je ohne Mittelwert. Anders als die Korrelation sieht das auch die Größe */
function differ(S, i, tpl, a, most = Infinity) {
  if (!tpl) return null;
  const i0 = i + roundHalfEven(a * S.fs), n = Math.min(most, tpl.length, S.n - i0 - 2); let best = Infinity, mt = 0, tt = 0; if (n < 0.15 * S.fs) return null;
  for (let j = 0; j < n; j++) mt += tpl[j] / n;
  for (let j = 0; j < n; j++) tt += (tpl[j] - mt) ** 2;
  for (let d = -2; d <= 2; d++) {
    if (i0 + d < 0 || i0 + d + n > S.n) continue;
    let m = 0, s = 0; for (let j = 0; j < n; j++) m += (S.xm[i0 + d + j] - tpl[j]) / n;
    for (let j = 0; j < n; j++) s += (S.xm[i0 + d + j] - tpl[j] - m) ** 2;
    if (s < best) best = s;
  }
  return tt > 0 && best < Infinity ? Math.sqrt(best / tt) : null;
}

/** Gestörte Abschnitte in 1-s-Stücken: [{ a, b, why: 'luecke' | 'ekg' }] in s; moving: Menge bewegter Sekunden (Zeitachse des EKG) */
export function noiseMask(S, Q, N, moving = null) {
  const { fs, n } = S, bad = [], L = roundHalfEven(0.13 * fs), one = roundHalfEven(fs), near = new Uint8Array(n);
  for (const i of Q.flatMap((q) => (q.twin ? [q.i, q.twin] : [q.i]))) for (let k = Math.max(0, i - L); k < Math.min(n, i + L + 1); k++) near[k] = 1;
  for (let a = 0, sec = 0; a < n; a += one, sec++) {
    const b = Math.min(n, a + one); let sum = 0, cnt = 0, miss = 0;
    for (let k = a; k < b; k++) { if (Number.isNaN(S.xm[k])) miss++; else if (!near[k]) { sum += S.slope[k]; cnt++; } }
    let why = null;
    if (miss > 0.1 * one) why = 'luecke';
    else if (b - a > one / 2 && (span(S.raw, a, b) < ER.flat || (cnt > 0.15 * one && sum / cnt > (moving?.has(sec) ? 0.7 : 1) * ER.noise * N.sl) || span(S.xm, a, b) > ER.maxAmp * N.amp)) why = 'ekg';
    if (!why) continue;
    const l = bad[bad.length - 1];
    if (l && l.why === why && a / fs - l.b < 1.01) l.b = b / fs; else bad.push({ a: a / fs, b: b / fs, why });
  }
  return bad;
}
const inMask = (mask, a, b) => mask.some((m) => m.a < b && m.b > a);

/**
 * Jeden Schlag einordnen. → [{ p, t (s), c (Klasse), dt, ref (üblicher Abstand), r (Korrelation), w (relative Breite) }]
 * Üblicher Abstand: Median der halben Doppelabstände rundherum. Der bleibt auch dann richtig, wenn jeder zweite Schlag zu früh kommt.
 */
export function classify(S, Q, N, mask) {
  const { fs } = S, B = Q.map((q) => ({ p: q.p, i: q.i, twin: q.twin, close: q.close, t: q.p / fs, c: 'N', dt: null, ref: null, r: corrBest(S, q.i, N.tpl), w: q.w / N.w, amp: q.amp, ra: q.amp / N.amp, rs: q.sl / N.sl }));
  B.forEach((b, k) => { const nx = B[k + 1], lim = nx ? nx.i - b.i - roundHalfEven(QT[0] * fs) - roundHalfEven(0.08 * fs) : Infinity; b.df = differ(S, b.i, N.qt, QT[0], lim) ?? Math.sqrt(Math.max(0, 2 - 2 * b.r)); b.dp = differ(S, b.i, N.pw, PW[0]); });
  const cut = (a, b) => mask.some((m) => m.why === 'luecke' && m.a < b && m.b > a);
  for (let k = 1; k < B.length; k++) if (!cut(B[k - 1].t, B[k].t)) B[k].dt = B[k].t - B[k - 1].t;
  const two = B.map((b, k) => (b.dt && B[k + 1]?.dt ? (b.dt + B[k + 1].dt) / 2 : NaN));
  B.forEach((b, k) => { const v = two.slice(Math.max(0, k - ER.ctx), k + ER.ctx + 1).filter(Number.isFinite); b.ref = v.length >= 3 ? median(v) : null; });
  // Übliche Abweichung der Nachbarn: Verschiebt sich die Form aller Schläge (Lage, Atmung), zählt nur, was darüber hinausgeht
  B.forEach((b, k) => { const v = []; for (let j = Math.max(0, k - ER.ctx); j <= Math.min(B.length - 1, k + ER.ctx); j++) if (j !== k && B[j].df != null) v.push(B[j].df); b.u = shapeScore(b, v.length > 4 ? median(v) : 0.25); });
  B.forEach((b, k) => {
    if (inMask(mask, b.t - 0.15, b.t + 0.15) || !b.ref) { b.c = 'X'; return; }
    const pv = B[k - 1], nx = B[k + 1], odd = b.r < ER.same && (b.w >= ER.wide || b.r < ER.other), V = pv?.c === 'V';
    if (!b.dt || pv.c === 'X') { b.c = odd ? 'U' : 'N'; return; } // Abstand unbekannt oder zu einer Störung gemessen
    const e = b.dt / b.ref, between = V && pv.dt && pv.dt + b.dt < 1.35 * b.ref, first = b.dt < ER.prev * (pv?.dt || b.ref), back = Math.max(nx?.dt || 0, B[k + 2]?.dt || 0) > ER.back2 * b.dt || !nx;
    // je früher der Schlag, desto weniger muss die Form abweichen
    if (e > ER.tooLate && !V && odd) b.c = 'U'; // deutlich später als erwartet: Bewegung oder Ersatzschlag, kein Extraschlag
    else if (b.u > (e < ER.early1 && !(V && e > 0.75) ? ER.u1 : e < ER.early2 ? ER.u2 : V ? ER.u3 - 1 : ER.u3)) b.c = 'V';
    else if ((e < (V ? ER.afterV : ER.early) && !between && (first || pv?.c === 'S') && back) || (!V && e < ER.earlyBack && first && nx?.dt > ER.back2 * b.dt)) b.c = 'S';
    else if (odd) b.c = 'U';
  });
  narrowRuns(B);
  oddRuns(S, B, N, mask);
  return B;
}
/**
 * Formwert: ab etwa 0 eher breit/anders, darunter eher normal geformt. Logistische Regression aus Abweichung (df), Abweichung gegenüber den
 * Nachbarn, Korrelation, Breite, Ausschlag und Steilheit; Gewichte aus MIT-BIH DS1 und INCART, je Aufnahme begrenzt
 */
function shapeScore(b, near) {
  const lim = (x, a, z) => Math.min(z, Math.max(a, x)), W = ER.form, d = Math.max(0.05, b.df);
  const u = W[0] + W[1] * Math.log(d) + W[2] * Math.min(1.5, 1 - b.r) + W[3] * Math.log(lim(b.w, 0.4, 3)) + W[4] * Math.abs(Math.log(lim(b.ra, 0.1, 6))) + W[5] * lim(Math.log(Math.max(0.1, b.rs)), -1.5, 1.5) + W[6] * Math.log(d / Math.max(0.1, near));
  return lim(u, -6, 8);
}
/**
 * Paare und Serien früher Schläge mit normaler Form: plötzlicher Sprung gegen den Takt davor, plötzliches Ende. Der Takt wird aus den letzten
 * normalen Abständen mitgeführt und bleibt während der Folge stehen; langsame Anstiege und das Schwanken mit der Atmung zählen nicht.
 */
function narrowRuns(B) {
  const n = B.length; let h = [];
  for (let k = 1; k < n; k++) {
    const b = B[k]; if (b.c === 'X' || !b.dt) { h = []; continue; }
    if (h.length > 9) h.shift();
    const base = h.length >= 4 ? median(h) : 0;
    if (b.c === 'V' || b.c === 'U') continue;
    if (base && B[k - 1].c === 'N' && b.dt < ER.runOn * base && b.dt < ER.prev * B[k - 1].dt && median(h.map((x) => Math.abs(x - base))) < ER.runCalm * base) {
      let j = k; while (j + 1 < n && B[j + 1].dt && B[j + 1].c !== 'X' && B[j + 1].c !== 'V' && B[j + 1].dt < ER.runStay * base) j++;
      const m = median(B.slice(k, j + 1).map((x) => x.dt)), nx = B[j + 1]?.dt;
      const open = j === n - 1 && j > k + 1; // läuft am Ende der Aufnahme (live) noch
      if (j > k && (open || (nx > ER.runEnd * Math.max(m, B[j].dt) && nx > ER.runOn * base)) && m < ER.runMax * base && m < ER.runRr) { for (let q = k; q <= j; q++) B[q].c = 'S'; k = j; continue; }
    }
    if (b.c === 'N' && B[k - 1].c === 'N') h.push(b.dt);
  }
}
/** Unruhe zwischen den Schlägen in ±1,5 s, als Anteil der Störschwelle */
function unrest(S, B, k, N) {
  const { fs } = S, L = 0.13 * fs, a = Math.max(0, B[k].i - roundHalfEven(1.5 * fs)), b = Math.min(S.n, B[k].i + roundHalfEven(1.5 * fs)), near = B.slice(Math.max(0, k - 8), k + 9).flatMap((x) => (x.twin ? [x.i, x.twin] : [x.i])); let s = 0, c = 0;
  for (let j = a; j < b; j++) if (!Number.isNaN(S.slope[j]) && !near.some((i) => Math.abs(i - j) <= L)) { s += S.slope[j]; c++; }
  return c ? s / c / (ER.noise * N.sl) : 1;
}
/**
 * Anders geformte Schläge im Zusammenhang prüfen: Wechselt die Form ständig und ist das EKG unruhig, war es eine Störung. Mehrere gleich
 * geformte in Folge, aber nicht schnell, sind keine Extraschläge (Lagewechsel oder andere Erregung): U, als Folge gemeldet.
 */
function oddRuns(S, B, N, mask) {
  const odd = (b) => b && (b.c === 'V' || b.c === 'U'), bad = [];
  B.forEach((b, k) => {
    if (!odd(b)) return;
    const near = []; for (let j = Math.max(0, k - 4); j <= Math.min(B.length - 1, k + 4); j++) if (j !== k && odd(B[j])) near.push(B[j]);
    if (near.length >= 2 && !near.some((x) => corrLike(S, b, x, ER.alike)) && unrest(S, B, k, N) > ER.restless) bad.push(k);
  });
  // Am Rand einer Störung: anders geformt und keinem anderen Schlag ähnlich → gehört noch zur Störung (höchstens zwei Schläge weit)
  for (let turn = 0; turn < 2; turn++) {
    const edge = []; B.forEach((b, k) => {
      if (!odd(b) || bad.includes(k) || ![B[k - 1], B[k + 1]].some((x) => x && x.c === 'X' && Math.abs(x.t - b.t) < 1)) return;
      if (!B.slice(Math.max(0, k - 15), k + 16).some((x) => x !== b && odd(x) && corrLike(S, b, x, ER.alike))) edge.push(k);
    });
    for (const k of edge) { B[k].c = 'X'; bad.push(k); }
  }
  for (const k of bad) { B[k].c = 'X'; mask.push({ a: B[k].t - 0.4, b: B[k].t + 0.4, why: 'ekg' }); }
  for (let k = 0; k < B.length; k++) {
    if (!odd(B[k])) continue;
    let j = k; while (odd(B[j + 1]) && B[j + 1].dt) j++;
    if (j - k >= 2) { const m = median(B.slice(k + 1, j + 1).map((x) => x.dt)); if (m > 60 / ER.fast) { const v = fromBelow(B, k, j); for (let q = k; q <= j; q++) { B[q].c = v ? 'V' : 'U'; if (!v) B[q].form = true; } } }
    k = j;
  }
  if (bad.length) { mask.sort((a, b) => a.a - b.a); for (let i = 1; i < mask.length;) { const p = mask[i - 1], q = mask[i]; if (q.why === p.why && q.a <= p.b + 0.6) { p.b = Math.max(p.b, q.b); mask.splice(i, 1); } else i++; } }
}
/** Langsame Folge anders geformter Schläge k…j: stark abweichend und ohne die übliche P-Welle davor → aus der Kammer, sonst nur andere Leitung */
function fromBelow(B, k, j) {
  const run = B.slice(k, j + 1), dp = (a) => median(a.map((b) => b.dp).filter(Number.isFinite)), p = dp(run), p0 = dp(B.filter((b) => b.c === 'N'));
  return p > ER.noP * p0 && median(run.map((b) => b.df ?? 0)) > ER.runDf;
}
const corrLike = (S, a, b, min = 0.85) => { const v = shapeAt(S, b.i); return !!v && corrBest(S, a.i, v) >= min; };

// ------------------------------------------------------------------ Muster
/** Zusammenhängende Abschnitte ohne Störung und Lücke: [[von, bis)] in Schlagnummern */
function stretches(B) {
  const out = []; let a = -1;
  B.forEach((b, k) => { if (b.c === 'X') { if (a >= 0) out.push([a, k]); a = -1; } else { if (a >= 0 && !b.dt) { out.push([a, k]); a = k; } if (a < 0) a = k; } });
  if (a >= 0) out.push([a, B.length]);
  return out;
}
/** Zwischen zwei Schlägen wirklich kein Herzschlag? Kein Ausschlag über 25 % der normalen Steilheit außerhalb von T- und P-Welle */
function emptyBetween(S, N, a, b) {
  for (let k = a.i + roundHalfEven(0.45 * S.fs); k < b.i - roundHalfEven(0.28 * S.fs); k++) if (!(S.slope[k] <= 0.25 * N.sl)) return false;
  return true;
}

/**
 * Gleichmäßiger Grundtakt mit vielen frühen Schlägen oder wirklich ungeordnet? Ohne die frühen Schläge und den Abstand danach bleiben beim
 * Grundtakt fast gleiche Abstände übrig, bei Vorhofflimmern nicht. w: Schlagnummern des Fensters
 */
function steadyCore(B, w) {
  const d = w.filter((k) => !isE(B[k]) && !isE(B[k - 1])).map((k) => B[k].dt), n = d.length; if (n < ER.coreMin || n === w.length) return false;
  let near = 0, same = 0;
  for (let i = 0; i < n; i++) { const m = median(d.slice(Math.max(0, i - 8), i + 9)); if (Math.abs(d[i] - m) < 0.1 * m) near++; if (i && Math.abs(d[i] - d[i - 1]) < 0.08 * m) same++; }
  return near / n >= ER.coreNear && same / (n - 1) >= ER.coreSame;
}

/** Unregelmäßige Abschnitte: Dort sind „frühe“ Schläge mit normaler Form keine Extraschläge. Ändert die Klassen S → N/U und meldet [[i0, i1, n], …] */
export function irregularSpans(B) {
  const soft = new Set(), steady = new Set(), out = [];
  // Gezählt wird über Störungen hinweg, aber nur Abstände zwischen zwei sicheren Schlägen; breite Schläge bleiben außen vor
  const pairs = []; for (let k = 1; k < B.length; k++) if (B[k].dt && B[k].c !== 'X' && B[k - 1].c !== 'X' && B[k].c !== 'V' && B[k - 1].c !== 'V') pairs.push(k);
  let cur = null; const n = ER.irrBeats, close = () => { if (cur) out.push([cur[0] - 1, cur[1]]); cur = null; };
  for (let s = 0; s + n <= pairs.length; s += ER.irrStep) {
    const w = pairs.slice(s, s + n), i0 = w[0], i1 = w[n - 1], c = i1 - i0 < 2 * n ? rhythmCheck(w.map((k) => 1000 * B[k].dt)) : null;
    if (!c || c.turns > ER.turnMax) continue;
    if (c.jumps < ER.irrSoft || c.turns < 0.5) continue;
    if (steadyCore(B, w)) { for (let k = i0; k <= i1; k++) steady.add(k); continue; }
    for (let k = i0; k <= i1; k++) soft.add(k);
    if (!c.irregular) continue;
    if (cur && i0 <= cur[1]) cur[1] = i1; else { close(); cur = [i0, i1]; }
  }
  close();
  for (const [i0, i1] of out) for (let k = i0; k <= i1; k++) { if (steady.has(k)) continue; if (B[k].c === 'S' || (B[k].c === 'V' && B[k].u < ER.uIrr)) B[k].c = 'N'; B[k].irr = true; }
  for (const k of soft) if ((B[k].c === 'S' || (B[k].c === 'V' && B[k].u < ER.uIrr)) && !steady.has(k)) B[k].c = 'U';
  return out;
}

/**
 * Breiter Schlag ohne Beleg: nicht früh mit Pause danach, keinem anderen breiten ähnlich (sehr frühe nach pauseAfter belegen keinen anderen) und nicht in einer Serie (ab 3) → nicht einzuordnen.
 * Meist ist das ein normaler Schlag, über dem eine Bewegung liegt, oder die Bewegung selbst. Prüfung: doku/RHYTHMUS.md.
 */
function dropLone(S, B) {
  const V = B.map((_, k) => k).filter((k) => B[k].c === 'V'), v = (k) => B[k]?.c === 'V';
  const run = (k) => (v(k - 1) && v(k + 1)) || (v(k + 1) && v(k + 2)) || (v(k - 1) && v(k - 2));
  const early = ({ dt, ref }, next) => dt < ER.loneEarly * ref && next.dt > ER.lonePause * ref;
  const lone = V.filter((k) => B[k + 1] && !run(k) && !(B[k].dt && B[k].ref && early(B[k], B[k + 1])) && !V.some((j) => j !== k && !B[j].close && corrLike(S, B[k], B[j], ER.lone)));
  for (const k of lone) B[k].c = 'U';
  return B;
}

/** Muster aus der Schlagfolge: [{ type, t0, t1, i0, i1, n, … }] nach Beginn sortiert. Gestörtes EKG beendet jedes Muster. */
export function patterns(S, B, N, mask) {
  const ev = [], add = (type, i0, i1, o = {}) => ev.push({ type, i0, i1, t0: B[i0].t, t1: B[i1].t, ...o });
  const used = new Set(), str = stretches(B);

  for (const [i0, i1] of irregularSpans(B)) add('unregelmaessig', i0, i1, { n: i1 - i0 + 1 });
  for (const [a, b] of str) {
    // Folgen von Extraschlägen
    for (let k = a; k < b; k++) {
      if (!isE(B[k])) continue;
      let j = k; while (j + 1 < b && isE(B[j + 1])) j++;
      const n = j - k + 1, v = B.slice(k, j + 1).filter((x) => x.c === 'V').length;
      if (n >= 2) {
        const dts = B.slice(k + 1, j + 1).map((x) => x.dt);
        add(n === 2 ? 'paar' : 'serie', k, j, { n, wide: v * 2 > n, rate: 60 / median(dts), s: B[j].t - B[k].t });
        for (let q = k; q <= j; q++) used.add(q);
      }
      k = j;
    }
    for (let k = a; k < b; k++) if (B[k].form) { let j = k; while (j + 1 < b && B[j + 1].form) j++; add('form', k, j, { n: j - k + 1, rate: 60 / median(B.slice(k + 1, j + 1).map((x) => x.dt)), s: B[j].t - B[k].t }); k = j; }
    // jeder zweite, jeder dritte
    for (const [type, step] of [['bigeminus', 2], ['trigeminus', 3]]) {
      for (let k = a; k < b; k++) {
        if (!isE(B[k]) || used.has(k)) continue;
        const own = (q) => q < b && isE(B[q]) && !used.has(q), plain = (q) => { for (let m = 1; m < step; m++) if (!(q + m < b && B[q + m].c === 'N')) return false; return true; };
        let j = k; while (plain(j) && own(j + step)) j += step;
        const n = (j - k) / step + 1;
        if (n >= 3) { let v = 0; for (let q = k; q <= j; q += step) { used.add(q); if (B[q].c === 'V') v++; } add(type, k, j, { n, wide: v * 2 > n }); }
        k = j;
      }
    }
    for (let k = a; k < b; k++) if (isE(B[k]) && !used.has(k)) add('extra', k, k, { n: 1, wide: B[k].c === 'V' });

    // Pausen und ausgefallene Schläge
    for (let k = a + 1; k < b; k++) {
      const x = B[k], s = x.dt; if (!(s > 1.5 * x.ref)) continue;
      const long = 1000 * s >= PAUSE_MS && s >= PAUSE_REL * x.ref, after = isE(B[k - 1]);
      if (!long && (after || x.irr || isE(x) || !(s >= 1.8 * x.ref && s <= 2.2 * x.ref))) continue;
      if (inMask(mask, B[k - 1].t, x.t) || !emptyBetween(S, N, B[k - 1], x)) continue;
      add(long ? 'pause' : 'auslasser', k - 1, k, { s, after });
    }
    // anhaltend schnell oder langsam
    let cur = null; const m = ER.rateBeats, close = () => { if (cur && B[cur.b].t - B[cur.a].t >= ER.rateS) { const d = B.slice(cur.a + 1, cur.b + 1).map((x) => x.dt); add(cur.k, cur.a, cur.b, { n: d.length, rate: 60 / median(d), s: B[cur.b].t - B[cur.a].t }); } cur = null; };
    for (let k = a + m; k < b; k++) {
      const r = 60 / median(B.slice(k - m + 1, k + 1).map((x) => x.dt)), lim = cur?.k === 'schnell' ? ER.fast - 5 : ER.fast, lo = cur?.k === 'langsam' ? ER.slow + 5 : ER.slow;
      const kind = r > lim ? 'schnell' : r < lo ? 'langsam' : null;
      if (cur && cur.k !== kind) close();
      if (kind) { cur ??= { k: kind, a: k - m }; cur.b = k; }
    }
    close();
  }
  for (const b of B) delete b.irr;
  return ev.sort((p, q) => p.t0 - q.t0);
}

/**
 * Ganze Rechnung. opts.moving: bewegte Sekunden; opts.normal: schon gelernter normaler Schlag (live).
 * → { fs, S, N, beats, mask, events } oder null, wenn kein normaler Schlag zu finden ist
 */
export function ecgRhythm(ecg, fsNom, fs, { moving = null, normal = null } = {}) {
  if (!ecg?.ecg_uV?.length || ecg.ecg_uV.length < 5 * fs) return null;
  const S = prepare(ecg, fsNom, fs), Q = findQrs(S);
  const N = normal || (Q.length >= ER.minBeats ? normalBeat(S, Q.filter((q) => !q.close)) : null);
  if (!N) return null;
  const mask = noiseMask(S, Q, N, moving), beats = dropLone(S, applyModel(S, N, classify(S, Q, N, mask), ER.uIrr)), events = patterns(S, beats, N, mask);
  return { fs, S, N, beats, mask, events };
}
