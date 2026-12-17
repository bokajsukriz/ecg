// Numerische Grundfunktionen mit derselben Semantik wie NumPy/Pandas im Referenzskript.
export const F = (a) => (a instanceof Float64Array ? a : Float64Array.from(a));

export function sum(a) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; }
// np.mean nutzt paarweise Summation; für unsere Längen ist der Unterschied < 1e-12 relativ.
export function mean(a) { return pairwiseSum(a) / a.length; }
export function pairwiseSum(a, lo = 0, hi = a.length) {
  const n = hi - lo;
  if (n < 128) { let s = 0; for (let i = lo; i < hi; i++) s += a[i]; return s; }
  const m = lo + Math.floor(n / 2);
  return pairwiseSum(a, lo, m) + pairwiseSum(a, m, hi);
}
export function std(a, ddof = 0) {
  const m = mean(a); let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] - m) ** 2;
  return Math.sqrt(s / (a.length - ddof));
}
export function sorted(a) { return F(a).slice().sort(); }
/** np.percentile, lineare Interpolation; q in [0,100] */
export function percentileSorted(s, q) {
  const n = s.length;
  if (!n) return NaN;
  const pos = (q / 100) * (n - 1), lo = Math.floor(pos), hi = Math.min(n - 1, lo + 1), f = pos - lo;
  return s[lo] + (s[hi] - s[lo]) * f;
}
export function percentile(a, q) { return percentileSorted(sorted(a), q); }
export function median(a) {
  const s = sorted(a), n = s.length;
  if (!n) return NaN;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}
export function diff(a) { const o = new Float64Array(Math.max(0, a.length - 1)); for (let i = 1; i < a.length; i++) o[i - 1] = a[i] - a[i - 1]; return o; }
export function cumsum(a) { const o = new Float64Array(a.length); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; o[i] = s; } return o; }
export function argmax(a) { let k = 0; for (let i = 1; i < a.length; i++) if (a[i] > a[k] || (Number.isNaN(a[k]) && !Number.isNaN(a[i]))) k = i; return k; }
export function argmin(a) { let k = 0; for (let i = 1; i < a.length; i++) if (a[i] < a[k]) k = i; return k; }
export function max(a) { let m = -Infinity; for (const v of a) if (v > m) m = v; return m; }
export function min(a) { let m = Infinity; for (const v of a) if (v < m) m = v; return m; }

/** np.round: Halbe auf gerade Zahl */
export function roundHalfEven(x) {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}
/** Python int(): Richtung null */
export const pyInt = (x) => Math.trunc(x);

/** np.arange(start, stop, step) */
export function arange(start, stop, step = 1) {
  const n = Math.max(0, Math.ceil((stop - start) / step));
  const o = new Float64Array(n);
  for (let i = 0; i < n; i++) o[i] = start + i * step;
  return o;
}

/** np.interp(x, xp, fp), xp aufsteigend */
export function interp(x, xp, fp) {
  const o = new Float64Array(x.length), n = xp.length;
  let j = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    if (v <= xp[0]) { o[i] = fp[0]; continue; }
    if (v >= xp[n - 1]) { o[i] = fp[n - 1]; continue; }
    if (v < xp[j]) j = 0;
    while (j < n - 2 && xp[j + 1] <= v) j++;
    const x0 = xp[j], x1 = xp[j + 1];
    // NumPy-Formel: slope*(x - xp[j]) + fp[j]
    const slope = (fp[j + 1] - fp[j]) / (x1 - x0);
    o[i] = slope * (v - x0) + fp[j];
    if (Number.isNaN(o[i])) o[i] = fp[j];
  }
  return o;
}

/**
 * Kubischer Spline mit natürlichen Randbedingungen (zweite Ableitung an beiden Enden 0), ausgewertet an x.
 * Entspricht scipy.interpolate.CubicSpline(xp, fp, bc_type="natural")(x); xp streng aufsteigend.
 * Außerhalb von [xp[0], xp[n-1]] wird das Randpolynom fortgesetzt (wie scipy mit extrapolate=True).
 */
