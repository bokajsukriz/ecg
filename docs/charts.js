// Kleine SVG-Grafiken ohne Bibliothek. Alle Funktionen liefern SVG-Markup (für App und HTML-Bericht).
// Gestaltung angelehnt an das Referenzskript: eine Größe pro Grafik, nie zwei y-Achsen.
import { esc } from './analysis/format.js';
import { WALK_SAFE_PCT } from './analysis/walk.js';
import { metricCls } from './kpi.js';

let DEF_W = 560;
/** Breite der Grafiken in CSS-Pixeln (App: Breite der Karte), damit Schrift und Linien nicht verkleinert werden */
export const setChartWidth = (w) => { DEF_W = Math.round(w); };
export const COL = { blue: '#257de0', orange: '#f47230', serious: '#d9534f', text: '#191919', text2: '#666', grid: '#e6e6e6', band1: '#e9eef5', band2: '#f4f6f9', pause: '#dcdcdc' };
const f1 = (v) => (Math.round(v * 10) / 10).toString();

function niceTicks(lo, hi, n = 4) {
  const span = hi - lo || 1, step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n + 0.5) || mag * 10;
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Number(v.toFixed(10)));
  return out;
}
const fmtTick = (v) => (Math.abs(v) >= 100 || Number.isInteger(v) ? String(Math.round(v)) : String(Number(v.toFixed(2)))).replace('.', ',').replace('-', '−');

function frame({ w, h, m, x0, x1, y0, y1, xTicks, yTicks, xFmt = fmtTick, yFmt = fmtTick, xLabel, yLabel, title }) {
  const X = (v) => m.l + ((v - x0) / (x1 - x0 || 1)) * (w - m.l - m.r);
  const Y = (v) => h - m.b - ((v - y0) / (y1 - y0 || 1)) * (h - m.t - m.b);
  let s = '';
  for (const t of yTicks) s += `<line x1="${m.l}" x2="${w - m.r}" y1="${f1(Y(t))}" y2="${f1(Y(t))}" stroke="${COL.grid}"/><text x="${m.l - 4}" y="${f1(Y(t) + 3.5)}" text-anchor="end" font-size="12" fill="${COL.text2}">${yFmt(t)}</text>`;
  for (const t of xTicks) s += `<text x="${f1(X(t))}" y="${h - m.b + 13}" text-anchor="middle" font-size="12" fill="${COL.text2}">${xFmt(t)}</text>`;
  s += `<line x1="${m.l}" x2="${w - m.r}" y1="${h - m.b}" y2="${h - m.b}" stroke="${COL.grid}"/>`;
  if (xLabel) s += `<text x="${(m.l + w - m.r) / 2}" y="${h - 2}" text-anchor="middle" font-size="12" fill="${COL.text2}">${esc(xLabel)}</text>`;
  if (yLabel) s += `<text x="10" y="${(m.t + h - m.b) / 2}" transform="rotate(-90 10 ${(m.t + h - m.b) / 2})" text-anchor="middle" font-size="12" fill="${COL.text2}">${esc(yLabel)}</text>`;
  if (title) s += `<text x="${m.l}" y="12" font-size="13" fill="${COL.text2}">${esc(title)}</text>`;
  return { X, Y, s };
}
const svg = (w, h, body, label, cls = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}" class="chart${cls ? ' ' + cls : ''}">${body}</svg>`;
/** Linienzug; Punkte ohne gültigen Wert (null, NaN: Signallücke, Pause vor dem Start) unterbrechen die Linie */
const path = (pts) => {
  let d = '', pen = false;
  for (const [x, y] of pts) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) { pen = false; continue; }
    d += `${pen ? 'L' : 'M'}${f1(x)} ${f1(y)}`; pen = true;
  }
  return d;
};
/** Wert → Koordinate; null bleibt ungültig (Y(null) wäre sonst Y(0)) */
const yv = (Y, v) => (v == null || !Number.isFinite(v) ? NaN : Y(v));

function range(vals, minSpan) {
  const v = vals.filter(Number.isFinite);
  if (!v.length) return [0, 1];
  let lo = Math.min(...v), hi = Math.max(...v);
  if (hi - lo < minSpan) { const c = (hi + lo) / 2; lo = c - minSpan / 2; hi = c + minSpan / 2; }
  const pad = (hi - lo) * 0.1;
  return [lo - pad, hi + pad];
}

/** Pulsverlauf während der Messung mit markierten Extraschlägen/Fehlern und Stehphase */
export function hrChart({ t, hr, marks = [], standAt = null, settle = 0, w = DEF_W, h = 200 }) {
  const tm = t.map((v) => v / 60), x1 = tm[tm.length - 1] || 1;
  const [y0, y1] = range(hr, 10);
  const fr = frame({ w, h, m: { l: 36, r: 8, t: 14, b: 30 }, x0: 0, x1, y0, y1, xTicks: niceTicks(0, x1, 6), yTicks: niceTicks(y0, y1), xLabel: 'Minuten', title: 'Schläge/min' });
  let s = fr.s;
  if (settle > 0) s += `<rect x="${fr.X(0)}" y="14" width="${f1(fr.X(settle / 60) - fr.X(0))}" height="${h - 44}" fill="${COL.band2}"/><text x="${f1(fr.X(0) + 3)}" y="26" font-size="11" fill="${COL.text2}">Einschwingen</text>`;
  if (standAt != null) s += `<rect x="${f1(fr.X(standAt / 60))}" y="14" width="${f1(fr.X(x1) - fr.X(standAt / 60))}" height="${h - 44}" fill="#efefef"/><text x="${f1(fr.X(standAt / 60) + 3)}" y="26" font-size="11" fill="${COL.text2}">stehend</text>`;
  s += `<path d="${path(tm.map((v, i) => [fr.X(v), yv(fr.Y, hr[i])]))}" fill="none" stroke="${COL.blue}" stroke-width="1.4"/>`;
  // Extraschlag: gefüllter roter Punkt; Erkennungsfehler (mk.hollow): grauer Ring – auch ohne Farbsehen unterscheidbar
  for (const mk of marks) for (const i of mk.idx) if (i < hr.length && Number.isFinite(hr[i])) s += mk.hollow
    ? `<circle cx="${f1(fr.X(tm[i]))}" cy="${f1(fr.Y(hr[i]))}" r="5" fill="#fff" stroke="${mk.color || '#666'}" stroke-width="2"><title>${esc(mk.label)} bei ${f1(t[i])} s</title></circle>`
    : `<circle cx="${f1(fr.X(tm[i]))}" cy="${f1(fr.Y(hr[i]))}" r="5" fill="${mk.color || COL.serious}" stroke="#fff" stroke-width="1.2"><title>${esc(mk.label)} bei ${f1(t[i])} s</title></circle>`;
  return svg(w, h, s, 'Pulsverlauf', 'm-hr');
}

