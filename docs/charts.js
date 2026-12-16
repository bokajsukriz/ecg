// Kleine SVG-Grafiken ohne Bibliothek. Alle Funktionen liefern SVG-Markup (für App und HTML-Bericht).
// Gestaltung angelehnt an das Referenzskript: eine Größe pro Grafik, nie zwei y-Achsen.
import { esc } from './analysis/format.js';

export const COL = { blue: '#257de0', orange: '#f47230', serious: '#d9534f', text: '#191919', text2: '#666', grid: '#e6e6e6', band1: '#e9eef5', band2: '#f4f6f9' };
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
  for (const t of yTicks) s += `<line x1="${m.l}" x2="${w - m.r}" y1="${f1(Y(t))}" y2="${f1(Y(t))}" stroke="${COL.grid}"/><text x="${m.l - 4}" y="${f1(Y(t) + 3.5)}" text-anchor="end" font-size="10" fill="${COL.text2}">${yFmt(t)}</text>`;
  for (const t of xTicks) s += `<text x="${f1(X(t))}" y="${h - m.b + 13}" text-anchor="middle" font-size="10" fill="${COL.text2}">${xFmt(t)}</text>`;
  s += `<line x1="${m.l}" x2="${w - m.r}" y1="${h - m.b}" y2="${h - m.b}" stroke="${COL.grid}"/>`;
  if (xLabel) s += `<text x="${(m.l + w - m.r) / 2}" y="${h - 2}" text-anchor="middle" font-size="10" fill="${COL.text2}">${esc(xLabel)}</text>`;
  if (yLabel) s += `<text x="10" y="${(m.t + h - m.b) / 2}" transform="rotate(-90 10 ${(m.t + h - m.b) / 2})" text-anchor="middle" font-size="10" fill="${COL.text2}">${esc(yLabel)}</text>`;
  if (title) s += `<text x="${m.l}" y="11" font-size="11" fill="${COL.text2}">${esc(title)}</text>`;
  return { X, Y, s };
}
const svg = (w, h, body, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}" class="chart">${body}</svg>`;
const path = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f1(x)} ${f1(y)}`).join('');

function range(vals, minSpan) {
  const v = vals.filter(Number.isFinite);
  if (!v.length) return [0, 1];
  let lo = Math.min(...v), hi = Math.max(...v);
  if (hi - lo < minSpan) { const c = (hi + lo) / 2; lo = c - minSpan / 2; hi = c + minSpan / 2; }
  const pad = (hi - lo) * 0.1;
  return [lo - pad, hi + pad];
}

/** Pulsverlauf während der Messung mit markierten Extraschlägen/Fehlern und Stehphase */
export function hrChart({ t, hr, marks = [], standAt = null, settle = 0, w = 560, h = 200 }) {
  const tm = t.map((v) => v / 60), x1 = tm[tm.length - 1] || 1;
  const [y0, y1] = range(hr, 10);
  const fr = frame({ w, h, m: { l: 36, r: 8, t: 14, b: 30 }, x0: 0, x1, y0, y1, xTicks: niceTicks(0, x1, 6), yTicks: niceTicks(y0, y1), xLabel: 'Minuten', title: 'Schläge/min' });
  let s = fr.s;
  if (settle > 0) s += `<rect x="${fr.X(0)}" y="14" width="${f1(fr.X(settle / 60) - fr.X(0))}" height="${h - 44}" fill="${COL.band2}"/><text x="${f1(fr.X(0) + 3)}" y="26" font-size="9" fill="${COL.text2}">Einschwingen</text>`;
  if (standAt != null) s += `<rect x="${f1(fr.X(standAt / 60))}" y="14" width="${f1(fr.X(x1) - fr.X(standAt / 60))}" height="${h - 44}" fill="#efefef"/><text x="${f1(fr.X(standAt / 60) + 3)}" y="26" font-size="9" fill="${COL.text2}">stehend</text>`;
  s += `<path d="${path(tm.map((v, i) => [fr.X(v), fr.Y(hr[i])]))}" fill="none" stroke="${COL.blue}" stroke-width="1.4"/>`;
  for (const mk of marks) for (const i of mk.idx) if (i < hr.length) s += `<circle cx="${f1(fr.X(tm[i]))}" cy="${f1(fr.Y(hr[i]))}" r="4.5" fill="${mk.color || COL.serious}" stroke="#fff" stroke-width="1.2"><title>${esc(mk.label)} bei ${f1(t[i])} s</title></circle>`;
  return svg(w, h, s, 'Pulsverlauf');
}

/** Spektrum mit LF/HF-Bändern und Atemlinie */
export function spectrumChart({ f, p, breath = null, w = 560, h = 200 }) {
  const x = f.map((v) => v * 60), ymax = Math.max(...p, 1e-9) * 1.15;
  const fr = frame({ w, h, m: { l: 44, r: 8, t: 14, b: 30 }, x0: 2, x1: 27, y0: 0, y1: ymax, xTicks: [3, 6, 9, 12, 15, 18, 21, 24], yTicks: niceTicks(0, ymax, 3), xLabel: 'Schwankungen pro Minute', title: 'ms²/Hz' });
  let s = `<rect x="${f1(fr.X(2.4))}" y="14" width="${f1(fr.X(9) - fr.X(2.4))}" height="${h - 44}" fill="${COL.band1}"/><rect x="${f1(fr.X(9))}" y="14" width="${f1(fr.X(24) - fr.X(9))}" height="${h - 44}" fill="${COL.band2}"/>` + fr.s;
  s += `<text x="${f1(fr.X(5.7))}" y="26" text-anchor="middle" font-size="10" fill="${COL.text2}">LF</text><text x="${f1(fr.X(16.5))}" y="26" text-anchor="middle" font-size="10" fill="${COL.text2}">HF</text>`;
  const pts = x.map((v, i) => [fr.X(Math.min(27, Math.max(2, v))), fr.Y(p[i])]);
  s += `<path d="${path(pts)}L${f1(pts[pts.length - 1][0])} ${f1(fr.Y(0))}L${f1(pts[0][0])} ${f1(fr.Y(0))}Z" fill="${COL.blue}" fill-opacity="0.15"/>`;
  s += `<path d="${path(pts)}" fill="none" stroke="${COL.blue}" stroke-width="1.5"/>`;
  if (Number.isFinite(breath)) s += `<line x1="${f1(fr.X(breath))}" x2="${f1(fr.X(breath))}" y1="14" y2="${h - 30}" stroke="${COL.orange}" stroke-width="1.5" stroke-dasharray="5 3"/><text x="${f1(fr.X(breath) + 4)}" y="40" font-size="10" fill="${COL.text}">Atmung ${Math.round(breath)}/min</text>`;
  return svg(w, h, s, 'Frequenzspektrum');
}

/** Poincaré-Diagramm mit SD1/SD2-Ellipse */
export function poincareChart({ rr, sd1, sd2, w = 280, h = 280 }) {
  const lo = Math.min(...rr) - 20, hi = Math.max(...rr) + 20;
  const fr = frame({ w, h, m: { l: 40, r: 8, t: 10, b: 30 }, x0: lo, x1: hi, y0: lo, y1: hi, xTicks: niceTicks(lo, hi, 3), yTicks: niceTicks(lo, hi, 3), xLabel: 'RR n (ms)' });
  let s = fr.s + `<line x1="${fr.X(lo)}" y1="${fr.Y(lo)}" x2="${fr.X(hi)}" y2="${fr.Y(hi)}" stroke="#c9cfd8"/>`;
  for (let i = 0; i < rr.length - 1; i++) s += `<circle cx="${f1(fr.X(rr[i]))}" cy="${f1(fr.Y(rr[i + 1]))}" r="2.2" fill="${COL.blue}" fill-opacity="0.5"/>`;
  const c = rr.reduce((a, b) => a + b, 0) / rr.length, kx = (fr.X(hi) - fr.X(lo)) / (hi - lo);
  s += `<ellipse cx="${f1(fr.X(c))}" cy="${f1(fr.Y(c))}" rx="${f1(2 * sd2 * kx)}" ry="${f1(2 * sd1 * kx)}" transform="rotate(-45 ${f1(fr.X(c))} ${f1(fr.Y(c))})" fill="none" stroke="${COL.text}" stroke-width="1.1"/>`;
  return svg(w, h, s, 'Poincaré-Diagramm');
}

/** Medianschlag mit QRS-Bereich */
export function medianChart({ t, v, qrsOn, qrsOff, pVisible, pMs, pAmp, w = 560, h = 200 }) {
  const [y0, y1] = range(v, 200);
  const fr = frame({ w, h, m: { l: 44, r: 8, t: 14, b: 30 }, x0: t[0], x1: t[t.length - 1], y0, y1, xTicks: niceTicks(t[0], t[t.length - 1], 6), yTicks: niceTicks(y0, y1, 4), xLabel: 'ms um die R-Zacke', title: 'µV' });
  let s = `<rect x="${f1(fr.X(qrsOn))}" y="14" width="${f1(fr.X(qrsOff) - fr.X(qrsOn))}" height="${h - 44}" fill="${COL.band1}"/>` + fr.s;
  s += `<path d="${path(t.map((x, i) => [fr.X(x), fr.Y(v[i])]))}" fill="none" stroke="${COL.blue}" stroke-width="1.6"/>`;
  s += `<text x="${f1((fr.X(qrsOn) + fr.X(qrsOff)) / 2)}" y="${h - 34}" text-anchor="middle" font-size="9" fill="${COL.text2}">QRS</text>`;
  if (pVisible) s += `<text x="${f1(fr.X(pMs))}" y="${f1(fr.Y(pAmp) - 6)}" text-anchor="middle" font-size="10" fill="${COL.text}">P</text>`;
  return svg(w, h, s, 'Durchschnittlicher Herzschlag');
}

/** Atmung (aus EKG) und Puls übereinander, zwei getrennte Grafiken */
export function rsaChart({ t, edr, hr, w = 560, h = 120 }) {
  const sdv = Math.sqrt(edr.reduce((a, b) => a + b * b, 0) / edr.length) || 1;
  const e = edr.map((v) => v / sdv);
  const x1 = t[t.length - 1] || 1;
  const a = frame({ w, h, m: { l: 36, r: 8, t: 14, b: 22 }, x0: 0, x1, y0: Math.min(...e), y1: Math.max(...e), xTicks: niceTicks(0, x1, 6), yTicks: [], title: 'Atmung (aus dem EKG)' });
  const [hy0, hy1] = range(hr, 6);
  const b = frame({ w, h, m: { l: 36, r: 8, t: 14, b: 26 }, x0: 0, x1, y0: hy0, y1: hy1, xTicks: niceTicks(0, x1, 6), yTicks: niceTicks(hy0, hy1, 3), xLabel: 'Sekunden', title: 'Puls (Schläge/min)' });
  return svg(w, h, a.s + `<path d="${path(t.map((x, i) => [a.X(x), a.Y(e[i])]))}" fill="none" stroke="${COL.text2}" stroke-width="1.3"/>`, 'Atmung')
    + svg(w, h, b.s + `<path d="${path(t.map((x, i) => [b.X(x), b.Y(hr[i])]))}" fill="none" stroke="${COL.blue}" stroke-width="1.5"/>`, 'Puls im Atemtakt');
}

/**
 * Verlauf: eine kleine Grafik pro Kennzahl mit gemeinsamer Zeitachse [t0, t1].
 * points: [{time, v, hollow, title}], mean7: [{time, v}], band: [lo, hi] (gestrichelt beschriftet), normal: [lo, hi]
 */
export function trendChart({ title, points, mean7 = [], band = null, bandLabel = '', normal = null, t0, t1, w = 560, h = 130, minSpan = 1 }) {
  const vals = points.map((p) => p.v);
  let [y0, y1] = range([...vals, ...(normal || [])], minSpan);
  if (band) { if (band[0] > y0 - 2 * minSpan) y0 = Math.min(y0, band[0]); if (band[1] < y1 + 2 * minSpan) y1 = Math.max(y1, band[1]); }
  const span = t1 - t0 || 86400000;
  const DAY = 86400000, days = span / DAY;
  const step = days > 120 ? 30 * DAY : days > 40 ? 14 * DAY : days > 14 ? 7 * DAY : days > 4 ? 2 * DAY : DAY;
  const xt = []; const start = new Date(t0); start.setHours(0, 0, 0, 0);
  for (let t = start.getTime() + DAY; t < t1; t += step) xt.push(t);
  const fr = frame({ w, h, m: { l: 36, r: 8, t: 16, b: 20 }, x0: t0, x1: t1, y0, y1, xTicks: xt, yTicks: niceTicks(y0, y1, 3),
    xFmt: (t) => { const d = new Date(t); return `${d.getDate()}.${d.getMonth() + 1}.`; }, title });
  let s = '';
  if (band) s += `<rect x="36" y="${f1(fr.Y(Math.min(band[1], y1)))}" width="${w - 44}" height="${f1(Math.max(0, fr.Y(Math.max(band[0], y0)) - fr.Y(Math.min(band[1], y1))))}" fill="${COL.band1}"><title>${esc(bandLabel)}</title></rect>`;
  if (normal) s += `<rect x="36" y="${f1(fr.Y(normal[1]))}" width="${w - 44}" height="${f1(fr.Y(normal[0]) - fr.Y(normal[1]))}" fill="#dff0e3"><title>persönlicher Normalbereich</title></rect>`;
  s += fr.s;
  if (mean7.length > 1) s += `<path d="${path(mean7.map((p) => [fr.X(p.time), fr.Y(p.v)]))}" fill="none" stroke="${COL.orange}" stroke-width="1.4" stroke-dasharray="4 3"><title>7-Tage-Mittel</title></path>`;
  const solid = points.filter((p) => !p.hollow);
  if (solid.length > 1) s += `<path d="${path(solid.map((p) => [fr.X(p.time), fr.Y(p.v)]))}" fill="none" stroke="${COL.blue}" stroke-width="1.2" stroke-opacity="0.6"/>`;
  for (const p of points) {
    s += p.hollow
      ? `<circle cx="${f1(fr.X(p.time))}" cy="${f1(fr.Y(p.v))}" r="3.8" fill="#fff" stroke="${COL.blue}" stroke-width="1.5"><title>${esc(p.title || '')}</title></circle>`
      : `<circle cx="${f1(fr.X(p.time))}" cy="${f1(fr.Y(p.v))}" r="${p.highlight ? 5 : 3.6}" fill="${COL.blue}" stroke="${p.highlight ? COL.text : '#fff'}" stroke-width="1.2"><title>${esc(p.title || '')}</title></circle>`;
  }
  if (!points.length) s += `<text x="${w / 2}" y="${h / 2}" text-anchor="middle" font-size="11" fill="${COL.text2}">keine Werte</text>`;
  return svg(w, h, s, title);
}


/** Abstand zum Mittel Gesunder in Standardabweichungen (Nunan 2010), Zeilen: [{label, z, text}] */
export function normsChart(rows, w = 560) {
  const h = 26 * rows.length + 40, l = 150, r = 70, X = (z) => l + ((z + 3.4) / 6.8) * (w - l - r);
  let s = `<rect x="${f1(X(-2))}" y="6" width="${f1(X(2) - X(-2))}" height="${h - 34}" fill="${COL.band2}"/><rect x="${f1(X(-1))}" y="6" width="${f1(X(1) - X(-1))}" height="${h - 34}" fill="${COL.band1}"/>`;
  s += `<line x1="${X(0)}" x2="${X(0)}" y1="6" y2="${h - 28}" stroke="#c9cfd8"/>`;
  rows.forEach((row, i) => {
    const y = 20 + i * 26, z = Math.max(-3.2, Math.min(3.2, row.z));
    s += `<text x="${l - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="${COL.text}">${esc(row.label)}</text>`;
    s += `<circle cx="${f1(X(z))}" cy="${y}" r="6" fill="${COL.blue}" stroke="#fff" stroke-width="1.5"/>`;
    s += `<text x="${w - r + 6}" y="${y + 4}" font-size="11" fill="${COL.text}">${esc(row.text)}</text>`;
  });
  [-3, -2, -1, 0, 1, 2, 3].forEach((t) => { s += `<text x="${f1(X(t))}" y="${h - 14}" text-anchor="middle" font-size="10" fill="${COL.text2}">${t === 0 ? 'Mittel' : (t > 0 ? '+' : '−') + Math.abs(t)}</text>`; });
  s += `<text x="${f1((X(-3) + X(3)) / 2)}" y="${h - 1}" text-anchor="middle" font-size="10" fill="${COL.text2}">Abstand zum Mittel Gesunder (in Standardabweichungen)</text>`;
  return svg(w, h, s, 'Vergleich mit Normwerten');
}

