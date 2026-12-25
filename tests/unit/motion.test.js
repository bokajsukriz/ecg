import { describe, it, expect } from 'vitest';
import { StandDetector, MotionMeter } from '../../docs/motion.js';
import { parseAccFrame } from '../../docs/ble.js';

/** Sekunden Samples mit Schwerkraft entlang g(t) (mG) und kleinem Rauschen */
function feed(det, sec, g) {
  const fs = 25, out = [];
  let seed = 7; const r = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed / 0x7fffffff - 0.5) * 30; };
  const t0 = det.t;
  for (let i = 0; i < sec * fs; i++) { const v = g(t0 + i / fs); out.push([v[0] + r(), v[1] + r(), v[2] + r()]); }
  det.push(out);
}
const lying = () => [0, 0, 1000];
const rise = (t0) => (t) => { const a = (Math.max(0, Math.min(1, (t - t0) / 2)) * Math.PI) / 2; return [1000 * Math.sin(a), 0, 1000 * Math.cos(a)]; };

describe('Aufstehen aus dem Beschleunigungssensor', () => {
  it('Liegen bleibt unerkannt, auch wenn man sich leicht bewegt', () => {
    const d = new StandDetector(); feed(d, 40, lying); d.arm(); expect(d.armed).toBe(true);
    feed(d, 60, (t) => [200 * Math.sin(t), 100, 980]); // wenige Grad
    expect(d.triggered).toBe(false);
  });
  it('Aufstehen nach der Liegezeit wird erkannt, Beginn auf etwa 1 s genau', () => {
    const d = new StandDetector(), t0 = 75; feed(d, 60, lying); d.arm();
    feed(d, 40, rise(t0));
    expect(d.triggered).toBe(true);
    const onset = d.t - d.onsetAgo();
    expect(onset).toBeGreaterThan(t0 - 0.5); expect(onset).toBeLessThan(t0 + 1.5);
  });
  it('Bewegung vor dem Scharfstellen zählt nicht (Aufstehen schon vor Ende der Liegezeit: Ausgangslage ist dann schon gedreht)', () => {
    const d = new StandDetector(); feed(d, 60, lying); feed(d, 30, rise(60)); d.arm();
    feed(d, 30, rise(60));
    expect(d.triggered).toBe(false);
  });
  it('kurzes Antippen oder Umgreifen (< 3 s) löst nicht aus', () => {
    const d = new StandDetector(); feed(d, 40, lying); d.arm();
    feed(d, 2, () => [1000, 0, 0]); feed(d, 30, lying);
    expect(d.triggered).toBe(false);
  });
  it('ACC-Frame (PMD, Frametyp 1) wird gelesen', () => {
    const dv = new DataView(new ArrayBuffer(10 + 12)); dv.setUint8(0, 2); dv.setBigUint64(1, 5n, true); dv.setUint8(9, 1);
    [10, -20, 1000, -5, 6, 990].forEach((v, i) => dv.setInt16(10 + 2 * i, v, true));
    expect(parseAccFrame(dv)).toEqual({ ts: 5n, samples: [[10, -20, 1000], [-5, 6, 990]] });
    dv.setUint8(0, 0); expect(parseAccFrame(dv)).toBeNull();
  });
});

describe('Bewegung je Sekunde', () => {
  const run = (sec, g) => {
    const m = new MotionMeter(), out = []; let seed = 7;
    const r = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed / 0x7fffffff - 0.5) * 30; };
    for (let i = 0; i < sec * 25; i++) { const v = g(i / 25); out.push(...m.push([[v[0] + r(), v[1] + r(), v[2] + r()]])); }
    return out;
  };
  it('Stillliegen mit tiefer Atmung (Kippen um ±4° bei 6/min) und Herzstoß ist keine Bewegung', () => {
    const out = run(60, (t) => { const a = 0.07 * Math.sin(2 * Math.PI * 0.1 * t); return [1000 * Math.sin(a), 15 * Math.sin(2 * Math.PI * 1.2 * t), 1000 * Math.cos(a)]; });
    expect(out).toHaveLength(60); expect(out.some(Boolean)).toBe(false);
  });
  it('Gehen und Aufstehen sind Bewegung, auch wenn die Pakete beliebig geteilt sind', () => {
    expect(run(20, (t) => [1000 + 150 * Math.sin(2 * Math.PI * 1.8 * t), 0, 60 * Math.sin(2 * Math.PI * 0.9 * t)]).every(Boolean)).toBe(true);
    expect(run(10, rise(4)).filter(Boolean)).toHaveLength(2);
  });
});
