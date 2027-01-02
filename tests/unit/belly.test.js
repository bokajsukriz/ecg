// Handy auf dem Bauch: nachgebildete Kippung mit Rauschen, Herzstoß und Drift → Atemzüge. Alle Werte erfunden.
import { describe, it, expect } from 'vitest';
import { bellyResult } from '../../docs/analysis/belly.js';

function sim({ deg = 2, inS = 4, outS = 6, n = 30, cue = { start: 20, inhale: 4, exhale: 6 }, pause = 0, lag = 0, sign = 1, vary = 0.1, seed = 7, jitter = 0.15, mess = null, tail = 5, sigh = false } = {}) {
  let s = seed; const R = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }, N = () => Math.sqrt(-2 * Math.log(R() + 1e-12)) * Math.cos(2 * Math.PI * R());
  const end = cue.start + 30 * (cue.inhale + cue.exhale), B = []; let t = cue.start + lag;
  for (let i = 0; i < n; i++) B.push({ t, a: inS + jitter * N(), b: outS + jitter * N(), d: deg * (1 + vary * N()) }), t = cue.start + lag + (i + 1) * (inS + outS);
  const S = { t: [], x: [], y: [], z: [] }; let k = 0, drift = 0;
  for (let i = 0; i < (end + tail) * 10; i++) {
    const at = i / 10; while (k < n - 1 && at >= B[k + 1].t) k++;
    const b = B[k], x = at - b.t, o = b.b * (1 - pause);
    let f = x < 0 ? 0 : x < b.a ? (1 - Math.cos(Math.PI * x / b.a)) / 2 : x < b.a + o ? (1 + Math.cos(Math.PI * (x - b.a) / o)) / 2 : 0;
    if (sigh && x >= 0 && x < 3) f = x < 2 ? 0.72 * (1 - Math.cos(Math.PI * x / 2)) / 2 : 0.72 + 0.28 * (1 - Math.cos(Math.PI * (x - 2))) / 2;
    drift += 0.01 * N();
    const th = (12 + sign * b.d * f + drift * 0.3) * Math.PI / 180;
    let v = [0.3 + 0.01 * N(), 9.81 * Math.sin(th) + 0.01 * N(), 9.81 * Math.cos(th) + 0.02 * Math.sin(at * 6.6) + 0.01 * N()];
    if (mess) v = mess(at, v);
    S.t.push(at); S.x.push(v[0]); S.y.push(v[1]); S.z.push(v[2]);
  }
  return bellyResult(S, { ...cue, end });
}

describe('Handy auf dem Bauch', () => {
  it('erkennt Atmen im Takt mit den richtigen Dauern, egal wie herum das Handy liegt', () => {
    for (const sign of [1, -1]) for (const deg of [1, 3]) {
      const r = sim({ sign, deg });
      expect(r.ok).toBe(true); expect(r.n).toBe(30); expect(r.breaths).toHaveLength(30); expect(r.on).toBeGreaterThanOrEqual(28);
      expect(Math.abs(r.exhale_s - 6)).toBeLessThan(0.4); expect(Math.abs(r.inhale_s - 4)).toBeLessThan(0.4);
      expect(r.even).toBe(true); expect(r.tip).toBe(null);
    }
  });
  it('auch der letzte Atemzug zählt, selbst wenn die Messung genau mit ihm endet', () => {
    for (const cut of [300, 1]) { const r = sim({ jitter: 0, tail: cut / 100 }); expect(r.breaths.at(-1).state).toBe('takt'); expect(r.breaths[0].state).toBe('takt'); }
  });
  it('rechnet auch bei anderen Tempi und beim Seufzen', () => {
    for (const [i, o] of [[6, 9], [3.43, 5.14]]) { const r = sim({ inS: i, outS: o, cue: { start: 20, inhale: i, exhale: o } }); expect(r.on).toBeGreaterThanOrEqual(27); expect(Math.abs(r.exhale_s - o)).toBeLessThan(0.5); }
    const r = sim({ sigh: true, inS: 3, outS: 6, jitter: 0, cue: { start: 20, inhale: 3, exhale: 6 } });
    expect(r.on).toBeGreaterThanOrEqual(27);
  });
  it('eine kleine Verzögerung nach dem Ton zählt noch als im Takt', () => { expect(sim({ lag: 0.6 }).on).toBeGreaterThanOrEqual(27); });
  it('zu kurzes Ausatmen ergibt den Tipp', () => {
    const r = sim({ inS: 5.1, outS: 4.9 });
    expect(r.on).toBeGreaterThanOrEqual(20); expect(r.exhale_s).toBeLessThan(5.3); expect(r.tip).toMatch(/Ausatmen etwas länger/);
  });
  it('falsches Tempo ist überwiegend nicht im Takt', () => {
    for (const [inS, outS, n] of [[2, 3, 62], [3, 4.4, 42], [5, 8, 24]]) { const r = sim({ inS, outS, n }); expect(r.on / r.n).toBeLessThan(0.4); }
  });
  it('wechselnder Ausschlag heißt ungleichmäßig', () => { expect(sim({ vary: 0.45 }).even).toBe(false); });
  it('Handy still auf dem Tisch ergibt kein Ergebnis', () => { const r = sim({ deg: 0 }); expect(r.ok).toBe(false); expect(r.why).toMatch(/zu schwach/); expect(r.on).toBe(0); });
  it('kurzes Verrutschen betrifft nur die Atemzüge darin, langes verwirft die Messung', () => {
    const slip = (a, b) => (t, v) => (t > a && t < b ? [7, 2, 6] : v);
    const r = sim({ mess: slip(100, 112) });
    expect(r.ok).toBe(true); expect(r.breaths.filter((x) => x.state === 'unklar').length).toBeLessThanOrEqual(4); expect(r.on).toBeGreaterThanOrEqual(24);
    const l = sim({ mess: slip(60, 220) }); expect(l.ok).toBe(false); expect(l.why).toMatch(/verrutscht/);
  });
  it('ohne oder mit zu wenigen Messwerten kein Ergebnis', () => {
    expect(bellyResult(null, { start: 0, inhale: 4, exhale: 6, end: 300 }).ok).toBe(false);
    expect(bellyResult({ t: [1, 2], x: [0, 0], y: [0, 0], z: [9, 9] }, { start: 0, inhale: 4, exhale: 6, end: 300 }).ok).toBe(false);
  });
  it('Kurve: Vorgabe und Bauch zwischen 0 und 1', () => {
    const c = sim().curve; expect(c.pts.length).toBeGreaterThan(150);
    for (const p of c.pts) for (const v of p.slice(1)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
  });
});