/**
 * Gehen: Puls (10-s-Mittel) mit Grenzlinie und markierter Erholung; darunter DFA α1 je 2-min-Fenster mit Linie bei 0,75.
 * Zwei getrennte Grafiken mit gemeinsamer Zeitachse (Minuten), nie zwei y-Achsen in einer.
 */
export function walkCharts(W, w = 560, { alpha = true, alarms = [] } = {}) {
  const t = W.grid.t.map((v) => v / 60), roll = W.grid.roll10, x1 = Math.max(t[t.length - 1] || 1, 1), we = W.walk_s / 60;
  const m = { l: 36, r: 8, t: 16, b: 22 }, xt = niceTicks(0, x1, 6);
  // Puls
  let h = 190;
  let [y0, y1] = range([...roll, ...(W.hr_limit ? [W.hr_limit] : [])], 10);
  let fr = frame({ w, h, m, x0: 0, x1, y0, y1, xTicks: xt, yTicks: niceTicks(y0, y1), title: 'Puls (Mittel über 10 s), Schläge/min' });
  let s = `<rect x="${f1(fr.X(we))}" y="${m.t}" width="${f1(Math.max(0, fr.X(x1) - fr.X(we)))}" height="${h - m.t - m.b}" fill="${COL.band2}"/>` + fr.s;
  if (x1 > we) s += `<text x="${f1(fr.X(we) + 3)}" y="${h - m.b - 4}" font-size="9" fill="${COL.text2}">Erholung</text>`;
  if (W.hr_limit) s += `<line x1="${m.l}" x2="${w - m.r}" y1="${f1(fr.Y(W.hr_limit))}" y2="${f1(fr.Y(W.hr_limit))}" stroke="${COL.serious}" stroke-width="1.2" stroke-dasharray="5 3"/><text x="${m.l + 3}" y="${f1(fr.Y(W.hr_limit) - 3)}" font-size="9" fill="${COL.text}">Grenze ${Math.round(W.hr_limit)}</text>`;
  s += `<path d="${path(t.map((v, i) => [fr.X(v), fr.Y(roll[i])]))}" fill="none" stroke="${COL.blue}" stroke-width="1.6"/>`;
  // Live-Hinweise während der Aufnahme: Dreieck oben (α1) bzw. Raute (Pulsgrenze)
  for (const al of alarms || []) {
    const x = fr.X(Math.min(al.t / 60, x1)), y = m.t + 6, txt = al.kind === 'alpha1' ? 'Hinweis α1 unter der Schwelle' : 'Hinweis Pulsgrenze';
    s += `<line x1="${f1(x)}" x2="${f1(x)}" y1="${m.t}" y2="${h - m.b}" stroke="${COL.text2}" stroke-width="0.8" stroke-dasharray="2 2"/>`;
    s += al.kind === 'alpha1'
      ? `<path d="M${f1(x - 5)},${f1(y - 4)}L${f1(x + 5)},${f1(y - 4)}L${f1(x)},${f1(y + 4)}Z" fill="${COL.text}"><title>${esc(txt)} (Minute ${f1(al.t / 60)})</title></path>`
      : `<path d="M${f1(x)},${f1(y - 5)}L${f1(x + 5)},${f1(y)}L${f1(x)},${f1(y + 5)}L${f1(x - 5)},${f1(y)}Z" fill="${COL.serious}"><title>${esc(txt)} (Minute ${f1(al.t / 60)})</title></path>`;
  }
  const a = svg(w, h, s, alpha ? 'Puls beim Gehen' : 'Puls');
  if (!alpha) return a;
  // α1
  h = 150;
  const ws = W.windows.filter((x) => Number.isFinite(x.alpha));
  y0 = Math.min(0.4, ...ws.map((x) => x.alpha - 0.1)); y1 = Math.max(1.5, ...ws.map((x) => x.alpha + 0.1));
  fr = frame({ w, h, m, x0: 0, x1, y0, y1, xTicks: xt, yTicks: niceTicks(y0, y1, 3), title: 'DFA α1 (2-min-Fenster)' });
  s = `<rect x="${f1(fr.X(we))}" y="${m.t}" width="${f1(Math.max(0, fr.X(x1) - fr.X(we)))}" height="${h - m.t - m.b}" fill="${COL.band2}"/>` + fr.s;
  s += `<line x1="${m.l}" x2="${w - m.r}" y1="${f1(fr.Y(0.75))}" y2="${f1(fr.Y(0.75))}" stroke="#c9cfd8" stroke-width="1.2"/><text x="${w - m.r - 2}" y="${f1(fr.Y(0.75) - 3)}" text-anchor="end" font-size="9" fill="${COL.text2}">0,75 ≈ VT1</text>`;
  const good = ws.filter((x) => x.artifact_pct <= 5);
  if (good.length > 1) s += `<path d="${path(good.map((x) => [fr.X(x.t_mid / 60), fr.Y(x.alpha)]))}" fill="none" stroke="${COL.blue}" stroke-width="1.4"/>`;
  for (const x of ws) {
    const ok = x.artifact_pct <= 5, tip = `Minute ${f1(x.t_mid / 60)}: α1 ${x.alpha.toFixed(2)}, Puls ${Math.round(x.hr)}${ok ? '' : ', unsicher'}`;
    s += `<circle cx="${f1(fr.X(x.t_mid / 60))}" cy="${f1(fr.Y(x.alpha))}" r="4" fill="${ok ? COL.blue : '#fff'}" stroke="${ok ? '#fff' : COL.blue}" stroke-width="1.3"><title>${esc(tip)}</title></circle>`;
  }
  if (!ws.length) s += `<text x="${w / 2}" y="${h / 2}" text-anchor="middle" font-size="11" fill="${COL.text2}">zu kurz für 2-min-Fenster</text>`;
  s += `<text x="${(m.l + w - m.r) / 2}" y="${h - 2}" text-anchor="middle" font-size="10" fill="${COL.text2}">Minuten</text>`;
  return a + svg(w, h, s, 'DFA alpha1 beim Gehen');
}

