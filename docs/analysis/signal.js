// Signalverarbeitung mit derselben Semantik wie scipy.signal (butter, sosfiltfilt/filtfilt, welch,
// coherence, detrend, find_peaks), soweit sie im Referenzskript benutzt wird.
import { F, mean } from './num.js';

// ---------------------------------------------------------------- komplexe Zahlen (für den Filterentwurf)
const C = (re, im = 0) => ({ re, im });
const cadd = (a, b) => C(a.re + b.re, a.im + b.im);
const csub = (a, b) => C(a.re - b.re, a.im - b.im);
const cmul = (a, b) => C(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const cdiv = (a, b) => { const d = b.re * b.re + b.im * b.im; return C((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d); };
const csqrt = (a) => { const r = Math.hypot(a.re, a.im); const re = Math.sqrt((r + a.re) / 2); const im = Math.sign(a.im || 1) * Math.sqrt(Math.max(0, (r - a.re) / 2)); return C(re, a.im === 0 && a.re >= 0 ? 0 : im); };
const cprod = (arr) => arr.reduce((acc, z) => cmul(acc, z), C(1));

/**
 * scipy.signal.butter(N, Wn, btype) → Zweite-Ordnung-Abschnitte (sos). Wn normiert auf Nyquist (0..1).
 * btype: 'low' | 'high' | 'band'.
 */
export function butterSos(N, Wn, btype) {
  // analoger Prototyp (buttap)
  let p = [];
  for (let m = -N + 1; m < N; m += 2) { const th = Math.PI * m / (2 * N); p.push(C(-Math.cos(th), -Math.sin(th))); }
  let z = [], k = 1;
  const fs = 2, warp = (w) => 2 * fs * Math.tan(Math.PI * w / fs);
  if (btype === 'low') {
    const wo = warp(Wn);
    p = p.map((x) => C(x.re * wo, x.im * wo)); k = k * wo ** N;
  } else if (btype === 'high') {
    const wo = warp(Wn);
    k = k * (1 / cprod(p.map((x) => C(-x.re, -x.im))).re);
    p = p.map((x) => cdiv(C(wo), x));
    z = Array.from({ length: N }, () => C(0));
  } else if (btype === 'band') {
    const wl = warp(Wn[0]), wh = warp(Wn[1]), bw = wh - wl, wo = Math.sqrt(wl * wh);
    const pl = p.map((x) => C(x.re * bw / 2, x.im * bw / 2));
    const out = [];
    for (const x of pl) { const r = csqrt(csub(cmul(x, x), C(wo * wo))); out.push(cadd(x, r)); }
    for (const x of pl) { const r = csqrt(csub(cmul(x, x), C(wo * wo))); out.push(csub(x, r)); }
    p = out; z = Array.from({ length: N }, () => C(0)); k = k * bw ** N;
  } else throw new Error('btype');
  // bilineare Transformation
  const fs2 = 2 * fs;
  const zz = z.map((x) => cdiv(cadd(C(fs2), x), csub(C(fs2), x)));
  const pz = p.map((x) => cdiv(cadd(C(fs2), x), csub(C(fs2), x)));
  while (zz.length < pz.length) zz.push(C(-1));
  k = k * cdiv(cprod(z.map((x) => csub(C(fs2), x))), cprod(p.map((x) => csub(C(fs2), x)))).re;
  return zpkToSos(zz, pz, k);
}

function pairUp(roots) {
  // konjugiert komplexe Paare zusammen, reelle Wurzeln paarweise
  const cplx = roots.filter((r) => r.im > 1e-12), real = roots.filter((r) => Math.abs(r.im) <= 1e-12).map((r) => r.re);
  const polys = cplx.map((r) => [1, -2 * r.re, r.re * r.re + r.im * r.im]);
  for (let i = 0; i < real.length; i += 2) {
    if (i + 1 < real.length) polys.push([1, -(real[i] + real[i + 1]), real[i] * real[i + 1]]);
    else polys.push([1, -real[i], 0]);
  }
  return polys;
}
function zpkToSos(z, p, k) {
  const pp = pairUp(p), zp = pairUp(z);
  const n = Math.max(pp.length, zp.length);
  while (pp.length < n) pp.push([1, 0, 0]);
  while (zp.length < n) zp.push([1, 0, 0]);
  // Abschnitte mit nur einer Polstelle ans Ende (wie scipy: dort b2 = a2 = 0)
  const idx = [...Array(n).keys()].sort((a, b) => (pp[a][2] === 0) - (pp[b][2] === 0));
  return idx.map((i, j) => [...zp[i].map((v) => (j === 0 ? v * k : v)), ...pp[i]]);
}

/** lfilter_zi für einen Abschnitt (a0 = 1) */
function sectionZi(s) {
  const [b0, b1, b2, , a1, a2] = s;
  const B0 = b1 - a1 * b0, B1 = b2 - a2 * b0;
  const z0 = (B0 + B1) / (1 + a1 + a2);
  return [z0, B1 - a2 * z0];
}
/** scipy.signal.sosfilt_zi */
export function sosfiltZi(sos) {
  let scale = 1;
  return sos.map((s) => {
    const zi = sectionZi(s).map((v) => v * scale);
    scale *= (s[0] + s[1] + s[2]) / (s[3] + s[4] + s[5]);
    return zi;
  });
}
/** sosfilt mit Anfangszustand (Direktform II transponiert), arbeitet in place */
function sosfiltInPlace(sos, x, zi) {
  for (let s = 0; s < sos.length; s++) {
    const [b0, b1, b2, , a1, a2] = sos[s];
    let z0 = zi[s][0], z1 = zi[s][1];
    for (let i = 0; i < x.length; i++) {
      const xi = x[i], y = b0 * xi + z0;
      z0 = b1 * xi - a1 * y + z1;
      z1 = b2 * xi - a2 * y;
      x[i] = y;
    }
  }
  return x;
}
/** padlen wie scipy.signal.sosfiltfilt (entspricht hier auch filtfilt mit b, a) */
export function sosPadlen(sos) {
  const zb = sos.filter((s) => s[2] === 0).length, za = sos.filter((s) => s[5] === 0).length;
  return 3 * (2 * sos.length + 1 - Math.min(zb, za));
}
/** scipy.signal.sosfiltfilt(sos, x) mit padtype='odd' */
export function sosfiltfilt(sos, xin, padlen = sosPadlen(sos)) {
  const x = F(xin), n = x.length;
  if (n <= padlen) throw new Error(`Signal zu kurz für den Filter (${n} ≤ ${padlen})`);
  const ext = new Float64Array(n + 2 * padlen);
  for (let i = 0; i < padlen; i++) ext[i] = 2 * x[0] - x[padlen - i];
  ext.set(x, padlen);
  for (let i = 0; i < padlen; i++) ext[padlen + n + i] = 2 * x[n - 1] - x[n - 2 - i];
  const zi = sosfiltZi(sos);
  sosfiltInPlace(sos, ext, zi.map((z) => z.map((v) => v * ext[0])));
  ext.reverse();
  sosfiltInPlace(sos, ext, zi.map((z) => z.map((v) => v * ext[0])));
  ext.reverse();
  return ext.slice(padlen, padlen + n);
}
/** filtfilt für FIR b mit a = [a0] (Netzbrummfilter von NeuroKit2), padlen = 3*max(len(a), len(b)) */
export function filtfiltMovingAverage(bLen, x) {
  // b = ones(bLen), a = [bLen] → gleitender Mittelwert; als Kaskade von Abschnitten nur für bLen ≤ 3
  if (bLen === 2) return sosfiltfilt([[0.5, 0.5, 0, 1, 0, 0]], x, 3 * 2);
  if (bLen === 3) return sosfiltfilt([[1 / 3, 1 / 3, 1 / 3, 1, 0, 0]], x, 3 * 3);
  throw new Error('Netzfilter: nicht unterstützte Länge ' + bLen);
}

// ---------------------------------------------------------------- Trend und Spektren
/** scipy.signal.detrend(x) (linear über die ganze Reihe) */
export function detrendLinear(xin) {
  const x = F(xin), n = x.length;
  const mx = (n - 1) / 2, my = mean(x);
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (i - mx) * (x[i] - my); sxx += (i - mx) ** 2; }
  const b = sxx ? sxy / sxx : 0, a = my - b * mx;
  return x.map((v, i) => v - (a + b * i));
}

const winCache = new Map();
/** periodisches Hann-Fenster (scipy get_window('hann', N)) */
function hann(N) {
  if (!winCache.has(N)) winCache.set(N, Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)));
  return winCache.get(N);
}
const dftCache = new Map();
function dftTables(N) {
  if (!dftCache.has(N)) {
    const c = new Float64Array(N), s = new Float64Array(N);
    for (let i = 0; i < N; i++) { c[i] = Math.cos(2 * Math.PI * i / N); s[i] = Math.sin(2 * Math.PI * i / N); }
    dftCache.set(N, { c, s });
  }
  return dftCache.get(N);
}
/** Einseitige DFT der Länge N (Bins 0..floor(N/2)); direkte Summation, N ≤ 512 */
function rdft(x) {
  const N = x.length, M = Math.floor(N / 2) + 1, re = new Float64Array(M), im = new Float64Array(M), { c, s } = dftTables(N);
  if ((N & (N - 1)) === 0 && N >= 8) return rfftRadix2(x);
  for (let k = 0; k < M; k++) {
    let a = 0, b = 0, idx = 0;
    for (let n = 0; n < N; n++) { a += x[n] * c[idx]; b -= x[n] * s[idx]; idx += k; if (idx >= N) idx -= N; }
    re[k] = a; im[k] = b;
  }
  return { re, im };
}
function rfftRadix2(x) {
  const N = x.length, re = Float64Array.from(x), im = new Float64Array(N);
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const ang = -2 * Math.PI / len;
    for (let i = 0; i < N; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k), wi = Math.sin(ang * k);
        const ar = re[i + k + len / 2], ai = im[i + k + len / 2];
        const tr = ar * wr - ai * wi, ti = ar * wi + ai * wr;
        re[i + k + len / 2] = re[i + k] - tr; im[i + k + len / 2] = im[i + k] - ti;
        re[i + k] += tr; im[i + k] += ti;
      }
    }
  }
  const M = N / 2 + 1;
  return { re: re.slice(0, M), im: im.slice(0, M) };
}