/** monotone kubische Kurve (Fritsch–Carlson) durch wenige Messpunkte: läuft nie über die Punkte hinaus */
function monoPath(pts) {
  const n = pts.length; if (n < 3) return path(pts);
  const dx = [], m = [];
  for (let i = 0; i < n - 1; i++) { dx.push(pts[i + 1][0] - pts[i][0]); m.push((pts[i + 1][1] - pts[i][1]) / (dx[i] || 1)); }
  const tg = [m[0]]; for (let i = 1; i < n - 1; i++) tg.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2); tg.push(m[n - 2]);
  for (let i = 0; i < n - 1; i++) if (m[i] === 0) { tg[i] = 0; tg[i + 1] = 0; } else { const a = tg[i] / m[i], b = tg[i + 1] / m[i], h = Math.hypot(a, b); if (h > 3) { tg[i] = (3 * a / h) * m[i]; tg[i + 1] = (3 * b / h) * m[i]; } }
  let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) d += `C${f1(pts[i][0] + dx[i] / 3)} ${f1(pts[i][1] + tg[i] * dx[i] / 3)} ${f1(pts[i + 1][0] - dx[i] / 3)} ${f1(pts[i + 1][1] - tg[i + 1] * dx[i] / 3)} ${f1(pts[i + 1][0])} ${f1(pts[i + 1][1])}`;
  return d;
}

/** Stehtest: geglätteter Puls und Blutdruck (systolisch, diastolisch) auf einer Achse; Zeit in Minuten ab dem Aufstehen */
export function standChart({ t, hr, bp = [], base = null, hrRise = 30, w = DEF_W, h = 230 }) {
  const tm = t.map((v) => v / 60);
  const all = [...hr, ...bp.flatMap((b) => [b.sys, b.dia]), ...(Number.isFinite(base) ? [base + hrRise] : [])];
  const [y0, y1] = range(all, 40);
  const x0 = Math.min(...tm, ...bp.map((b) => b.t / 60)), x1 = Math.max(...tm, ...bp.map((b) => b.t / 60), 10);
  const fr = frame({ w, h, m: { l: 36, r: 8, t: 14, b: 30 }, x0, x1, y0, y1, xTicks: niceTicks(Math.ceil(x0), x1, 7), yTicks: niceTicks(y0, y1), xLabel: 'Minuten (0 = Aufstehen)', title: 'Schläge/min und mmHg' });
  let s = `<rect x="${f1(fr.X(0))}" y="14" width="${f1(fr.X(x1) - fr.X(0))}" height="${h - 44}" fill="#efefef"/><text x="${f1(fr.X(0) + 3)}" y="26" font-size="11" fill="${COL.text2}">stehend</text>` + fr.s;
  if (Number.isFinite(base)) s += `<line x1="${f1(fr.X(0))}" x2="${f1(fr.X(x1))}" y1="${f1(fr.Y(base + hrRise))}" y2="${f1(fr.Y(base + hrRise))}" stroke="${COL.blue}" stroke-width="1" stroke-dasharray="4 3" opacity=".6"/><text x="${f1(fr.X(x1) - 3)}" y="${f1(fr.Y(base + hrRise) - 3)}" text-anchor="end" font-size="11" fill="${COL.text2}">Puls-Schwelle +${hrRise}</text>`;
  s += `<path d="${path(tm.map((v, i) => [fr.X(v), yv(fr.Y, hr[i])]))}" fill="none" stroke="${COL.blue}" stroke-width="1.8"/>`;
  const pts = (k) => bp.map((b) => [fr.X(b.t / 60), fr.Y(b[k])]);
  for (const [k, col] of [['sys', COL.serious], ['dia', COL.orange]]) {
    if (bp.length > 1) s += `<path d="${monoPath(pts(k))}" fill="none" stroke="${col}" stroke-width="1.6"/>`;
    for (const [i, p] of pts(k).entries()) s += `<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="4" fill="${col}" stroke="#fff" stroke-width="1.2"><title>${k === 'sys' ? 'systolisch' : 'diastolisch'} ${bp[i][k]} mmHg</title></circle>`;
  }
  return svg(w, h, s, 'Puls und Blutdruck im Stehtest', 'm-hr bp');
}

