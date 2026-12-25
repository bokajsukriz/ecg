// Darstellung des Live-Dashboards als SVG-Text (ohne Inline-Stile wegen der strengen CSP: Farben über CSS-Klassen).
const fmtTick = (v) => (Math.abs(v) >= 100 || Number.isInteger(v) ? String(Math.round(v)) : v.toFixed(Math.abs(v) < 10 ? 2 : 1).replace('.', ','));

export function niceTicks(lo, hi, n = 4) {
  const span = hi - lo || 1, raw = span / n, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  const step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p, out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v / step) * step);
  return out;
}

/**
 * Verlaufsdiagramm. pts = [[T, Wert|null]], x-Achse von T0 bis T1 (Sekunden, rechts = jetzt).
 * opts: { thr (Schwellenlinie), w, h, span (kleinste Spanne der y-Achse, damit kleine Schwankungen nicht wie große aussehen) }
 */
export function lineChartSvg(pts, T0, T1, { thr = null, w = 320, h = 200, span: minSpan = 0 } = {}) {
  const L = 30, R = 6, Tp = 8, B = 20, pw = w - L - R, ph = h - Tp - B;
  const val = pts.filter((p) => p[1] != null && p[0] >= T0);
  const X = (t) => L + ((t - T0) / (T1 - T0)) * pw;
  let body = '';
  if (val.length) {
    let lo = Math.min(...val.map((p) => p[1])), hi = Math.max(...val.map((p) => p[1]));
    if (thr != null) { lo = Math.min(lo, thr); hi = Math.max(hi, thr); }
    if (hi - lo < minSpan) { const m = (hi + lo) / 2; lo = m - minSpan / 2; hi = m + minSpan / 2; }
    const pad = (hi - lo || Math.abs(hi) * 0.1 || 1) * 0.12; lo -= pad; hi += pad;
    const Y = (v) => Tp + ph - ((v - lo) / (hi - lo)) * ph;
    for (const v of niceTicks(lo, hi, 3)) body += `<line class="lc-grid" x1="${L}" x2="${w - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="lc-txt" x="${L - 5}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end">${fmtTick(v)}</text>`;
    if (thr != null) body += `<line class="lc-thr" x1="${L}" x2="${w - R}" y1="${Y(thr).toFixed(1)}" y2="${Y(thr).toFixed(1)}"/><text class="lc-thr-t" x="${w - R - 2}" y="${(Y(thr) - 3).toFixed(1)}" text-anchor="end">${fmtTick(thr)}</text>`;
    let d = '', pen = false, lastP = null;
    for (const [t, v] of pts) {
      if (t < T0) continue;
      if (v == null) { pen = false; continue; }
      d += `${pen ? 'L' : 'M'}${X(t).toFixed(1)},${Y(v).toFixed(1)}`; pen = true; lastP = [t, v];
    }
    body += `<path class="lc-line" d="${d}" fill="none"/>`;
    if (lastP) body += `<circle class="lc-dot" cx="${X(lastP[0]).toFixed(1)}" cy="${Y(lastP[1]).toFixed(1)}" r="5"/>`;
  } else body += `<text class="lc-txt" x="${w / 2}" y="${h / 2}" text-anchor="middle">noch keine Werte</text>`;
  const span = T1 - T0, stepOpts = [30, 60, 120, 300, 600, 900], step = stepOpts.find((s) => span / s <= 4) || 900;
  for (let k = 0; k * step <= span; k++) {
    const back = k * step, x = X(T1 - back);
    body += `<text class="lc-txt" x="${x.toFixed(1)}" y="${h - 6}" text-anchor="${k === 0 ? 'end' : 'middle'}">${k === 0 ? 'jetzt' : '−' + (back < 120 ? back + ' s' : back / 60 + ' min')}</text>`;
  }
  return `<svg class="lc" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Verlauf">${body}</svg>`;
}

