// Artefakterkennung und -korrektur nach Lipponen & Tarvainen (2019), Portierung von
// NeuroKit2 signal_fixpeaks(method="Kubios") (neurokit2 0.3.0, signal/signal_fixpeaks.py).
import { rollingQuantile, mean } from './num.js';

function computeThreshold(sig, alpha, ww) {
  const a = sig.map(Math.abs);
  const q1 = rollingQuantile(a, ww, 0.25), q3 = rollingQuantile(a, ww, 0.75);
  return a.map((_, i) => alpha * ((q3[i] - q1[i]) / 2));
}

/** np.pad(x, 2, 'reflect') indiziert */
function reflectPad(x, pad) {
  const n = x.length, out = new Float64Array(n + 2 * pad);
  const at = (i) => {
    if (n === 1) return x[0];
    const period = 2 * (n - 1);
    let j = ((i % period) + period) % period;
    if (j >= n) j = period - j;
    return x[j];
  };
  for (let i = 0; i < out.length; i++) out[i] = at(i - pad);
  return out;
}

export function findArtifacts(peaks, { c1 = 0.13, c2 = 0.17, alpha = 5.2, windowWidth = 91, medfiltOrder = 11, samplingRate = 1000 } = {}) {
  const n = peaks.length;
  const rr = new Float64Array(n);
  for (let i = 1; i < n; i++) rr[i] = (peaks[i] - peaks[i - 1]) / samplingRate;
  if (n > 1) rr[0] = mean(rr.subarray(1)); else if (n === 1) rr[0] = 1.0;
  const drrs = new Float64Array(n);
  for (let i = 1; i < n; i++) drrs[i] = rr[i] - rr[i - 1];
  if (n > 1) drrs[0] = mean(drrs.subarray(1)); else if (n === 1) drrs[0] = 0;

  const th1 = computeThreshold(drrs, alpha, windowWidth);
  for (let i = 0; i < n; i++) drrs[i] = th1[i] !== 0 ? drrs[i] / th1[i] : NaN;

  const pad = 2, dp = reflectPad(drrs, pad);
  const s12 = new Float64Array(n), s22 = new Float64Array(n);
  for (let d = pad; d < pad + n; d++) {
    if (dp[d] > 0) s12[d - pad] = Math.max(dp[d - 1], dp[d + 1]);
    else if (dp[d] < 0) s12[d - pad] = Math.min(dp[d - 1], dp[d + 1]);
    // np.max/np.min mit NaN ergeben NaN
    if ((dp[d] > 0 || dp[d] < 0) && (Number.isNaN(dp[d - 1]) || Number.isNaN(dp[d + 1]))) s12[d - pad] = NaN;
  }
  for (let d = pad; d < pad + n; d++) {
    if (dp[d] >= 0) s22[d - pad] = Math.min(dp[d + 1], dp[d + 2]);
    else if (dp[d] < 0) s22[d - pad] = Math.max(dp[d + 1], dp[d + 2]);
    if ((dp[d] >= 0 || dp[d] < 0) && (Number.isNaN(dp[d + 1]) || Number.isNaN(dp[d + 2]))) s22[d - pad] = NaN;
  }
  const medrr = rollingQuantile(rr, medfiltOrder, 0.5);
  const mrrs = rr.map((v, i) => v - medrr[i]);
  for (let i = 0; i < n; i++) if (mrrs[i] < 0) mrrs[i] *= 2;
  const th2 = computeThreshold(mrrs, alpha, windowWidth);
  for (let i = 0; i < n; i++) mrrs[i] = th2[i] !== 0 ? mrrs[i] / th2[i] : NaN;

  const extra = [], missed = [], ectopic = [], longshort = [];
  const abs = Math.abs;
  let i = 0;
  while (i < n - 2) {
    if (abs(drrs[i]) <= 1) { i++; continue; }
    const eq1 = drrs[i] > 1 && s12[i] < -c1 * drrs[i] - c2;
    const eq2 = drrs[i] < -1 && s12[i] > -c1 * drrs[i] + c2;
    if (eq1 || eq2) { ectopic.push(i); i++; continue; }
    if (!(abs(drrs[i]) > 1 || abs(mrrs[i]) > 3)) { i++; continue; }
    const cand = [i];
    if (abs(drrs[i + 1]) < abs(drrs[i + 2])) cand.push(i + 1);
    for (const j of cand) {
      const eq3 = drrs[j] > 1 && s22[j] < -1;
      const eq4 = abs(mrrs[j]) > 3;
      const eq5 = drrs[j] < -1 && s22[j] > 1;
      if (!(eq3 || eq4 || eq5)) { i++; continue; }
      const eq6 = abs(rr[j] / 2 - medrr[j]) < th2[j];
      const eq7 = abs(rr[j] + rr[j + 1] - medrr[j]) < th2[j];
      if (eq5 && eq7) { extra.push(j); i++; continue; }
      if (eq3 && eq6) { missed.push(j); i++; continue; }
      longshort.push(j); i++;
    }
  }
  return { ectopic, missed, extra, longshort };
}