/** Spektrum mit LF/HF-Bändern und Atemlinie */
export function spectrumChart({ f, p, breath = null, w = DEF_W, h = 200 }) {
  const x = f.map((v) => v * 60), ymax = Math.max(...p, 1e-9) * 1.15;
  const fr = frame({ w, h, m: { l: 44, r: 8, t: 14, b: 30 }, x0: 2, x1: 27, y0: 0, y1: ymax, xTicks: [3, 6, 9, 12, 15, 18, 21, 24], yTicks: niceTicks(0, ymax, 3), xLabel: 'Schwankungen pro Minute', title: 'ms²/Hz' });
  let s = `<rect x="${f1(fr.X(2.4))}" y="14" width="${f1(fr.X(9) - fr.X(2.4))}" height="${h - 44}" fill="${COL.band1}"/><rect x="${f1(fr.X(9))}" y="14" width="${f1(fr.X(24) - fr.X(9))}" height="${h - 44}" fill="${COL.band2}"/>` + fr.s;
  s += `<text x="${f1(fr.X(5.7))}" y="26" text-anchor="middle" font-size="12" fill="${COL.text2}">LF</text><text x="${f1(fr.X(16.5))}" y="26" text-anchor="middle" font-size="12" fill="${COL.text2}">HF</text>`;
  const pts = x.map((v, i) => [fr.X(Math.min(27, Math.max(2, v))), fr.Y(p[i])]);
  s += `<path d="${path(pts)}L${f1(pts[pts.length - 1][0])} ${f1(fr.Y(0))}L${f1(pts[0][0])} ${f1(fr.Y(0))}Z" fill="${COL.blue}" fill-opacity="0.15"/>`;
  s += `<path d="${path(pts)}" fill="none" stroke="${COL.blue}" stroke-width="1.5"/>`;
  if (Number.isFinite(breath)) s += `<line x1="${f1(fr.X(breath))}" x2="${f1(fr.X(breath))}" y1="14" y2="${h - 30}" stroke="${COL.orange}" stroke-width="1.5" stroke-dasharray="5 3"/><text x="${f1(fr.X(breath) + 4)}" y="40" font-size="12" fill="${COL.text}">Atmung ${Math.round(breath)}/min</text>`;
  return svg(w, h, s, 'Frequenzspektrum');
}

/** Poincaré-Diagramm mit SD1/SD2-Ellipse */
export function poincareChart({ rr, sd1, sd2, w = Math.min(DEF_W, 340), h = w }) {
  const lo = Math.min(...rr) - 20, hi = Math.max(...rr) + 20;
  const fr = frame({ w, h, m: { l: 52, r: 8, t: 10, b: 32 }, x0: lo, x1: hi, y0: lo, y1: hi, xTicks: niceTicks(lo, hi, 3), yTicks: niceTicks(lo, hi, 3), xLabel: 'RR n (ms)', yLabel: 'RR n+1 (ms)' });
  let s = fr.s + `<line x1="${fr.X(lo)}" y1="${fr.Y(lo)}" x2="${fr.X(hi)}" y2="${fr.Y(hi)}" stroke="#c9cfd8"/>`;
  for (let i = 0; i < rr.length - 1; i++) s += `<circle cx="${f1(fr.X(rr[i]))}" cy="${f1(fr.Y(rr[i + 1]))}" r="2.2" fill="${COL.blue}" fill-opacity="0.5"/>`;
  const c = rr.reduce((a, b) => a + b, 0) / rr.length, kx = (fr.X(hi) - fr.X(lo)) / (hi - lo);
  s += `<ellipse cx="${f1(fr.X(c))}" cy="${f1(fr.Y(c))}" rx="${f1(2 * sd2 * kx)}" ry="${f1(2 * sd1 * kx)}" transform="rotate(-45 ${f1(fr.X(c))} ${f1(fr.Y(c))})" fill="none" stroke="${COL.text}" stroke-width="1.1"/>`;
  return svg(w, h, s, 'Poincaré-Diagramm');
}

/** Medianschlag mit QRS-Bereich */
export function medianChart({ t, v, qrsOn, qrsOff, pVisible, pMs, pAmp, w = DEF_W, h = 200 }) {
  const [y0, y1] = range(v, 200);
  const fr = frame({ w, h, m: { l: 44, r: 8, t: 14, b: 30 }, x0: t[0], x1: t[t.length - 1], y0, y1, xTicks: niceTicks(t[0], t[t.length - 1], 6), yTicks: niceTicks(y0, y1, 4), xLabel: 'ms um die R-Zacke', title: 'µV' });
  let s = `<rect x="${f1(fr.X(qrsOn))}" y="14" width="${f1(fr.X(qrsOff) - fr.X(qrsOn))}" height="${h - 44}" fill="${COL.band1}"/>` + fr.s;
  s += `<path d="${path(t.map((x, i) => [fr.X(x), fr.Y(v[i])]))}" fill="none" stroke="${COL.blue}" stroke-width="1.6"/>`;
  s += `<text x="${f1((fr.X(qrsOn) + fr.X(qrsOff)) / 2)}" y="${h - 34}" text-anchor="middle" font-size="11" fill="${COL.text2}">QRS</text>`;
  if (pVisible) s += `<text x="${f1(fr.X(pMs))}" y="${f1(fr.Y(pAmp) - 6)}" text-anchor="middle" font-size="12" fill="${COL.text}">P</text>`;
  return svg(w, h, s, 'Durchschnittlicher Herzschlag', 'm-ecg');
}

/** EKG-Ausschnitt um eine Stelle: snip aus beatcheck.js (fs, at = Stelle, v in µV, null = Lücke); mark: Schlag hinterlegen */
export function ecgStrip({ snip, mark = true, label = '', w = DEF_W, h = 120 }) {
  const t = snip.v.map((_, i) => (i - snip.at) / snip.fs), [y0, y1] = range(snip.v.map((v) => v ?? NaN), 500);
  const fr = frame({ w, h, m: { l: 44, r: 18, t: 14, b: 18 }, x0: t[0], x1: t[t.length - 1], y0, y1, xTicks: [-2, -1, 0, 1, 2].filter((v) => v >= t[0] - 0.01 && v <= t[t.length - 1] + 0.01), yTicks: niceTicks(y0, y1, 3), xFmt: (v) => (v ? `${v > 0 ? '+' : '−'}${Math.abs(v)} s` : '0'), title: 'µV' });
  const s = (mark ? `<rect x="${f1(fr.X(-0.1))}" y="14" width="${f1(fr.X(0.16) - fr.X(-0.1))}" height="${h - 32}" fill="${COL.serious}" fill-opacity="0.18"/>` : '') + fr.s
    + `<path d="${path(t.map((x, i) => [fr.X(x), yv(fr.Y, snip.v[i])]))}" fill="none" stroke="${COL.blue}" stroke-width="1.4"/>`;
  return svg(w, h, s, `EKG-Ausschnitt ${label}`.trim(), 'm-ecg');
}

