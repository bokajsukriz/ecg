// HRV-Kennzahlen aus RR-Abständen, Portierung von reference/kardio_report.py (Abschnitt RR / HRV).
import { F, mean, std, median, diff, cumsum, argmax, roundHalfEven, polyfit1, cubicSplineNatural, arange, max, min } from './num.js';
import { welch, detrendLinear } from './signal.js';
import { fixpeaksKubios } from './fixpeaks.js';

export const PNS_REF = { mean_rr: [926, 90], rmssd: [42, 15], sd1n: [32, 16] };
export const SNS_REF = { mean_hr: [64.79, 6.36], si_sqrt: [9.66, 2.59], sd2n: [68, 16] };
export const NUNAN = { ibi: [926, 90], sdnn: [50, 16], rmssd: [42, 15], lf: [519, 291], lfnu: [52, 10], hfnu: [40, 10] };

/** Extraschlag-Muster: Index des kurzen Intervalls */
export function findExtrasystoles(rr, prem = 0.80, pause = 1.05) {
  const out = [];
  for (let i = 1; i < rr.length - 1; i++) {
    const ctx = [];
    for (let k = Math.max(0, i - 6); k < i - 1; k++) ctx.push(rr[k]);
    for (let k = i + 2; k < Math.min(rr.length, i + 7); k++) ctx.push(rr[k]);
    if (ctx.length < 4) continue;
    const med = median(ctx);
    if (rr[i - 1] > 0.9 * med && rr[i] < prem * med && rr[i + 1] > pause * med) out.push(i);
  }
  return out;
}

/** artifact_check(): { art: {missed, extra, ectopic, longshort}, rrClean } */
export function artifactCheck(rrMs) {
  const rr = F(rrMs).slice();
  const ecto = findExtrasystoles(rr);
  for (const i of ecto) rr[i] = rr[i + 1] = (rr[i] + rr[i + 1]) / 2;
  const cs = cumsum(rr);
  const peaks = [0, ...Array.from(cs, (v) => roundHalfEven(v))];
  const first = fixpeaksKubios(peaks, { samplingRate: 1000, iterative: false }).artifacts;
  const clean = fixpeaksKubios(peaks, { samplingRate: 1000, iterative: true }).peaks;
  const toRr = (idx) => [...new Set(idx.filter((i) => i >= 1 && i <= rr.length).map((i) => i - 1))].sort((a, b) => a - b);
  const res = { missed: toRr(first.missed || []), extra: toRr(first.extra || []), ectopic: [...ecto].sort((a, b) => a - b) };
  const odd = new Set([...toRr(first.longshort || []), ...toRr(first.ectopic || [])]);
  const near = new Set();
  for (const i of [...res.missed, ...res.extra, ...res.ectopic]) for (const j of [i - 1, i, i + 1, i + 2]) near.add(j);
  res.longshort = [...odd].filter((i) => !near.has(i)).sort((a, b) => a - b);
  return { art: res, rrClean: diff(clean) };
}

export function timeDomain(rrIn) {
  const rr = F(rrIn), d = diff(rr);
  const rmssd = Math.sqrt(mean(d.map((v) => v * v)));
  const sdnn = std(rr, 1);
  const sd1 = Math.sqrt(0.5) * std(d, 1);
  const sd2 = Math.sqrt(Math.max(2 * sdnn ** 2 - sd1 ** 2, 0));
  const mrr = mean(rr);
  let n50 = 0; for (const v of d) if (Math.abs(v) > 50) n50++;
  return { mean_rr: mrr, puls: 60000 / mrr, rmssd, ln_rmssd: Math.log(rmssd), sdnn, pnn50: (n50 / d.length) * 100, sd1, sd2, sd_ratio: sd1 / sd2 };
}

/** Spektrum nach Welch: RR-Folge mit kubischem Spline (natürliche Randbedingung) auf 4 Hz gebracht, wie Kubios */
export function spectrum(rrIn, fs = 4.0) {
  const rr = F(rrIn);
  const t = cumsum(rr).map((v) => v / 1000);
  const ti = arange(t[0], t[t.length - 1], 1 / fs);
  const ri = cubicSplineNatural(ti, t, rr);
  const nper = Math.min(512, ri.length);
  const { f, p } = welch(detrendLinear(ri), fs, nper, Math.floor(nper * 3 / 4));
  const df = f[1] - f[0];
  const band = (lo, hi) => { let s = 0; for (let k = 0; k < f.length; k++) if (f[k] >= lo && f[k] < hi) s += p[k]; return s * df; };
  const pk = (lo, hi) => { let best = -1; for (let k = 0; k < f.length; k++) if (f[k] >= lo && f[k] < hi && (best < 0 || p[k] > p[best])) best = k; return best < 0 ? NaN : f[best]; };
  const vlf = band(0.0033, 0.04), lf = band(0.04, 0.15), hf = band(0.15, 0.40);
  return {
    fd: {
      vlf, lf, hf, tp: vlf + lf + hf, lf_hf: hf > 0 ? lf / hf : NaN, lfnu: 100 * lf / (lf + hf), hfnu: 100 * hf / (lf + hf),
      lf_peak: pk(0.04, 0.15) * 60, hf_peak: pk(0.15, 0.40) * 60, rr_peak_min: pk(0.04, 0.40) * 60,
    },
    f, p,
  };
}