export function cubicSplineNatural(x, xp, fp) {
  const n = xp.length, o = new Float64Array(x.length);
  if (n === 0) return o.fill(NaN);
  if (n === 1) return o.fill(fp[0]);
  const h = new Float64Array(n - 1), sl = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) { h[i] = xp[i + 1] - xp[i]; sl[i] = (fp[i + 1] - fp[i]) / h[i]; }
  // zweite Ableitungen M (M[0] = M[n-1] = 0) aus dem tridiagonalen System, Thomas-Verfahren
  const M = new Float64Array(n);
  if (n > 2) {
    const m = n - 2, c = new Float64Array(m), d = new Float64Array(m);
    for (let k = 0; k < m; k++) {
      const i = k + 1, a = h[i - 1], b = 2 * (h[i - 1] + h[i]), cc = h[i], r = 6 * (sl[i] - sl[i - 1]);
      const den = k ? b - a * c[k - 1] : b;
      c[k] = cc / den;
      d[k] = (k ? r - a * d[k - 1] : r) / den;
    }
    M[m] = d[m - 1];
    for (let k = m - 2; k >= 0; k--) M[k + 1] = d[k] - c[k] * M[k + 2];
  }
  let j = 0;
  for (let q = 0; q < x.length; q++) {
    const v = x[q];
    if (v < xp[j]) j = 0;
    while (j < n - 2 && xp[j + 1] <= v) j++;
    const t = v - xp[j], hj = h[j];
    const b = sl[j] - hj * (2 * M[j] + M[j + 1]) / 6, c2 = M[j] / 2, d3 = (M[j + 1] - M[j]) / (6 * hj);
    o[q] = fp[j] + t * (b + t * (c2 + t * d3));
  }
  return o;
}

/** np.polyfit(x, y, 1) → [Steigung, Achsenabschnitt] (kleinste Quadrate, zentriert für Stabilität) */
export function polyfit1(x, y) {
  const n = x.length, mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { const dx = x[i] - mx; sxy += dx * (y[i] - my); sxx += dx * dx; }
  const b = sxy / sxx;
  return [b, my - b * mx];
}

/** np.gradient (Abstand 1): Mitte zentrale Differenz, Ränder einseitig */
export function gradient(a) {
  const n = a.length, o = new Float64Array(n);
  if (n < 2) return o;
  o[0] = a[1] - a[0]; o[n - 1] = a[n - 1] - a[n - 2];
  for (let i = 1; i < n - 1; i++) o[i] = (a[i + 1] - a[i - 1]) / 2;
  return o;
}

/** Fensterbereich wie pandas rolling(w, center=True, min_periods=1): [i - floor(w/2), i - floor(w/2) + w - 1] */
function windowBounds(i, w, n) {
  const lo = i - Math.floor(w / 2);
  return [Math.max(0, lo), Math.min(n - 1, lo + w - 1)];
}
/** pandas rolling(w, center=True, min_periods=1).quantile(q) (linear); q=0.5 → median */
export function rollingQuantile(a, w, q) {
  const n = a.length, o = new Float64Array(n);
  // sortiertes Fenster inkrementell pflegen
  let win = [], curLo = 0, curHi = -1;
  const ins = (v) => { let l = 0, h = win.length; while (l < h) { const m = (l + h) >> 1; if (win[m] < v) l = m + 1; else h = m; } win.splice(l, 0, v); };
  const del = (v) => { let l = 0, h = win.length; while (l < h) { const m = (l + h) >> 1; if (win[m] < v) l = m + 1; else h = m; } win.splice(l, 1); };
  for (let i = 0; i < n; i++) {
    const [lo, hi] = windowBounds(i, w, n);
    while (curHi < hi) ins(a[++curHi]);
    while (curLo < lo) del(a[curLo++]);
    const m = win.length, pos = q * (m - 1), k = Math.floor(pos), f = pos - k;
    o[i] = f === 0 ? win[k] : win[k] + (win[Math.min(m - 1, k + 1)] - win[k]) * f;
  }
  return o;
}
export const rollingMedian = (a, w) => rollingQuantile(a, w, 0.5);

/** scipy.ndimage.uniform_filter1d(a, size, mode="nearest") */
export function uniformFilterNearest(a, size) {
  const n = a.length, o = new Float64Array(n), h = Math.floor(size / 2);
  const at = (i) => a[i < 0 ? 0 : i >= n ? n - 1 : i];
  let s = 0;
  for (let k = -h; k < -h + size; k++) s += at(k);
  o[0] = s / size;
  for (let i = 1; i < n; i++) { s += at(i - h + size - 1) - at(i - h - 1); o[i] = s / size; }
  return o;
}

/** np.corrcoef(a, b)[0, 1] */
export function corrcoef(a, b) {
  const ma = mean(a), mb = mean(b); let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; }
  return sab / Math.sqrt(saa * sbb);
}

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