/** Atmung (aus EKG) und Puls übereinander, zwei getrennte Grafiken */
export function rsaChart({ t, edr, hr, w = DEF_W, h = 120 }) {
  const sdv = Math.sqrt(edr.reduce((a, b) => a + b * b, 0) / edr.length) || 1;
  const e = edr.map((v) => v / sdv);
  const x1 = t[t.length - 1] || 1;
  const a = frame({ w, h, m: { l: 36, r: 8, t: 14, b: 22 }, x0: 0, x1, y0: Math.min(...e), y1: Math.max(...e), xTicks: niceTicks(0, x1, 6), yTicks: [], title: 'Atmung (aus dem EKG)' });
  const [hy0, hy1] = range(hr, 6);
  const b = frame({ w, h, m: { l: 36, r: 8, t: 14, b: 26 }, x0: 0, x1, y0: hy0, y1: hy1, xTicks: niceTicks(0, x1, 6), yTicks: niceTicks(hy0, hy1, 3), xLabel: 'Sekunden', title: 'Puls (Schläge/min)' });
  return svg(w, h, a.s + `<path d="${path(t.map((x, i) => [a.X(x), a.Y(e[i])]))}" fill="none" stroke="${COL.text2}" stroke-width="1.3"/>`, 'Atmung')
    + svg(w, h, b.s + `<path d="${path(t.map((x, i) => [b.X(x), b.Y(hr[i])]))}" fill="none" stroke="${COL.blue}" stroke-width="1.5"/>`, 'Puls im Atemtakt', 'm-hr');
}

// ------------------------------------------------------------------ Verlauf (Neuentwurf)
const DAYMS = 86400000;
const MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const dfmt = (t) => { const d = new Date(t); return `${d.getDate()}. ${MON[d.getMonth()]}`; };
const dfmtLong = (t) => { const d = new Date(t); return `${d.getDate()}.${d.getMonth() + 1}.${String(d.getFullYear()).slice(2)}`; };

/** Datums-Ticks: Tage, Montage, Monatsanfänge; höchstens maxN Ticks */
export function timeTicks(t0, t1, maxN = 5) {
  const span = (t1 - t0) / DAYMS;
  const steps = [[1, 'd'], [2, 'd'], [7, 'w'], [14, 'w'], [1, 'm'], [2, 'm'], [3, 'm'], [6, 'm'], [12, 'm']];
  for (const [k, u] of steps) {
    const n = u === 'm' ? span / (30.4 * k) : span / k;
    if (n > maxN) continue;
    const out = [], d = new Date(t0); d.setHours(0, 0, 0, 0);
    if (u === 'w') { while (d.getDay() !== 1) d.setDate(d.getDate() + 1); }
    if (u === 'm') { d.setDate(1); d.setMonth(d.getMonth() + 1); d.setMonth(d.getMonth() - (d.getMonth() % k)); if (d.getTime() < t0) d.setMonth(d.getMonth() + k); }
    else if (d.getTime() < t0) d.setDate(d.getDate() + (u === 'w' ? 7 : 1));
    for (; d.getTime() <= t1; u === 'm' ? d.setMonth(d.getMonth() + k) : d.setDate(d.getDate() + k)) out.push(d.getTime());
    const fmtT = u === 'm' ? (t) => { const x = new Date(t); return x.getMonth() === 0 || k >= 12 ? `${MON[x.getMonth()]} ${String(x.getFullYear()).slice(2)}` : MON[x.getMonth()]; } : dfmt;
    return { ticks: out, fmt: fmtT };
  }
  return { ticks: [], fmt: dfmt };
}

/** Wertebereich ohne Ausreißer (Tukey, 3 × IQR ab 8 Werten); gibt [lo, hi, isOut(v)] */
export function robustDomain(vals, { extra = [], minSpan = 1, log = false } = {}) {
  const tf = log ? Math.log : (x) => x;
  const v = vals.filter((x) => Number.isFinite(x) && (!log || x > 0)).map(tf).sort((a, b) => a - b);
  if (!v.length) return { lo: 0, hi: 1, isOut: () => false };
  let fenceLo = -Infinity, fenceHi = Infinity;
  if (v.length >= 8) {
    const q = (p) => { const i = (v.length - 1) * p, a = Math.floor(i); return v[a] + (v[Math.min(a + 1, v.length - 1)] - v[a]) * (i - a); };
    const q1 = q(0.25), q3 = q(0.75), iqr = Math.max(q3 - q1, 1e-9);
    fenceLo = q1 - 3 * iqr; fenceHi = q3 + 3 * iqr;
  }
  const inl = v.filter((x) => x >= fenceLo && x <= fenceHi);
  const ex = extra.filter(Number.isFinite).map(tf);
  let lo = Math.min(...inl, ...ex), hi = Math.max(...inl, ...ex);
  const ms = log ? Math.log(1 + minSpan / Math.exp((lo + hi) / 2)) * 2 : minSpan;
  if (hi - lo < ms) { const c = (hi + lo) / 2; lo = c - ms / 2; hi = c + ms / 2; }
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
  return { lo, hi, isOut: (x) => tf(x) < lo || tf(x) > hi };
}
const LOG_STEPS = [5, 10, 15, 20, 30, 40, 50, 60, 80, 100, 150, 200, 300];
function logTicks(lo, hi) {
  const a = Math.exp(lo), b = Math.exp(hi);
  let t = LOG_STEPS.filter((x) => x >= a && x <= b);
  while (t.length > 4) t = t.filter((_, i) => i % 2 === 0);
  return t.length >= 2 ? t : niceTicks(a, b, 3);
}

