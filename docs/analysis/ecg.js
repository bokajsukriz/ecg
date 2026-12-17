// EKG-Auswertung: Portierung von ecg_analysis() und classify_ectopic() aus reference/kardio_report.py
// sowie NeuroKit2 ecg_clean(method="neurokit") und ecg_peaks(method="neurokit").
import { F, mean, std, median, diff, argmax, argmin, gradient, uniformFilterNearest, interp, arange, percentile, rollingMedian, corrcoef, pyInt, roundHalfEven, max } from './num.js';
import { butterSos, sosfiltfilt, filtfiltMovingAverage, findPeaks, welch, coherence, detrendLinear } from './signal.js';

/** nk.ecg_clean(x, fs, method="neurokit"): Hochpass 0,5 Hz (Butterworth 5. Ordnung, phasenfrei) + Netzfilter 50 Hz */
export function ecgClean(x, fs) {
  let y = sosfiltfilt(butterSos(5, 0.5 / (fs / 2), 'high'), x);
  const bLen = fs >= 100 ? Math.trunc(fs / 50) : 2;
  y = filtfiltMovingAverage(bLen, y);
  return y;
}

/** nk.ecg_peaks(clean, fs, method="neurokit") → Indizes der R-Zacken */
export function ecgPeaks(sig, fs, { smoothwindow = 0.1, avgwindow = 0.75, gradthreshweight = 1.5, minlenweight = 0.4, mindelay = 0.3 } = {}) {
  const absgrad = gradient(sig).map(Math.abs);
  const smoothK = roundHalfEven(smoothwindow * fs), avgK = roundHalfEven(avgwindow * fs);
  const smoothgrad = uniformFilterNearest(absgrad, smoothK);
  const avggrad = uniformFilterNearest(smoothgrad, avgK);
  const md = roundHalfEven(fs * mindelay);
  const qrs = smoothgrad.map((v, i) => (v > gradthreshweight * avggrad[i] ? 1 : 0));
  const beg = [], end = [];
  for (let i = 0; i < qrs.length - 1; i++) {
    if (!qrs[i] && qrs[i + 1]) beg.push(i);
    if (qrs[i] && !qrs[i + 1]) end.push(i);
  }
  if (!beg.length) return [];
  const endF = end.filter((e) => e > beg[0]);
  const num = Math.min(beg.length, endF.length);
  let ml = 0; for (let i = 0; i < num; i++) ml += endF[i] - beg[i];
  const minLen = (ml / num) * minlenweight;
  const peaks = [0];
  for (let i = 0; i < num; i++) {
    const b = beg[i], e = endF[i];
    if (e - b < minLen) continue;
    const data = sig.subarray(b, e);
    const { peaks: lm, prominences } = findPeaks(data, { prominence: null });
    if (lm.length) {
      const pk = b + lm[argmax(prominences)];
      if (pk - peaks[peaks.length - 1] > md) peaks.push(pk);
    }
  }
  peaks.shift();
  return peaks;
}

/** Suchband der Atemfrequenz (Hz): 3–30 Züge/min, damit auch die langsamen Takte der Atemübung (4/8 = 5/min) passen */
export const BREATH_BAND = [0.05, 0.5];
/** Bandpass für einzelne Atemzüge (Hz) und längste Atemzugdauer (s) */
export const BREATH_FILTER = [0.04, 0.6];
export const BREATH_MAX_S = 20;

