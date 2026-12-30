// EKG-Streifen auf Millimeterraster als SVG (ohne Inline-Stile wegen der CSP): 25 mm/s und 10 mm/mV, alle Maße in „mm“ des Rasters.
import { fmtDur, esc } from './analysis/format.js';

const f2 = (v) => v.toFixed(2);
/** Kennzeichen über einem Schlag: gefülltes Dreieck = früh und breiter, offenes = früh, Kreis = Form unklar; X (gestört) ohne */
const mark = (x, y, c) => (c === 'V' || c === 'S' ? `<path class="eg-${c}" d="M${f2(x - 1.3)},${f2(y)}h2.6l-1.3,2.2z"/>` : c === 'U' ? `<circle class="eg-U" cx="${f2(x)}" cy="${f2(y + 1)}" r="0.9"/>` : '');

/** Höhenbereich (mm über und unter der Nulllinie) für ein Signal in µV; mind. 1 mV hoch, höchstens 4,5 cm gesamt */
export function mmRange(v) {
  const s = Float64Array.from(v.filter((x) => x != null && Number.isFinite(x))).sort(); if (!s.length) return [10, 10];
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))] / 100, up = Math.min(28, Math.max(8, Math.ceil(q(0.999)) + 4)), dn = Math.min(17, Math.max(6, Math.ceil(-q(0.001)) + 2));
  return [up, dn];
}
/**
 * snip: { fs, v (µV | null), t0 (s), marks }. sec: gezeigte Länge, from: Beginn im Ausschnitt (s); range: [oben, unten] in mm; grid1: 1-mm-Linien.
 * felt: Stelle (s im Ausschnitt), an der etwas gespürt wurde; print: feste Größe in echten Millimetern.
 */
export function ekgStrip({ snip, from = 0, sec = 6, range = null, grid1 = false, felt = null, label = '', print = false }) {
  const { fs, v } = snip, [up, dn] = range || mmRange(v), W = sec * 25, H = up + dn, X = (k) => (k / fs - from) * 25, Y = (u) => Math.max(0.3, Math.min(H - 0.3, up - u / 100));
  let g5 = '', g1 = '', d = '', pen = false, gap = '';
  for (let x = 0; x <= W; x += 5) g5 += `M${x},0V${H}`;
  for (let y = up % 5; y <= H; y += 5) g5 += `M0,${f2(y)}H${W}`;
  if (grid1) { for (let x = 1; x < W; x++) if (x % 5) g1 += `M${x},0V${H}`; for (let y = up % 1; y <= H; y++) if ((y - up) % 5) g1 += `M0,${f2(y)}H${W}`; }
  const k0 = Math.max(0, Math.floor(from * fs)), k1 = Math.min(v.length, Math.ceil((from + sec) * fs) + 1); let g0 = null;
  const closeGap = (k) => { if (g0 != null && k - g0 > 3) gap += `<rect class="eg-gap" x="${f2(X(g0))}" y="0" width="${f2(Math.min(W, X(k)) - X(g0))}" height="${H}"/>`; g0 = null; };
  for (let k = k0; k < k1; k++) { const u = v[k]; if (u == null || !Number.isFinite(u)) { pen = false; g0 ??= k; continue; } closeGap(k); d += `${pen ? 'L' : 'M'}${f2(X(k))},${f2(Y(u))}`; pen = true; }
  closeGap(k1);
  const ms = (snip.marks || []).filter(([k]) => k >= k0 && k < k1).map(([k, c]) => mark(X(k), 0.6, c)).join('');
  const fl = felt != null && felt >= from && felt <= from + sec ? `<path class="eg-felt" d="M${f2((felt - from) * 25)},0V${H}"/>` : '';
  let ticks = ''; for (let s = Math.ceil(snip.t0 + from - 1e-6); s < snip.t0 + from + sec - 0.4; s++) if (s % 2 === 0) ticks += `<text class="eg-t" x="${f2((s - snip.t0 - from) * 25 + 0.5)}" y="${H - 0.8}">${fmtDur(s)}</text>`;
  return `<svg class="eg" viewBox="0 0 ${W} ${H}"${print ? ` width="${W}mm" height="${H}mm"` : ''} role="img" aria-label="${esc(`EKG ${label}`.trim())}">${gap}${g1 ? `<path class="eg-g1" d="${g1}"/>` : ''}<path class="eg-g5" d="${g5}"/>${fl}<path class="eg-l" d="${d}"/>${ms}${ticks}</svg>`;
}