/**
 * Verlaufsgrafik einer Kennzahl, gezeichnet in echten CSS-Pixeln (w = Breite des Containers).
 * points: [{time, v, hollow, highlight, title, lv}] (lv 0–2: Farbe nach Lage zum üblichen Bereich), mean7: [{time, v}], normal: [lo, hi] (Fläche; prelim: vorläufig, blass mit Rand),
 * Die Einzelwerte verbindet eine dünne, blasse Linie (Lücken > LINK_DAYS unterbrechen sie), gestrichelt sind nur Bezugslinien.
 * ref: [{v, label}] Bezugslinien (gestrichelt), log: logarithmische Achse (RMSSD), unit, decimals.
 * marks: [{time, state, est}] Tage mit Einbruch ('crash': Streifen und Balken), „tired & wired“ und Dip (nur Balken unten), est: geschätzt.
 * Gibt <figure> mit Überschrift (Titel, letzter Wert, 7-Tage-Mittel) und SVG zurück; data-tc enthält die Punkte für Touch.
 */
let START_MARK = null;
/** Einzelwerte mit größerem Abstand (Tage) werden nicht verbunden: Dazwischen ist nichts bekannt */
const LINK_DAYS = 14;
/** Baseline (Linie) und Korridor (Fläche) aus normalen Tagen; leer, solange es keine gibt */
export const baseRef = (b, decimals = 0) => (b?.v == null ? {} : { ref: [{ v: b.v, label: `Baseline ${fmt1(b.v, decimals)}` }], normal: b.lo != null ? [b.lo, b.hi] : null, prelim: !!b.prelim });
/** „Neuer Start ab“ (JJJJ-MM-TT) als senkrechte Linie in allen Verlaufsgrafiken; null = keine */
export function setStartMark(d) { START_MARK = d ? Date.parse(d + 'T00:00:00') : null; }
export function trendChart({ title, unit = '', points, mean7 = [], band = null, bandLabel = '', normal = null, prelim = false, ref = null, t0, t1, w = 360, h = 150, minSpan = 1, log = false, decimals = 0, gapDays = 3, marks = [] }) {
  const refs = ref || (band ? [{ v: band[0], label: '' }, { v: band[1], label: bandLabel }] : []);
  const vals = points.map((p) => p.v);
  const D = robustDomain(vals, { extra: [...(normal || []), ...refs.map((r) => r.v)], minSpan, log });
  const tf = log ? Math.log : (x) => x;
  const m = { l: 36, r: 10, t: 10, b: 24 };
  const X = (t) => m.l + ((t - t0) / (t1 - t0 || 1)) * (w - m.l - m.r);
  const Y = (v) => h - m.b - ((tf(v) - D.lo) / (D.hi - D.lo || 1)) * (h - m.t - m.b);
  const yt = log ? logTicks(D.lo, D.hi) : niceTicks(D.lo, D.hi, 3);
  const xt = timeTicks(t0, t1, Math.max(2, Math.floor((w - m.l - m.r) / 62)));
  const n1 = (v) => fmt1(v, decimals);
  let s = '';
  if (normal) {
    const y1 = Math.max(m.t, Y(normal[1])), y0 = Math.min(h - m.b, Y(normal[0]));
    s += `<rect class="tc-normal${prelim ? ' prelim' : ''}" x="${m.l}" y="${f1(y1)}" width="${w - m.l - m.r}" height="${f1(Math.max(0, y0 - y1))}"/>`;
  }
  let crashDays = 0;
  for (const k of marks) { // ganzer Kalendertag um den Punkt am Mittag
    const a = Math.max(m.l, X(k.time - DAYMS / 2)), b = Math.min(w - m.r, X(k.time + DAYMS / 2)), y = h - m.b;
    if (b <= a) continue;
    const bar = (cls, dy = 0) => `<rect class="${cls}" x="${f1(a)}" y="${y + dy}" width="${f1(Math.max(1.5, b - a + 0.3))}" height="${5 - dy}"/>`;
    if (k.state === 'crash') { crashDays++; s += `<rect class="tc-crash" x="${f1(a)}" y="${m.t}" width="${f1(b - a)}" height="${y - m.t}"/>`; }
    s += bar(`ov-${k.state}`, k.state === 'dip' ? 2 : 0) + (k.est ? bar('ov-est', k.state === 'dip' ? 2 : 0) : '');
  }
  for (const t of yt) s += `<line class="tc-grid" x1="${m.l}" x2="${w - m.r}" y1="${f1(Y(t))}" y2="${f1(Y(t))}"/><text class="tc-tick" x="${m.l - 5}" y="${f1(Y(t) + 4)}" text-anchor="end">${fmtTick(t)}</text>`;
  for (const t of xt.ticks) s += `<line class="tc-grid" x1="${f1(X(t))}" x2="${f1(X(t))}" y1="${m.t}" y2="${h - m.b}"/><text class="tc-tick" x="${f1(X(t) > w - 20 ? w - 1 : X(t))}" y="${h - 7}" text-anchor="${X(t) > w - 20 ? 'end' : 'middle'}">${xt.fmt(t)}</text>`;
  let refLabs = ''; // Beschriftungen der Bezugslinien zuletzt, über Punkten und Mittel-Linie
  for (const r of refs) {
    if (tf(r.v) < D.lo || tf(r.v) > D.hi) continue;
    s += `<line class="tc-ref" x1="${m.l}" x2="${w - m.r}" y1="${f1(Y(r.v))}" y2="${f1(Y(r.v))}"/>`;
    if (r.label) refLabs += `<text class="tc-lab tc-reflab" x="${w - m.r - 3}" y="${f1(Y(r.v) - 4)}" text-anchor="end">${esc(r.label)}</text>`;
  }
  if (START_MARK > t0 && START_MARK < t1) { const x = X(START_MARK), r = x > w - 90; s += `<line class="tc-ref" x1="${f1(x)}" x2="${f1(x)}" y1="${m.t}" y2="${h - m.b}"/>`; refLabs += `<text class="tc-lab tc-reflab" x="${f1(x + (r ? -4 : 4))}" y="${m.t + 9}" text-anchor="${r ? 'end' : 'start'}">neuer Start</text>`; }
  const tip = [], outX = {}; // Lage der letzten Zahl an einem Ausreißer, je Rand
  const vis = points.filter((p) => p.time >= t0 && p.time <= t1);
  const lastSolid = [...vis].reverse().find((p) => !p.hollow);
  const dense = vis.length > 70;
  // Einzelwerte verbinden, unter den Punkten; Ausreißer am Rand der Skala
  let link = '', lt = null;
  for (const p of vis) {
    if (!Number.isFinite(p.v)) continue;
    link += `${lt != null && p.time - lt <= LINK_DAYS * DAYMS ? 'L' : 'M'}${f1(X(p.time))} ${f1(Math.max(m.t, Math.min(h - m.b, Y(p.v))))}`; lt = p.time;
  }
  if (link.includes('L')) s += `<path class="tc-link" d="${link}"/>`;
  for (const p of vis) {
    const x = X(p.time);
    tip.push([Math.round(x), p.title || '']);
    if (D.isOut(p.v)) {
      const up = tf(p.v) > D.hi, y = up ? m.t + 1 : h - m.b - 1;
      s += `<path class="${p.out === false ? 'tc-in' : 'tc-out'}" d="M${f1(x - 5)} ${f1(up ? y + 8 : y - 8)}L${f1(x + 5)} ${f1(up ? y + 8 : y - 8)}L${f1(x)} ${f1(y)}Z"><title>${esc(p.title || '')} (außerhalb der Skala)</title></path>`;
      if (x - (outX[up] ?? -99) < 24) continue; // sonst liegen zwei Zahlen übereinander, der Wert steht auch im Titel
      outX[up] = x;
      s += `<text class="tc-lab" x="${f1(Math.min(w - m.r - 2, x + 7))}" y="${f1(up ? y + 9 : y - 2)}">${n1(p.v)}</text>`;
      continue;
    }
    const big = p.highlight || p === lastSolid;
    s += `<circle class="${p.out == null ? '' : p.out ? 'tc-out ' : 'tc-in '}${p.hollow ? `tc-dot hollow${p.soft ? ' soft' : ''}` : big ? 'tc-dot last' : dense ? 'tc-dot dense' : 'tc-dot'}" cx="${f1(x)}" cy="${f1(Y(p.v))}" r="${big ? 5 : dense ? 2 : 3}"><title>${esc(p.title || '')}</title></circle>`;
  }
  // 7-Tage-Mittel als Linie, an Lücken > gapDays unterbrochen
  if (mean7.length > 2) {
    let d = '', prev = null;
    for (const p of mean7) {
      if (p.time < t0 || p.time > t1) { prev = null; continue; }
      const y = Math.max(m.t, Math.min(h - m.b, Y(p.v)));
      d += `${prev && p.time - prev <= gapDays * DAYMS ? 'L' : 'M'}${f1(X(p.time))} ${f1(y)}`; prev = p.time;
    }
    s += `<path class="tc-halo" d="${d}"/><path class="tc-mean" d="${d}"/>`;
  }
  s += refLabs;
  if (!vis.length) s += `<text class="tc-tick" x="${w / 2}" y="${h / 2}" text-anchor="middle">keine Werte im Zeitraum</text>`;
  const lastM = [...mean7].reverse().find((p) => p.time <= t1);
  const head = `<figcaption><b>${esc(title)}</b>${unit ? ` <span class="tc-unit">${esc(unit)}</span>` : ''}${lastSolid ? `<span class="tc-now">zuletzt <b>${n1(lastSolid.v)}</b>${lastM && mean7.length > 2 ? ` · 7-T.-Mittel ${n1(lastM.v)}` : ''}</span>` : ''}</figcaption>`;
  const aria = `${title}${unit ? ' in ' + unit : ''}: ${vis.length} Werte${vis.length ? ` vom ${dfmtLong(vis[0].time)} bis ${dfmtLong(vis[vis.length - 1].time)}` : ''}${lastSolid ? `, zuletzt ${n1(lastSolid.v)}` : ''}${lastM ? `, 7-Tage-Mittel ${n1(lastM.v)}` : ''}${normal ? `, ${prelim ? 'vorläufiger ' : ''}üblicher Bereich ${n1(normal[0])} bis ${n1(normal[1])}` : ''}${crashDays ? `, Einbruch an ${crashDays} ${crashDays === 1 ? 'Tag' : 'Tagen'}` : ''}.`;
  return `<figure class="tc ${metricCls(title)}">${head}<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(aria)}" class="chart tc-svg" data-tc='${esc(JSON.stringify(tip))}'>${s}</svg></figure>`;
}
const fmt1 = (v, d = 0) => (Number.isFinite(v) ? v.toFixed(d).replace('.', ',').replace('-', '−') : '–');

