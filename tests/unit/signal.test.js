import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { butterSos, sosfiltfilt, welch, coherence, detrendLinear, findPeaks } from '../../docs/analysis/signal.js';
import { rollingQuantile, uniformFilterNearest, roundHalfEven, percentile, median, cubicSplineNatural, arange } from '../../docs/analysis/num.js';

const ref = JSON.parse(fs.readFileSync(new URL('./scipy_ref.json', import.meta.url)));
const x = Float64Array.from(ref.x);
const every = (a, n) => Array.from(a).filter((_, i) => i % n === 0);
const close = (a, b, rel = 1e-6) => a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThanOrEqual(rel * Math.max(1, Math.abs(b[i]))));

describe('Filter wie scipy', () => {
  it('Bandpass 2. Ordnung (filtfilt)', () => close(every(sosfiltfilt(butterSos(2, [0.04, 0.3], 'band'), x), 20), ref.band));
  it('Hochpass 5. Ordnung (sosfiltfilt)', () => close(every(sosfiltfilt(butterSos(5, 0.5 / 65, 'high'), x), 20), ref.hp5, 1e-5));
  it('Tiefpass 2. Ordnung', () => close(every(sosfiltfilt(butterSos(2, 35 / 65, 'low'), x), 20), ref.lp2));
});
describe('Spektren wie scipy', () => {
  it('welch, Zweierpotenz', () => close(every(welch(detrendLinear(x), 4, 128, 96).p, 8), ref.welch, 1e-5));
  it('welch, beliebige Länge', () => close(every(welch(x, 4, 200, 150).p, 10), ref.welch200, 1e-5));
  it('coherence', () => {
    const y = x.map((_, i) => x[(i - 3 + 200) % 200] + Math.sin(i));
    close(every(coherence(x, y, 4, 64).c, 4), ref.coh, 1e-6);
  });
});
describe('Interpolation wie scipy', () => {
  it('kubischer Spline, natürliche Randbedingung (CubicSpline bc_type="natural")', () => {
    const tx = Float64Array.from(ref.spline_x), ti = arange(tx[0], tx[tx.length - 1], 0.25);
    close(every(cubicSplineNatural(ti, tx, ref.spline_y), 5), ref.spline, 1e-9);
  });
  it('Spline mit zwei Stützstellen ist linear', () => expect(Array.from(cubicSplineNatural([0, 0.5, 1], [0, 1], [2, 4]))).toEqual([2, 3, 4]));
});
describe('find_peaks', () => {
  it('distance + prominence', () => {
    const r = findPeaks(x, { distance: 6, prominence: 0.3 });
    expect(r.peaks).toEqual(ref.peaks);
    close(r.prominences, ref.prom);
  });
  it('Plateau: Mitte, abgerundet', () => expect(findPeaks([0, 1, 1, 1, 1, 0], { prominence: null }).peaks).toEqual([2]));
});
describe('Hilfsfunktionen', () => {
  it('pandas rolling (center, min_periods=1), gerade und ungerade', () => {
    const a = Float64Array.from({ length: 10 }, (_, i) => i ** 1.5);
    close(rollingQuantile(a, 4, 0.5), [0.5, 1.0, 1.914, 4.012, 6.598, 9.59, 12.939, 16.609, 20.574, 22.627], 1e-3);
    close(rollingQuantile(Float64Array.of(1, 2, 3, 4, 10), 3, 0.25), [1.25, 1.5, 2.5, 3.5, 5.5]);
  });
  it('uniform_filter1d nearest', () => close(uniformFilterNearest(Float64Array.from({ length: 8 }, (_, i) => i), 4), [0.25, 0.75, 1.5, 2.5, 3.5, 4.5, 5.5, 6.25]));
  it('np.round halb auf gerade', () => { expect(roundHalfEven(2.5)).toBe(2); expect(roundHalfEven(3.5)).toBe(4); expect(roundHalfEven(-2.5)).toBe(-2); });
  it('percentile/median', () => { expect(percentile([1, 2, 3, 4], 25)).toBe(1.75); expect(median([3, 1, 2, 10])).toBe(2.5); });
});

import { spectrum } from '../../docs/analysis/hrv.js';
describe('LF-Gipfel: Lage und Deutlichkeit (Mayer-Hinweis)', () => {
  // RR-Folge mit Atmung 15/min und einer Schwingung der Frequenz fLf; Abstände 1 s, 360 Schläge
  const rrWith = (fLf, ampLf) => { const out = []; let t = 0; for (let i = 0; i < 360; i++) { const v = 1000 + 30 * Math.sin(2 * Math.PI * 0.25 * t) + ampLf * Math.sin(2 * Math.PI * fLf * t); out.push(v); t += v / 1000; } return out; };
  it('deutlicher Gipfel bei 6/min', () => {
    const { fd } = spectrum(rrWith(0.1, 40));
    expect(fd.lf_peak).toBeGreaterThan(5); expect(fd.lf_peak).toBeLessThan(7);
    expect(fd.lf_peak_rel).toBeGreaterThan(3);
  });
  it('langsame Drift: Gipfel unter 4,5/min', () => {
    const { fd } = spectrum(rrWith(0.045, 40));
    expect(fd.lf_peak).toBeLessThan(4.5);
  });
});

import { smoothnessPriorsTrend, detrendRr, timeDomain as tdOf } from '../../docs/analysis/hrv.js';
describe('Trendbereinigung wie Kubios (Smoothness Priors, λ = 500)', () => {
  it('eine Gerade ist ganz Trend', () => {
    const z = Array.from({ length: 300 }, (_, i) => 800 + 0.5 * i);
    const tr = smoothnessPriorsTrend(z);
    for (let i = 0; i < z.length; i += 37) expect(tr[i]).toBeCloseTo(z[i], 6);
  });
  it('entfernt langsame Drift, lässt Atemschwankung und Mittelwert', () => {
    // 6 min: Drift von 1000 auf 850 ms plus Atemschwankung 0,25 Hz mit ±30 ms
    const rr = []; let t = 0;
    while (t < 360) { const v = 1000 - 150 * (t / 360) + 30 * Math.sin(2 * Math.PI * 0.25 * t); rr.push(v); t += v / 1000; }
    const d = detrendRr(rr), raw = tdOf(rr), det = tdOf(d);
    expect(det.mean_rr).toBeCloseTo(raw.mean_rr, 6);
    expect(raw.sdnn).toBeGreaterThan(40);
    expect(det.sdnn).toBeGreaterThan(18);
    expect(det.sdnn).toBeLessThan(24); // nur die Atemschwankung, ≈ 30/√2
    expect(Math.abs(det.rmssd - raw.rmssd) / raw.rmssd).toBeLessThan(0.02);
  });
  it('konstante Folge bleibt unverändert', () => {
    expect(Array.from(detrendRr(new Array(100).fill(900)))).toEqual(new Array(100).fill(900));
  });
});
