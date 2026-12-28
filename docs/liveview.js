// Darstellung des Live-Dashboards als SVG-Text (ohne Inline-Stile wegen der strengen CSP: Farben über CSS-Klassen).
const fmtTick = (v) => (Math.abs(v) >= 100 || Number.isInteger(v) ? String(Math.round(v)) : v.toFixed(Math.abs(v) < 10 ? 2 : 1).replace('.', ','));

export function niceTicks(lo, hi, n = 4) {
  const span = hi - lo || 1, raw = span / n, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  const step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p, out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v / step) * step);
  return out;
}

/**
 * Verlaufsdiagramm. pts = [[T, Wert|null, unsicher?]] (unsichere Abschnitte grau), x-Achse von T0 bis T1 (Sekunden, rechts = jetzt).
 * opts: { thr (Schwellenlinie), thin (zweite, dünne Linie im Format von pts), w, h, axis (Zeitachse beschriften), span (kleinste Spanne der y-Achse, damit kleine Schwankungen nicht wie große aussehen) }
 */
export function lineChartSvg(pts, T0, T1, { thr = null, thin = null, w = 320, h = 200, axis = true, span: minSpan = 0 } = {}) {
  const L = 30, R = 6, Tp = 8, B = axis ? 20 : 8, pw = w - L - R, ph = h - Tp - B;
  const val = [...pts, ...(thin || [])].filter((p) => p[1] != null && p[0] >= T0);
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
    if (thin) {
      let q = '', on = false;
      for (const [t, v] of thin) { if (t < T0) continue; if (v == null) { on = false; continue; } q += `${on ? 'L' : 'M'}${X(t).toFixed(1)},${Y(v).toFixed(1)}`; on = true; }
      if (q) body += `<path class="lc-thin" d="${q}" fill="none"/>`;
    }
    let d = '', off = '', pen = false, lastP = null;
    for (const [t, v, bad] of pts) {
      if (t < T0) continue;
      if (v == null) { pen = false; continue; }
      const at = `${X(t).toFixed(1)},${Y(v).toFixed(1)}`;
      if (bad) { off += pen ? `M${pen}L${at}` : `M${at}h.1`; d += `M${at}`; } else d += `${pen ? 'L' : 'M'}${at}`;
      pen = at; lastP = [t, v, bad];
    }
    if (off) body += `<path class="lc-line off" d="${off}" fill="none"/>`;
    body += `<path class="lc-line" d="${d}" fill="none"/>`;
    if (lastP) body += `<circle class="lc-dot${lastP[2] ? ' off' : ''}" cx="${X(lastP[0]).toFixed(1)}" cy="${Y(lastP[1]).toFixed(1)}" r="5"/>`;
  } else body += `<text class="lc-txt" x="${w / 2}" y="${h / 2}" text-anchor="middle">noch keine Werte</text>`;
  const span = T1 - T0, stepOpts = [30, 60, 120, 300, 600, 900, 1800, 3600], step = stepOpts.find((s) => span / s <= 4) || 7200;
  for (let k = 0; axis && k * step <= span; k++) {
    const back = k * step, x = X(T1 - back);
    body += `<text class="lc-txt" x="${x.toFixed(1)}" y="${h - 6}" text-anchor="${k === 0 ? 'end' : 'middle'}">${k === 0 ? 'jetzt' : '−' + (back < 120 ? back + ' s' : back / 60 + ' min')}</text>`;
  }
  return `<svg class="lc" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Verlauf">${body}</svg>`;
}

/**
 * RMSSD-Punkte [T, letzte 60 s, unsicher?, Sitzung, unsicher?] → zwei Linien: kräftig die Sitzung (endet bei der großen Zahl), dünn die letzten 60 s
 */
export const rmssdLines = (pts) => ({ pts: pts.map(([t, , , v = null, bad]) => [t, v, bad]), thin: pts.map(([t, v]) => [t, v]) });

/** Lange Verläufe ausdünnen: höchstens etwa max Punkte, je Abschnitt das Mittel; Lücken (null) bleiben erhalten */
export function thinPts(pts, max) {
  const n = Math.ceil(pts.length / max); if (n <= 1) return pts;
  const out = []; let run = [];
  const flush = () => { if (run.length) out.push([run.at(-1)[0], run.reduce((a, p) => a + p[1], 0) / run.length]); run = []; };
  for (const p of pts) { if (p[1] == null) { flush(); out.push(p); } else if (run.push(p) >= n) flush(); }
  flush();
  return out;
}

/** Kacheln: Kennung des Werts, Beschriftung, Einheit; Farben je Messwert über die Klasse m-… (style.css) */
export const LIVE_TILES = { hr: ['hr', 'Puls', '/min'], rmssd: ['rm', 'RMSSD', 'ms'], alpha: ['al', 'α1', ''], si: ['si', 'Stress', ''] };
/** Zeiträume der Kurven: Antippen der großen Kachel (Reiter „Live“: jeder Kachel) schaltet weiter */
export const RANGES = [[300, 'Kurve: 5 min'], [900, 'Kurve: 15 min'], [1800, 'Kurve: alles']];

/**
 * Kacheln eines Live-Bildes. p = Präfix der Element-Kennungen ('lv-' im Reiter „Live“, 'ms-' in der laufenden Messung), cfg aus dashConfig.
 * cfg.all (Reiter „Live“): alle Kacheln untereinander, jede mit ihrer Kurve. Sonst ist eine Kachel groß (Klasse big) und
 * zeigt ihre Kurve, Antippen einer kleinen macht diese groß. Das Markup steht fest,
 * gefüllt wird es in app.js: Beim Neuzeichnen im Sekundentakt ginge sonst ein Antippen verloren.
 */
export function dashHtml(p, cfg) {
  const small = cfg.tiles.length - 1 + (cfg.time ? 1 : 0);
  return `<div class="mts ${cfg.all ? 'all' : `c${small}`}" id="${p}tiles" data-p="${p}">${cfg.tiles.map((k) => {
    const [id, label, unit] = LIVE_TILES[k];
    return `<button type="button" class="mt m-${k}" data-c="${k}"><span class="mt-k">${label}</span><span class="mt-r"></span><span class="mt-v"><b id="${p}${id}">–</b>${unit ? ` <span>${unit}</span>` : ''}</span><span class="mt-n"></span>${k === 'rmssd' ? '<span class="mt-s"></span>' : ''}<span class="mt-c"></span></button>`;
  }).join('')}</div>`;
}
