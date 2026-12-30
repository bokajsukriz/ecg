import { it, expect } from 'vitest';
import { PulseTrace, pulseRange, pulseCurveSvg, PC } from '../../docs/pulsecurve.js';

/** Schläge mit Atemschwankung; Pakete je Sekunde mit schwankender Verspätung. Gibt die wahren Zeiten zurück */
function run(tr, { to, lateness, skip = () => false }) {
  const beats = []; let t = 5;
  while (t < to) { const rr = 60 / (65 + 8 * Math.sin(2 * Math.PI * t / 10)); t += rr; beats.push([t, rr * 1000]); }
  for (let s = 6, k = 0; s < to; s++, k++) { const now = s + lateness(k); const p = beats.filter(([x]) => x > s - 1 && x <= s && !skip(x)).map(([, rr]) => rr); tr.push(p, now); }
  return beats;
}
it('Schläge liegen trotz verspäteter Pakete auf der richtigen Zeit', () => {
  const tr = new PulseTrace(), beats = run(tr, { to: 60, lateness: (k) => [0.05, 0.4, 0.9, 0.2][k % 4] });
  const [r] = tr.runs(20); expect(tr.runs(20)).toHaveLength(1);
  for (const [t, v] of r) { const b = beats.reduce((a, x) => (Math.abs(x[0] - t) < Math.abs(a[0] - t) ? x : a)); expect(Math.abs(b[0] - t)).toBeLessThan(0.3); expect(Math.abs(60000 / b[1] - v)).toBeLessThan(0.01); }
  expect(59 - r.at(-1)[0]).toBeLessThan(1.5); // der jüngste Schlag ist schon zu sehen
});
it('Funkaussetzer unterbricht die Kurve, die Zeiten danach stimmen wieder', () => {
  const tr = new PulseTrace(), beats = run(tr, { to: 60, lateness: () => 0.1, skip: (x) => x > 30 && x < 38 });
  const r = tr.runs(20); expect(r).toHaveLength(2);
  expect(r[0].at(-1)[0]).toBeLessThan(30.5); expect(r[1][0][0]).toBeGreaterThan(37.5);
  expect(Math.min(...beats.map(([t]) => Math.abs(t - r[1].at(-1)[0])))).toBeLessThan(0.3);
});
it('Aussetzer im Rhythmus macht keinen Zacken', () => {
  const tr = new PulseTrace();
  for (let i = 0; i < 40; i++) tr.push([i === 20 ? 2000 : 1000], i + (i >= 20 ? 1 : 0));
  expect(Math.min(...tr.runs(0)[0].map((p) => p[1]))).toBeGreaterThan(55);
});
it('Bild: kleinste Spanne, Atemkurve nur im Takt, ohne Daten ein Hinweis', () => {
  const runs = [[[90, 60], [95, 61], [100, 60]]], range = pulseRange(runs, null);
  expect(range.hi - range.lo).toBeCloseTo(PC.minSpan, 5);
  const breath = { key: 'p6', from: 80, to: 380 };
  const svg = pulseCurveSvg({ runs, range, now: 100, breath });
  expect(svg).toContain('pu-in'); expect(svg).toContain('bw-d'); expect(svg).not.toMatch(/NaN|style=/);
  expect(pulseCurveSvg({ runs, range, now: 100 })).not.toContain('pu-in');
  expect(pulseCurveSvg({ runs, range, now: 385, breath })).not.toContain('bw-d');
  expect(pulseCurveSvg({ runs: [], range: null, now: 3 })).toContain('warte auf Herzschläge');
});