/** Abstand zum Mittel Gesunder in Standardabweichungen (Nunan 2010), Zeilen: [{label, z, text}] */
export function normsChart(rows, w = DEF_W) {
  const h = 26 * rows.length + 40, l = 150, r = 70, X = (z) => l + ((z + 3.4) / 6.8) * (w - l - r);
  let s = `<rect x="${f1(X(-2))}" y="6" width="${f1(X(2) - X(-2))}" height="${h - 34}" fill="${COL.band2}"/><rect x="${f1(X(-1))}" y="6" width="${f1(X(1) - X(-1))}" height="${h - 34}" fill="${COL.band1}"/>`;
  s += `<line x1="${X(0)}" x2="${X(0)}" y1="6" y2="${h - 28}" stroke="#c9cfd8"/>`;
  rows.forEach((row, i) => {
    const y = 20 + i * 26, z = Math.max(-3.2, Math.min(3.2, row.z));
    s += `<text x="${l - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="${COL.text}">${esc(row.label)}</text>`;
    s += `<circle cx="${f1(X(z))}" cy="${y}" r="6" fill="${COL.blue}" stroke="#fff" stroke-width="1.5"/>`;
    s += `<text x="${w - r + 6}" y="${y + 4}" font-size="11" fill="${COL.text}">${esc(row.text)}</text>`;
  });
  [-3, -2, -1, 0, 1, 2, 3].forEach((t) => { s += `<text x="${f1(X(t))}" y="${h - 14}" text-anchor="middle" font-size="12" fill="${COL.text2}">${t === 0 ? 'Mittel' : (t > 0 ? '+' : '−') + Math.abs(t)}</text>`; });
  s += `<text x="${f1((X(-3) + X(3)) / 2)}" y="${h - 1}" text-anchor="middle" font-size="12" fill="${COL.text2}">Abstand zum Mittel Gesunder (in Standardabweichungen)</text>`;
  return svg(w, h, s, 'Vergleich mit Normwerten');
}