function updateIndices(source, update, delta) {
  if (!update.length) return update;
  let u = update;
  for (const s of source) u = u.map((x) => (x > s ? x + delta : x));
  return [...new Set(u)].sort((a, b) => a - b);
}

function correctExtra(idcs, peaks) {
  const del = new Set(idcs);
  return peaks.filter((_, i) => !del.has(i));
}
function correctMissed(idcs, peaks) {
  const valid = idcs.filter((i) => i > 1 && i < peaks.length);
  const add = valid.map((i) => ({ at: i, v: Math.trunc(peaks[i - 1] + (peaks[i] - peaks[i - 1]) / 2) }));
  // np.insert an mehreren Stellen gleichzeitig (Indizes beziehen sich auf das ursprüngliche Array)
  const out = [];
  let k = 0;
  const sortedAdd = add.map((a, j) => ({ ...a, j })).sort((a, b) => a.at - b.at || a.j - b.j);
  for (let i = 0; i <= peaks.length; i++) {
    while (k < sortedAdd.length && sortedAdd[k].at === i) out.push(sortedAdd[k++].v);
    if (i < peaks.length) out.push(peaks[i]);
  }
  return out;
}
function correctMisaligned(idcs, peaks) {
  const valid = idcs.filter((i) => i > 1 && i < peaks.length - 1);
  const interp = valid.map((i) => peaks[i - 1] + (peaks[i + 1] - peaks[i - 1]) / 2);
  const del = new Set(valid);
  const out = peaks.filter((_, i) => !del.has(i)).concat(interp).map((v) => Math.trunc(v));
  return out.sort((a, b) => a - b);
}

export function correctArtifacts(art, peaks) {
  let { extra, missed, ectopic, longshort } = art;
  if (extra.length) {
    peaks = correctExtra(extra, peaks);
    missed = updateIndices(extra, missed, -1);
    ectopic = updateIndices(extra, ectopic, -1);
    longshort = updateIndices(extra, longshort, -1);
  }
  if (missed.length) {
    peaks = correctMissed(missed, peaks);
    ectopic = updateIndices(missed, ectopic, 1);
    longshort = updateIndices(missed, longshort, 1);
  }
  if (ectopic.length) peaks = correctMisaligned(ectopic, peaks);
  if (longshort.length) peaks = correctMisaligned(longshort, peaks);
  return peaks;
}

const count = (a) => a.ectopic.length + a.missed.length + a.extra.length + a.longshort.length;

/** signal_fixpeaks(peaks, sampling_rate, iterative, method="Kubios") → { artifacts, peaks } */
export function fixpeaksKubios(peaksIn, { samplingRate = 1000, iterative = true } = {}) {
  let artifacts = findArtifacts(peaksIn, { samplingRate });
  let clean = correctArtifacts(artifacts, Array.from(peaksIn));
  if (iterative) {
    let cur = count(artifacts);
    for (;;) {
      const nw = findArtifacts(clean, { samplingRate });
      const prev = cur; cur = count(nw);
      if (cur >= prev) break;
      artifacts = nw;
      clean = correctArtifacts(artifacts, clean);
    }
  }
  return { artifacts, peaks: clean };
}
