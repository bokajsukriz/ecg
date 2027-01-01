import { it, expect } from 'vitest';
import { dimSvg, softPath, waveRuns, DIM } from '../../docs/dimview.js';

const range = { lo: 60, hi: 72 }, size = { w: 390, h: 300 };
const dot = (s) => Object.fromEntries([...s.match(/<circle[^>]*>/)[0].matchAll(/(cx|cy|r)="([\d.-]+)"/g)].map(([, k, v]) => [k, Number(v)]));
it('nur Linie und Punkt, keine Zahlen; der Punkt sitzt auf dem letzten Schlag', () => {
  const s = dimSvg({ runs: [[[70, 61], [71, 66]], [[90, 70], [99, 66], [100, 72]]], range, now: 100, fill: 0, ...size });
  expect(s).not.toContain('<text'); expect(s).not.toContain('style='); expect(s.match(/<path/g)).toHaveLength(1);
  expect(s.match(/ d="([^"]*)"/)[1].match(/M/g)).toHaveLength(2); // Lücke bleibt Lücke
  const d = dot(s); expect(d.r).toBe(DIM.r); expect(d.cx).toBeCloseTo(390 * 40 / 44, 0); expect(d.cy).toBeLessThan(20);
});
it('der Punkt wächst beim Einatmen; ohne Takt bleibt er klein', () => {
  const r = (fill) => dot(dimSvg({ runs: [[[99, 65], [100, 66]]], range, now: 100, fill, ...size })).r;
  expect([r(null), r(0), r(1)]).toEqual([DIM.r, DIM.r, DIM.r + DIM.grow]);
});
it('ohne Herzschläge bleibt es leer', () => { expect(dimSvg({ runs: [], range: null, now: 5, ...size })).not.toMatch(/path|circle/); });
it('Atemkurve: Beginn bei 0, nie länger als das Fenster, endet jetzt', () => {
  expect(waveRuns('p6', 0)[0].at(-1)).toEqual([0, 0]);
  const [run] = waveRuns('p6', 100); expect(run[0][0]).toBe(100 - DIM.wave); expect(run.at(-1)[0]).toBe(100);
  expect(Math.max(...run.map((p) => p[1]))).toBeGreaterThan(0.98);
});
it('weiche Linie geht genau durch Anfang und Ende', () => { expect(softPath([[0, 1], [5, 9], [10, 2]])).toBe('M0.0 1.0Q5.0 9.0 7.5 5.5L10.0 2.0'); expect(softPath([[3, 4]])).toBe('M3.0 4.0'); });