/** Pausen unterwegs als graue Flächen (über dem Raster, unter der Kurve) */
function pauseRects(W, fr, m, h, label) {
  let s = '';
  for (const p of W.pauses || []) {
    const x0 = fr.X(p.start_s / 60), x1 = fr.X(p.end_s / 60);
    s += `<rect x="${f1(x0)}" y="${m.t}" width="${f1(Math.max(1, x1 - x0))}" height="${h - m.t - m.b}" fill="${COL.pause}"><title>Pause von Minute ${f1(p.start_s / 60)} bis ${f1(p.end_s / 60)}</title></rect>`;
    if (label) s += `<text x="${f1(x0 + 2)}" y="${m.t + 11}" font-size="10" fill="${COL.text2}">Pause</text>`;
  }
  return s;
}

/** Stehen nach dem Gehen aufgezeichnet? Nach „Beenden“ liegen höchstens einzelne Herzschläge hinter dem Ende des Gehens */
export const hasRecovery = (W) => W.grid.t[W.grid.t.length - 1] - W.walk_s > 10;

/**
 * Gehen: Puls (10-s-Mittel) mit Grenzlinie und markierter Erholung; darunter DFA α1 je 2-min-Fenster mit Linie bei 0,75.
 * Zwei getrennte Grafiken mit gemeinsamer Zeitachse (Minuten), nie zwei y-Achsen in einer.
 */