/** Eigener Verlauf je Strecke: Puls im gleichmäßigen Abschnitt, Erholung 1 min, α1-Median */
export function walkTrendCharts(ws, { highlight = null, h = 130 } = {}) {
  const t0 = ws[0].time, t1 = ws[ws.length - 1].time, pad = Math.max((t1 - t0) * 0.04, 6 * 3600000);
  const pts = (k, d) => ws.filter((r) => Number.isFinite(r[k])).map((r) => ({ time: r.time, v: r[k], hollow: r.rohdaten !== 1, highlight: r.id === highlight, title: `${r.datum} ${r.uhrzeit}: ${fmtTick(Math.round(r[k] * 10 ** d) / 10 ** d)}` }));
  return [
    trendChart({ title: 'Puls im gleichmäßigen Abschnitt (/min)', points: pts('gehen_puls_gleichmaessig', 0), t0: t0 - pad, t1: t1 + pad, minSpan: 10, h }),
    trendChart({ title: 'Erholung 1 min (Abfall /min) · eigene Werte vergleichen', points: pts('erholung_60s', 0), t0: t0 - pad, t1: t1 + pad, minSpan: 10, h }),
    trendChart({ title: 'DFA α1 Median', points: pts('gehen_dfa_a1_median', 2), t0: t0 - pad, t1: t1 + pad, minSpan: 0.4, h }),
  ].join('');
}