/** Stressindex nach Baevsky, 50-ms-Klassen (wie np.histogram mit den Kanten aus np.arange) */
export function baevsky(rrIn) {
  const rr = F(rrIn), lo = Math.floor(min(rr) / 50) * 50, hiV = max(rr);
  const edges = arange(lo, hiV + 50.0001, 50);
  const nb = edges.length - 1, cnt = new Float64Array(nb);
  for (const v of rr) {
    if (v < edges[0] || v > edges[nb]) continue;
    let k = Math.floor((v - edges[0]) / 50);
    if (k >= nb) k = nb - 1;
    // Randfälle wie np.histogram (Kanten exakt vergleichen)
    while (k > 0 && v < edges[k]) k--;
    while (k < nb - 1 && v >= edges[k + 1]) k++;
    cnt[k]++;
  }
  const k = argmax(cnt);
  const mo = (edges[k] + edges[k + 1]) / 2 / 1000;
  const amo = cnt[k] / rr.length * 100;
  const mxdmn = (hiV - min(rr)) / 1000;
  const si = amo / (2 * mo * mxdmn);
  return { si, si_sqrt: Math.sqrt(si), amo, mo: mo * 1000, mxdmn: mxdmn * 1000 };
}

export function pnsSns(td, siSqrt) {
  const z = (v, r) => (v - r[0]) / r[1];
  const sd1n = td.sd1 / td.mean_rr * 1000, sd2n = td.sd2 / td.mean_rr * 1000;
  const pns = (z(td.mean_rr, PNS_REF.mean_rr) + z(td.rmssd, PNS_REF.rmssd) + z(sd1n, PNS_REF.sd1n)) / 3;
  const sns = (z(td.puls, SNS_REF.mean_hr) + z(siSqrt, SNS_REF.si_sqrt) + z(sd2n, SNS_REF.sd2n)) / 3;
  return { pns, sns };
}

export function dfaAlpha1(rrIn, nmin = 4, nmax = 16) {
  const rr = F(rrIn), m = mean(rr), y = cumsum(rr.map((v) => v - m));
  const ln = [], lf = [];
  for (let n = nmin; n <= nmax; n++) {
    const nb = Math.floor(y.length / n);
    if (nb < 4) continue;
    const x = Float64Array.from({ length: n }, (_, i) => i);
    let acc = 0;
    for (let b = 0; b < nb; b++) {
      const seg = y.subarray(b * n, (b + 1) * n);
      const [s, c] = polyfit1(x, seg);
      let r = 0; for (let i = 0; i < n; i++) r += (seg[i] - (s * i + c)) ** 2;
      acc += r / n;
    }
    ln.push(Math.log(n)); lf.push(Math.log(Math.sqrt(acc / nb)));
  }
  return ln.length >= 2 ? polyfit1(ln, lf)[0] : NaN;
}

/** Bremsfähigkeit (Bauer et al. 2006), PRSA mit T=1, s=2 */
export function decelerationCapacity(rr) {
  const anchors = [];
  for (let i = 2; i < rr.length - 1; i++) if (rr[i] > rr[i - 1] && rr[i] / rr[i - 1] < 1.05) anchors.push(i);
  if (anchors.length < 20) return NaN;
  const X = [0, 0, 0, 0];
  for (const i of anchors) for (let k = 0; k < 4; k++) X[k] += rr[i + k - 2];
  for (let k = 0; k < 4; k++) X[k] /= anchors.length;
  return (X[2] + X[3] - X[1] - X[0]) / 4;
}

/** Pulstrend: Schläge/min je Minute */
export function hrTrend(tMs, rrMs) {
  const t = F(tMs).map((v) => v / 60000), hr = F(rrMs).map((v) => 60000 / v);
  return polyfit1(t, hr)[0];
}

/** analysis_window(): Fenster nach der Einschwingphase, beim Stehtest bis 5 s vor dem Aufstehen */
export function analysisWindow(meta, rr, rrClean, standAt = null) {
  const settle = Number(meta.settle_seconds || 0);
  const end = standAt != null ? standAt - 5 : Infinity;
  const tc = cumsum(rrClean);
  const seg = [];
  for (let i = 0; i < rrClean.length; i++) { const t = tc[i] / 1000; if (t > settle && t < end) seg.push(rrClean[i]); }
  const rawIdx = [];
  for (let i = 0; i < rr.t_ms.length; i++) { const t = rr.t_ms[i] / 1000; if (t > settle && t < end) rawIdx.push(i); }
  return {
    settle, end, seg: F(seg), rawIdx,
    raw: { t_ms: F(rawIdx.map((i) => rr.t_ms[i])), rr_ms: F(rawIdx.map((i) => rr.rr_ms[i])) },
  };
}

export function standTest(rr, standS) {
  const t = rr.t_ms.map((v) => v / 1000), hr = rr.rr_ms.map((v) => 60000 / v);
  const meanAt = (a, b) => { let s = 0, n = 0; for (let i = 0; i < t.length; i++) if (t[i] >= a && t[i] < b) { s += hr[i]; n++; } return n ? s / n : NaN; };
  const base = meanAt(standS - 60, standS - 5);
  const res = { puls_liegend: base };
  for (const m of [1, 3, 5, 10]) {
    const c = standS + m * 60;
    res[`puls_${m}min`] = meanAt(c - 15, c + 15);
    res[`anstieg_${m}min`] = res[`puls_${m}min`] - base;
  }
  return res;
}