/** ecg_analysis(ecg, fs) aus dem Referenzskript. x: µV-Werte des Auswertefensters. */
export function ecgAnalysis(xIn, fs) {
  const x = F(xIn);
  const cl = ecgClean(x, fs);
  const rp = ecgPeaks(cl, fs);
  const out = { n_beats: rp.length, rpeaks: rp };

  // Morphologie: 0,05 Hz Hochpass (1. Ordnung), 35 Hz Tiefpass (2. Ordnung), phasenfrei
  let xm = sosfiltfilt(butterSos(1, 0.05 / (fs / 2), 'high'), x);
  xm = sosfiltfilt(butterSos(2, 35 / (fs / 2), 'low'), xm);
  const w0 = pyInt(-0.35 * fs), w1 = pyInt(0.75 * fs);
  const win = []; for (let k = w0; k < w1; k++) win.push(k);
  const tw = F(win.map((k) => k / fs * 1000));
  const baseMask = win.map((_, i) => tw[i] > -90 && tw[i] < -50);
  const beats = [];
  for (const p of rp) {
    if (p + win[0] < 0 || p + win[win.length - 1] >= xm.length) continue;
    const seg = F(win.map((k) => xm[p + k]));
    const bl = median(seg.filter((_, i) => baseMask[i]));
    beats.push(seg.map((v) => v - bl));
  }
  const L = win.length;
  const mb = new Float64Array(L);
  for (let i = 0; i < L; i++) mb[i] = median(beats.map((b) => b[i]));
  const rrMed = median(diff(F(rp))) / fs * 1000;
  let noise;
  if (rrMed > 650) {
    const a0 = -(rrMed - 470), s = Math.max(a0, tw[0]);
    const tp = []; for (let i = 0; i < L; i++) if (tw[i] > s && tw[i] < s + 70) tp.push(mb[i]);
    noise = Math.max(std(tp), 3.0);
  } else {
    const cols = []; for (let i = 0; i < L; i++) if (baseMask[i]) cols.push(std(beats.map((b) => b[i])));
    noise = Math.max(median(cols) / Math.sqrt(beats.length) * 1.25, 3.0);
  }
  let pAmp = -Infinity, pMs = NaN;
  for (let i = 0; i < L; i++) if (tw[i] > -260 && tw[i] < -70 && mb[i] > pAmp) { pAmp = mb[i]; pMs = tw[i]; }
  const d = gradient(mb).map(Math.abs);
  const r0 = argmin(tw.map(Math.abs));
  const dmax = max(d.subarray(r0 - 6, r0 + 6));
  const thr = 0.05 * dmax;
  let j = r0 - 6 + argmax(d.subarray(r0 - 6, r0));
  while (j > 0 && d[j] >= thr) j--;
  const qrsOn = (tw[j] + tw[j + 1]) / 2;
  const sIdx = r0 + argmin(mb.subarray(r0, r0 + pyInt(0.08 * fs)));
  let k = sIdx + 1;
  while (k < L - 2 && !(d[k] < thr && d[k + 1] < thr)) k++;
  const qrsOff = (tw[k - 1] + tw[k]) / 2;
  const q = []; for (let i = 0; i < L; i++) if (tw[i] > -60 && tw[i] < 100) q.push(i);
  Object.assign(out, {
    median_t: tw, median: mb, p_amp: pAmp, p_ms: pMs, p_visible: pAmp > 4 * noise && pAmp > 15, p_snr: pAmp / noise,
    r_amp: mb[r0], qrs_on: qrsOn, qrs_off: qrsOff, qrs_ms: qrsOff - qrsOn, noise,
    template: F(q.map((i) => mb[i])), qwin: q.map((i) => win[i]), xm,
  });

  // Unruhiger Start: Grundlinie (gleitender Median 0,6 s) der ersten 5 s weicht von der späteren ab
  const base = rollingMedian(x, pyInt(0.6 * fs));
  const later = base.subarray(pyInt(10 * fs));
  if (later.length > fs * 20) {
    const ml = median(later);
    let dev = 0; for (let i = 0; i < pyInt(5 * fs); i++) dev = Math.max(dev, Math.abs(base[i] - ml));
    const spread = percentile(later, 75) - percentile(later, 25);
    out.start_drift = dev > Math.max(500.0, 6 * spread);
  } else out.start_drift = false;

  // Atmung aus dem EKG (R-S-Amplitude)
  const sw = pyInt(0.06 * fs);
  const edr = F(rp.map((p) => { let m = Infinity; for (let i = p; i < Math.min(cl.length, p + sw); i++) m = Math.min(m, cl[i]); return cl[p] - m; }));
  const tE = F(rp.map((p) => p / fs));
  const tg = arange(tE[1], tE[tE.length - 1], 0.25);
  const eg = interp(tg, tE, edr);
  const rre = diff(F(rp)).map((v) => v / fs * 1000);
  const tE1 = tE.subarray(1);
  const hrG = interp(tg, tE1, rre.map((v) => 60000 / v));
  const rg = interp(tg, tE1, rre);
  const nper = Math.min(512, eg.length);
  const { f: fe, p: pe } = welch(detrendLinear(eg), 4, nper, Math.floor(nper * 3 / 4));
  const band = []; for (let i = 0; i < fe.length; i++) if (fe[i] >= BREATH_BAND[0] && fe[i] <= BREATH_BAND[1]) band.push(i);
  const pb = band.map((i) => pe[i]);
  const kk = argmax(pb);
  const prominence = pb[kk] / median(pb);
  const breath = fe[band[kk]] * 60;
  const { f: fc, c: C } = coherence(detrendLinear(rg), detrendLinear(eg), 4, Math.min(256, eg.length));
  const coh = C[argmin(fc.map((v) => Math.abs(v - breath / 60)))];
  // einzelne Atemzüge
  const egm = mean(eg);
  const ef = sosfiltfilt(butterSos(2, [BREATH_FILTER[0] / 2, BREATH_FILTER[1] / 2], 'band'), eg.map((v) => v - egm));
  const { peaks: pk } = findPeaks(ef, { distance: pyInt(4 * 1.5), prominence: 0.3 * std(ef) });
  const rsa = [], rates = [];
  for (let i = 0; i < pk.length - 1; i++) {
    const seg = hrG.subarray(pk[i], pk[i + 1]);
    const dur = (pk[i + 1] - pk[i]) / 4;
    if (dur >= 1.5 && dur <= BREATH_MAX_S && seg.length > 3) { rsa.push(max(seg) - Math.min(...seg)); rates.push(60 / dur); }
  }
  const valid = prominence >= 5;
  Object.assign(out, {
    breath_min: valid ? breath : NaN, breath_raw_min: breath, breath_prom: prominence, breath_coh: coh,
    breath_cv: valid && rates.length > 5 ? std(rates) / mean(rates) * 100 : NaN,
    rsa_bpm: valid && rsa.length > 5 ? median(rsa) : NaN,
    n_breaths: rates.length, edr_t: tg, edr: ef, hr_g: hrG, breath_peaks: pk,
  });
  return out;
}