/** Zeitleiste der ganzen Aufnahme: Puls, darunter Zeilen für auffällige Stellen, Störungen und Gespürtes */
export const LANES = { extra: 0, paar: 0, serie: 0, bigeminus: 0, trigeminus: 0, pause: 1, auslasser: 1, unregelmaessig: 1, form: 1 };
export function ekgTimeline(a, w = 340) {
  const E = a.ekg, L = 30, R = 6, h = 92, pw = w - L - R, X = (t) => L + Math.max(0, Math.min(1, t / E.dur)) * pw, { t, hr } = a.plot.hr, v = hr.filter((x) => x != null);
  // gleitendes Mittel über 5 Schläge: Extraschläge haben eigene Marken und sollen die Pulslinie nicht zerhacken
  const m5 = hr.map((x, i) => { if (x == null) return null; const s = hr.slice(Math.max(0, i - 2), i + 3).filter((y) => y != null); return s.length / s.reduce((a, y) => a + 1 / y, 0); }), s = m5.filter((x) => x != null);
  const lo = s.length ? Math.floor((Math.min(...s) - 4) / 10) * 10 : 50, hi = s.length ? Math.ceil((Math.max(...s) + 4) / 10) * 10 : 100, Y = (x) => 8 + (1 - (x - lo) / (hi - lo || 1)) * (h - 16), step = Math.max(1, Math.floor(m5.length / (2 * pw)));
  let d = '', pen = false; m5.forEach((x, i) => { if (x == null) { pen = false; return; } if (i % step) return; d += `${pen ? 'L' : 'M'}${X(t[i]).toFixed(1)},${Y(x).toFixed(1)}`; pen = true; });
  const row = (n) => h + 6 + n * 16, bar = (x0, x1, n, cls) => `<rect class="${cls}" x="${X(x0).toFixed(1)}" y="${row(n)}" width="${Math.max(2, X(x1) - X(x0)).toFixed(1)}" height="11" rx="1.5"/>`;
  const ev = E.events.filter((e) => e.type in LANES).map((e) => bar(e.t0, e.t1, LANES[e.type], LANES[e.type] ? 'et-o' : e.wide ? 'et-V' : 'et-S')).join('');
  const bad = E.mask.map((m) => bar(m.a, m.b, 2, 'et-x')).join(''), fl = E.felt.map((m) => `<circle class="et-f" cx="${X(m.t).toFixed(1)}" cy="${row(3) + 5.5}" r="4.5"/>`).join('');
  const H = row(4) + 14, minute = [15, 30, 60, 120, 300, 600].find((x) => E.dur / x <= 5) || 900; let ax = '';
  for (let x = 0; x <= E.dur; x += minute) ax += `<path class="et-g" d="M${X(x).toFixed(1)},6V${row(4)}"/><text class="et-t" x="${X(x).toFixed(1)}" y="${H - 2}" text-anchor="${x ? 'middle' : 'start'}">${fmtDur(x)}</text>`;
  return `<svg class="et" id="ekg-line" viewBox="0 0 ${w} ${H}" data-dur="${E.dur}" data-l="${L / w}" data-r="${(w - R) / w}" role="img" aria-label="Puls und auffällige Stellen im Verlauf">${ax}<text class="et-t" x="${L - 4}" y="${Y(hi) + 8}" text-anchor="end">${hi}</text><text class="et-t" x="${L - 4}" y="${Y(lo)}" text-anchor="end">${lo}</text>${v.length ? `<path class="et-l" d="${d}"/>` : ''}
    ${[0, 1, 2, 3].map((n) => `<text class="et-t" x="${L - 4}" y="${row(n) + 9.5}" text-anchor="end">${n + 1}</text><path class="et-g" d="M${L},${row(n) + 5.5}H${w - R}"/>`).join('')}${ev}${bad}${fl}</svg>`;
}