export function walkCharts(W, w = DEF_W, { alpha = true, alarms = [] } = {}) {
  const t = W.grid.t.map((v) => v / 60), roll = W.grid.roll10, x1 = Math.max(t[t.length - 1] || 1, 1), we = W.walk_s / 60;
  const m = { l: 36, r: 8, t: 16, b: 22 }, xt = niceTicks(0, x1, 6);
  // Puls
  let h = 190;
  let [y0, y1] = range([...roll, ...(W.hr_limit ? [W.hr_limit] : [])], 10);
  let fr = frame({ w, h, m, x0: 0, x1, y0, y1, xTicks: xt, yTicks: niceTicks(y0, y1), title: 'Puls (Mittel über 10 s), Schläge/min' });
  let s = `<rect x="${f1(fr.X(we))}" y="${m.t}" width="${f1(Math.max(0, fr.X(x1) - fr.X(we)))}" height="${h - m.t - m.b}" fill="${COL.band2}"/>` + fr.s;
  if (hasRecovery(W)) s += `<text x="${f1(fr.X(we) + 3)}" y="${h - m.b - 4}" font-size="11" fill="${COL.text2}">Erholung</text>`;
  s += pauseRects(W, fr, m, h, true);
  if (W.hr_limit) s += `<line x1="${m.l}" x2="${w - m.r}" y1="${f1(fr.Y(W.hr_limit))}" y2="${f1(fr.Y(W.hr_limit))}" stroke="${COL.serious}" stroke-width="1.2" stroke-dasharray="5 3"/><text x="${m.l + 3}" y="${f1(fr.Y(W.hr_limit) - 3)}" font-size="11" fill="${COL.text}">Grenze ${Math.round(W.hr_limit)}</text>`;
  s += `<path d="${path(t.map((v, i) => [fr.X(v), yv(fr.Y, roll[i])]))}" fill="none" stroke="${COL.blue}" stroke-width="1.6"/>`;
  // Live-Hinweise während der Aufnahme: Dreieck oben (α1) bzw. Raute (Pulsgrenze)
  for (const al of alarms || []) {
    const x = fr.X(Math.min(al.t / 60, x1)), y = m.t + 6, txt = al.kind === 'alpha1' ? 'Hinweis α1 unter der Schwelle' : 'Hinweis Pulsgrenze';
    s += `<line x1="${f1(x)}" x2="${f1(x)}" y1="${m.t}" y2="${h - m.b}" stroke="${COL.text2}" stroke-width="0.8" stroke-dasharray="2 2"/>`;
    s += al.kind === 'alpha1'
      ? `<path d="M${f1(x - 5)},${f1(y - 4)}L${f1(x + 5)},${f1(y - 4)}L${f1(x)},${f1(y + 4)}Z" fill="${COL.text}"><title>${esc(txt)} (Minute ${f1(al.t / 60)})</title></path>`
      : `<path d="M${f1(x)},${f1(y - 5)}L${f1(x + 5)},${f1(y)}L${f1(x)},${f1(y + 5)}L${f1(x - 5)},${f1(y)}Z" fill="${COL.serious}"><title>${esc(txt)} (Minute ${f1(al.t / 60)})</title></path>`;
  }
  const a = svg(w, h, s, alpha ? 'Puls beim Gehen' : 'Puls', 'm-hr');
  if (!alpha) return a;
  // α1
  h = 150;
  const ws = W.windows.filter((x) => Number.isFinite(x.alpha));
  y0 = Math.min(0.4, ...ws.map((x) => x.alpha - 0.1)); y1 = Math.max(1.5, ...ws.map((x) => x.alpha + 0.1));
  fr = frame({ w, h, m, x0: 0, x1, y0, y1, xTicks: xt, yTicks: niceTicks(y0, y1, 3), title: 'DFA α1 (2-min-Fenster)' });
  s = `<rect x="${f1(fr.X(we))}" y="${m.t}" width="${f1(Math.max(0, fr.X(x1) - fr.X(we)))}" height="${h - m.t - m.b}" fill="${COL.band2}"/>` + fr.s;
  s += pauseRects(W, fr, m, h, false);
  s += `<line x1="${m.l}" x2="${w - m.r}" y1="${f1(fr.Y(0.75))}" y2="${f1(fr.Y(0.75))}" stroke="#c9cfd8" stroke-width="1.2"/><text x="${w - m.r - 2}" y="${f1(fr.Y(0.75) - 3)}" text-anchor="end" font-size="11" fill="${COL.text2}">0,75 ≈ VT1</text>`;
  const good = ws.filter((x) => x.artifact_pct <= WALK_SAFE_PCT);
  if (good.length > 1) s += `<path d="${path(good.map((x) => [fr.X(x.t_mid / 60), fr.Y(x.alpha)]))}" fill="none" stroke="${COL.blue}" stroke-width="1.4"/>`;
  for (const x of ws) {
    const ok = x.artifact_pct <= WALK_SAFE_PCT, tip = `Minute ${f1(x.t_mid / 60)}: α1 ${x.alpha.toFixed(2)}, Puls ${Math.round(x.hr)}${ok ? '' : ', unsicher'}`;
    s += `<circle cx="${f1(fr.X(x.t_mid / 60))}" cy="${f1(fr.Y(x.alpha))}" r="4" fill="${ok ? COL.blue : '#fff'}" stroke="${ok ? '#fff' : COL.blue}" stroke-width="1.3"><title>${esc(tip)}</title></circle>`;
  }
  if (!ws.length) s += `<text x="${w / 2}" y="${h / 2}" text-anchor="middle" font-size="11" fill="${COL.text2}">zu kurz für 2-min-Fenster</text>`;
  s += `<text x="${(m.l + w - m.r) / 2}" y="${h - 2}" text-anchor="middle" font-size="12" fill="${COL.text2}">Minuten</text>`;
  return a + svg(w, h, s, 'DFA alpha1 beim Gehen', 'm-alpha');
}

/** Eigener Verlauf je Strecke: Puls im Hauptabschnitt, Erholung 1 min, α1-Median */
export const WALK_TREND_NOTE = 'Ein niedrigerer Puls kann auf bessere Kondition hinweisen, wenn Strecke, Tempo, Dauer, Wetter und Medikamente gleich sind. Langsameres Gehen senkt den Puls ebenfalls: Auf derselben Strecke heißt eine längere Gehdauer langsamer. Vertragen hast du die Runde nur, wenn es dir in den 3 Tagen danach nicht schlechter geht.';
/** Haltung nach dem Stehenbleiben; ältere Aufnahmen ohne Angabe: stehend */
export const recPosture = (r) => r.erholung_haltung || 'stehend';
/** Verlauf einer Strecke. Die Erholung nur aus Runden mit derselben Haltung wie die hervorgehobene (sonst letzte) Runde */
export function walkTrendCharts(ws, { highlight = null, h = 140, w = 360 } = {}) {
  const hp = recPosture(ws.find((r) => r.id === highlight) || ws[ws.length - 1]);
  const t0 = ws[0].time, t1 = ws[ws.length - 1].time, pad = Math.max((t1 - t0) * 0.04, 6 * 3600000);
  const pts = (k, d, only = () => true, f = 1) => ws.filter((r) => Number.isFinite(r[k]) && only(r)).map((r) => ({ time: r.time, v: r[k] * f, hollow: r.rohdaten !== 1, highlight: r.id === highlight, title: `${r.datum} ${r.uhrzeit}: ${fmtTick(Math.round(r[k] * f * 10 ** d) / 10 ** d)}` }));
  return [
    trendChart({ title: 'Puls im Hauptabschnitt', unit: '/min', points: pts('gehen_puls_gleichmaessig', 0), t0: t0 - pad, t1: t1 + pad, minSpan: 10, h, w }),
    trendChart({ title: 'Gehdauer', unit: 'min', points: pts('gehen_dauer_s', 1, undefined, 1 / 60), t0: t0 - pad, t1: t1 + pad, minSpan: 4, h, w, decimals: 1 }),
    ws.some((r) => recPosture(r) === hp && Number.isFinite(r.erholung_60s)) && trendChart({ title: `Erholung in 1 min, ${hp}`, unit: '/min Abfall', points: pts('erholung_60s', 0, (r) => recPosture(r) === hp), t0: t0 - pad, t1: t1 + pad, minSpan: 10, h, w }),
    trendChart({ title: 'DFA α1, Median', points: pts('gehen_dfa_a1_median', 2), t0: t0 - pad, t1: t1 + pad, minSpan: 0.4, h, w, decimals: 2, ref: [{ v: 0.75, label: '0,75' }] }),
  ].filter(Boolean).join('');
}

