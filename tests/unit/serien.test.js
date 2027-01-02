// RMSSD bei vielen Extraschlägen hintereinander und bei kurzen Signallücken. Alle Folgen erfunden.
import { describe, it, expect } from 'vitest';
import { artifactCheck, findRuns, splitMissed, timeDomain } from '../../docs/analysis/hrv.js';

let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
const base = Array.from({ length: 340 }, (_, i) => Math.round(850 + 25 * Math.sin(i / 4) + 14 * gauss())), rmssd = (x) => timeDomain(artifactCheck(x).rrClean).rmssd, clean = rmssd(base);
/** k-mal ab Schlag 100, alle step Schläge: n Schläge zu früh, danach die Pause */
const early = (k, step, n = 1) => { const x = [...base]; for (let j = 0; j < k; j++) { const i = 100 + step * j, sum = x.slice(i, i + n + 1).reduce((a, b) => a + b); for (let q = 0; q < n; q++) x[i + q] = Math.round(x[i + q] * 0.6); x[i + n] = sum - x.slice(i, i + n).reduce((a, b) => a + b); } return x; };
const gap = (n) => { const x = [...base]; x.splice(150, n, x.slice(150, 150 + n).reduce((a, b) => a + b)); return x; };

describe('Extraschläge in Folge', () => {
  it.each([['jeder zweite Schlag, 20-mal', early(20, 2), 20], ['jeder zweite Schlag, 60-mal', early(60, 2), 60], ['zwei direkt hintereinander, 8-mal', early(8, 12, 2), 16], ['jeder dritte Schlag', early(30, 3), 30]])('%s: RMSSD bleibt wie ohne', (_, x, n) => {
    expect(timeDomain(x).rmssd).toBeGreaterThan(3 * clean); expect(Math.abs(rmssd(x) / clean - 1)).toBeLessThan(0.1); expect(artifactCheck(x).art.ectopic).toHaveLength(n);
  });
  it('normale Folge, tiefe Atmung und ein doppelt gezählter Schlag gelten nicht als Serie', () => {
    expect(findRuns(Float64Array.from(base))).toEqual([]); expect(findRuns(Float64Array.from(base, (v, i) => v + 120 * Math.sin(i * 1.3)))).toEqual([]);
    const x = [...base]; x.splice(150, 1, x[150] * 0.45, x[150] * 0.55); x[152] = 930; expect(findRuns(Float64Array.from(x))).toEqual([]);
  });
});
describe('Mehrere Schläge als einer gemeldet', () => {
  it.each([2, 3, 4, 5])('%i Schläge: RMSSD bleibt wie ohne, die Stelle ist markiert', (n) => {
    const a = artifactCheck(gap(n)); expect(Math.abs(timeDomain(a.rrClean).rmssd / clean - 1)).toBeLessThan(0.1); expect(a.art.missed).toEqual([150]); expect(a.rrClean).toHaveLength(340);
  });
  it('lange Lücken bleiben, wie sie sind (dafür gibt es gapMask)', () => { expect(splitMissed(Float64Array.from(gap(9))).missed).toEqual([]); });
});