/** Roh-EKG der letzten Sekunden (mV), peaks = Indizes der R-Zacken */
export function ecgSvg(sig, peaks, { w = 320, h = 200, sec = 8 } = {}) {
  const L = 34, R = 8, Tp = 8, B = 16, pw = w - L - R, ph = h - Tp - B, ymin = -1.5, ymax = 2.5;
  const X = (i) => L + (i / (sig.length - 1)) * pw, Y = (mv) => Tp + ph - ((Math.max(ymin, Math.min(ymax, mv)) - ymin) / (ymax - ymin)) * ph;
  let g = '';
  for (let s = 0; s <= sec; s++) g += `<line class="lc-ecg-g" x1="${(L + (s / sec) * pw).toFixed(1)}" x2="${(L + (s / sec) * pw).toFixed(1)}" y1="${Tp}" y2="${Tp + ph}"/>`;
  for (let mv = ymin; mv <= ymax + 1e-9; mv += 0.5) g += `<line class="lc-ecg-g" x1="${L}" x2="${w - R}" y1="${Y(mv).toFixed(1)}" y2="${Y(mv).toFixed(1)}"/>` + (Number.isInteger(mv * 1) || mv % 1 === 0 ? `<text class="lc-txt" x="${L - 4}" y="${(Y(mv) + 3.5).toFixed(1)}" text-anchor="end">${mv.toFixed(0)}</text>` : '');
  let d = '', pen = false;
  for (let i = 0; i < sig.length; i += 1) {
    const v = sig[i]; if (!Number.isFinite(v)) { pen = false; continue; }
    d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`; pen = true;
  }
  const dots = peaks.map((i) => `<circle class="lc-peak" cx="${X(i).toFixed(1)}" cy="${(Tp + 4).toFixed(1)}" r="2.5"/>`).join('');
  return `<svg class="lc" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Roh-EKG, letzte ${sec} Sekunden">${g}<path class="lc-ecg" d="${d}" fill="none"/>${dots}<text class="lc-txt" x="${w - R}" y="${h - 3}" text-anchor="end">mV · ${sec} s</text></svg>`;
}

/** Roh-EKG als schlichte Linie für die kleine Kachel */
export function ecgLineSvg(sig, { w = 320, h = 70 } = {}) {
  let d = '', pen = false;
  for (let i = 0; i < sig.length; i++) {
    const v = sig[i]; if (!Number.isFinite(v)) { pen = false; continue; }
    d += `${pen ? 'L' : 'M'}${((i / (sig.length - 1)) * w).toFixed(1)},${(h - 4 - ((Math.max(-1, Math.min(2, v)) + 1) / 3) * (h - 8)).toFixed(1)}`; pen = true;
  }
  return `<svg class="lc" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Roh-EKG">${d ? `<path class="lc-line thin" d="${d}" fill="none"/>` : ''}</svg>`;
}

/** Kacheln: Kennung des Werts, Beschriftung, Einheit; Farben je Messwert über die Klasse m-… (style.css) */
export const LIVE_TILES = { hr: ['hr', 'Puls', '/min'], rmssd: ['rm', 'RMSSD', 'ms'], alpha: ['al', 'α1', ''], si: ['si', 'Stress', ''], ecg: ['ecg', 'EKG', ''] };
/** Zeiträume der großen Kurve: Antippen der großen Kachel schaltet weiter */
export const RANGES = [[300, 'letzte 5 min'], [900, 'letzte 15 min'], [1800, 'alles']];

/**
 * Kacheln eines Live-Bildes. p = Präfix der Element-Kennungen ('lv-' im Reiter „Live“, 'ms-' in der laufenden Messung), cfg aus dashConfig.
 * Eine Kachel ist groß (Klasse big) und zeigt ihre Kurve, Antippen einer kleinen macht diese groß. Das Markup steht fest,
 * gefüllt wird es in app.js: Beim Neuzeichnen im Sekundentakt ginge sonst ein Antippen verloren.
 */
export function dashHtml(p, cfg) {
  const small = cfg.tiles.filter((k) => k !== 'ecg').length - 1 + (cfg.time ? 1 : 0);
  return `<div class="mts c${small}" id="${p}tiles" data-p="${p}">${cfg.tiles.map((k) => {
    const [id, label, unit] = LIVE_TILES[k];
    return `<button type="button" class="mt m-${k}" data-c="${k}"><span class="mt-k">${label}</span><span class="mt-r"></span>${k === 'ecg' ? '' : `<span class="mt-v"><b id="${p}${id}">–</b>${unit ? ` <span>${unit}</span>` : ''}</span>`}<span class="mt-n"></span><span class="mt-c"></span></button>`;
  }).join('')}</div>`;
}