/**
 * Zuordnung RR-Zeitachse (t_ms) → EKG-Zeit schätzen: t_ekg = scale·t + lag. Beide Achsen sind nicht synchron
 * (erste RR-Meldung wird verworfen, Bluetooth-Latenz, Gurt-Abtastrate nicht exakt 130 Hz). Gesucht wird die
 * Zuordnung (Versatz ±5 s), bei der die meisten RR-Schläge auf eine R-Zacke fallen (±30 ms). Erweiterung gegenüber dem
 * Referenzskript (dort Zuordnung 1:1); wird nur übernommen, wenn sie klar besser passt.
 */
export function estimateRrEcgMap(rr, ecgres, fs) {
  const id = { scale: 1, lag: 0 };
  if (!ecgres || ecgres.rpeaks.length < 10) return id;
  const off = ecgres.offset_s || 0;
  const rt = ecgres.rpeaks.map((p) => p / fs + off);
  const lo = rt[0] - 6, hi = rt[rt.length - 1] + 6;
  const bt = []; for (const v of rr.t_ms) { const t = v / 1000; if (t > lo && t < hi) bt.push(t); }
  const hits = (scale, lag) => {
    let n = 0, j = 0;
    for (const t of bt) {
      const x = t * scale + lag;
      while (j < rt.length - 1 && rt[j + 1] <= x) j++;
      const d = Math.min(Math.abs(rt[j] - x), j + 1 < rt.length ? Math.abs(rt[j + 1] - x) : Infinity);
      if (d < 0.03) n++;
    }
    return n;
  };
  const n0 = hits(1, 0);
  let best = id, bestN = n0;
  for (let si = -10; si <= 10; si++) {
    const scale = 1 + si * 0.0005;
    for (let k = -500; k <= 500; k++) {
      const lag = k / 100, n = hits(scale, lag);
      if (n > bestN) { best = { scale, lag }; bestN = n; }
    }
  }
  return bestN >= Math.max(10, 1.2 * n0, 0.5 * bt.length) ? best : id;
}

/** classify_ectopic(): Form der Extraschläge per Korrelation mit dem Medianschlag */
export function classifyEctopic(rr, idxList, ecgres, fs, map = { scale: 1, lag: 0 }) {
  if (!ecgres) return idxList.map((i) => ({ t: rr.t_ms[i] / 1000, form: 'EKG fehlt', kind: null }));
  const { rpeaks: rp, xm: cl, template: tpl, qwin } = ecgres;
  const off = ecgres.offset_s || 0;
  return idxList.map((i) => {
    const t = rr.t_ms[i] / 1000, te = t * map.scale + map.lag;
    const j = argmin(rp.map((p) => Math.abs(p / fs + off - te)));
    let form = 'unklar', kind = null, corr = null;
    if (rp.length && Math.abs(rp[j] / fs + off - te) < 1.0 && rp[j] + qwin[qwin.length - 1] < cl.length && rp[j] + qwin[0] >= 0) {
      const seg = qwin.map((k) => cl[rp[j] + k]);
      corr = corrcoef(seg, tpl);
      if (corr >= 0.9) { form = 'QRS normal geformt (eher Vorhof)'; kind = 'vorhof'; }
      else { form = 'QRS anders geformt (eher Kammer)'; kind = 'kammer'; }
    }
    return { t, form, kind, corr };
  });
}