function segmentsSpectra(x, y, fs, nperseg, noverlap) {
  const step = nperseg - noverlap, nseg = Math.floor((x.length - noverlap) / step);
  const w = hann(nperseg), M = Math.floor(nperseg / 2) + 1;
  let wsum2 = 0; for (const v of w) wsum2 += v * v;
  const scale = 1 / (fs * wsum2);
  const pxx = new Float64Array(M), pyy = new Float64Array(M), pxyRe = new Float64Array(M), pxyIm = new Float64Array(M);
  const seg = new Float64Array(nperseg);
  const spec = (src, off) => {
    let m = 0; for (let i = 0; i < nperseg; i++) m += src[off + i];
    m /= nperseg;
    for (let i = 0; i < nperseg; i++) seg[i] = (src[off + i] - m) * w[i];
    return rdft(seg);
  };
  for (let s = 0; s < nseg; s++) {
    const off = s * step, X = spec(x, off), Y = y ? spec(y, off) : X;
    for (let k = 0; k < M; k++) {
      pxx[k] += X.re[k] ** 2 + X.im[k] ** 2;
      if (y) {
        pyy[k] += Y.re[k] ** 2 + Y.im[k] ** 2;
        // conj(X) * Y
        pxyRe[k] += X.re[k] * Y.re[k] + X.im[k] * Y.im[k];
        pxyIm[k] += X.re[k] * Y.im[k] - X.im[k] * Y.re[k];
      }
    }
  }
  const f = Float64Array.from({ length: M }, (_, k) => k * fs / nperseg);
  const fin = (a) => {
    for (let k = 0; k < M; k++) {
      a[k] = a[k] * scale / nseg;
      if (k > 0 && !(nperseg % 2 === 0 && k === M - 1)) a[k] *= 2;
    }
    return a;
  };
  return { f, nseg, pxx: fin(pxx), pyy: y ? fin(pyy) : null, pxyRe: y ? fin(pxyRe) : null, pxyIm: y ? fin(pxyIm) : null };
}

/** scipy.signal.welch(x, fs, nperseg, noverlap) mit Standardeinstellungen (Hann, constant detrend, density) */
export function welch(xin, fs, nperseg, noverlap = Math.floor(nperseg / 2)) {
  const x = F(xin);
  if (nperseg > x.length) nperseg = x.length;
  const r = segmentsSpectra(x, null, fs, nperseg, noverlap);
  return { f: r.f, p: r.pxx };
}

/** scipy.signal.coherence(x, y, fs, nperseg) (noverlap = nperseg // 2) */
export function coherence(xin, yin, fs, nperseg) {
  const x = F(xin), y = F(yin);
  if (nperseg > x.length) nperseg = x.length;
  const r = segmentsSpectra(x, y, fs, nperseg, Math.floor(nperseg / 2));
  const c = new Float64Array(r.f.length);
  for (let k = 0; k < c.length; k++) c[k] = (r.pxyRe[k] ** 2 + r.pxyIm[k] ** 2) / (r.pxx[k] * r.pyy[k]);
  return { f: r.f, c, nseg: r.nseg };
}

// ---------------------------------------------------------------- Gipfelsuche
/** scipy.signal._peak_finding_utils._local_maxima_1d */
function localMaxima(x) {
  const out = [];
  let i = 1;
  const iMax = x.length - 1;
  while (i < iMax) {
    if (x[i - 1] < x[i]) {
      let ahead = i + 1;
      while (ahead < iMax && x[ahead] === x[i]) ahead++;
      if (x[ahead] < x[i]) {
        out.push(Math.floor((i + ahead - 1) / 2));
        i = ahead;
      }
    }
    i++;
  }
  return out;
}
/** Prominenzen wie scipy.signal.peak_prominences (ohne wlen) */
export function prominences(x, peaks) {
  return peaks.map((pk) => {
    let leftMin = x[pk], rightMin = x[pk];
    for (let i = pk; i >= 0 && x[i] <= x[pk]; i--) if (x[i] < leftMin) leftMin = x[i];
    for (let i = pk; i < x.length && x[i] <= x[pk]; i++) if (x[i] < rightMin) rightMin = x[i];
    return x[pk] - Math.max(leftMin, rightMin);
  });
}
/**
 * scipy.signal.find_peaks(x, distance=?, prominence=?) – Reihenfolge wie dort: erst Abstand, dann Prominenz.
 * prominence: Mindestwert oder null (= alle, aber Prominenzen berechnen).
 */
export function findPeaks(x, { distance = null, prominence } = {}) {
  let peaks = localMaxima(x);
  if (distance != null && peaks.length) {
    const d = Math.ceil(distance), keep = new Uint8Array(peaks.length).fill(1);
    const order = peaks.map((_, i) => i).sort((a, b) => x[peaks[a]] - x[peaks[b]] || a - b);
    for (let r = order.length - 1; r >= 0; r--) {
      const j = order[r];
      if (!keep[j]) continue;
      for (let k = j - 1; k >= 0 && peaks[j] - peaks[k] < d; k--) keep[k] = 0;
      for (let k = j + 1; k < peaks.length && peaks[k] - peaks[j] < d; k++) keep[k] = 0;
    }
    peaks = peaks.filter((_, i) => keep[i]);
  }
  let prom = null;
  if (prominence !== undefined) {
    prom = prominences(x, peaks);
    if (prominence != null) {
      const k = prom.map((p) => p >= prominence);
      peaks = peaks.filter((_, i) => k[i]); prom = prom.filter((_, i) => k[i]);
    }
  }
  return { peaks, prominences: prom };
}
