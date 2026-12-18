import { describe, it, expect } from 'vitest';
import { standTest } from '../../docs/analysis/hrv.js';
import { orthoBp, BP_PLAN, STAND_S } from '../../docs/analysis/orthostase.js';

const bp = (...a) => a.map(([min, sys, dia]) => ({ min, sys, dia }));
describe('Blutdruck im Stehtest', () => {
  it('Bezug ist liegend am Ende; Anfang und Ende werden beide gezeigt, Anfang allein dient als Ersatz', () => {
    const r = orthoBp(bp([-1, 126, 82], [0, 118, 78], [1, 110, 76]));
    expect(r.rows.map((x) => x.label)).toEqual(['liegend, Anfang', 'liegend, Ende', 'nach 1 min']);
    expect(r.rows[2]).toMatchObject({ dsys: -8, ddia: -2 }); // gegen 118/78, nicht gegen 126/82
    expect(r.rows[0].dsys).toBeNull();
    const only = orthoBp(bp([-1, 120, 80], [3, 96, 74]));
    expect(only.oh).toBe('frueh'); expect(only.rows[0].label).toBe('liegend, Anfang');
  });
  it('Stehtest dauert immer 10 min; Abfragen liegend, 1, 3, 5, 10 min', () => {
    expect(STAND_S).toBe(600);
    expect(BP_PLAN.map((b) => b.min)).toEqual([-1, 0, 1, 3, 5, 7, 10]);
    // im Stehen höchstens 3 min Abstand zwischen den Empfehlungen
  });
  it('Abfall systolisch ≥ 20 innerhalb von 3 min: orthostatische Hypotonie (früh)', () => {
    const r = orthoBp(bp([0, 120, 80], [1, 98, 74], [3, 100, 76]));
    expect(r.oh).toBe('frueh');
    expect(r.rows[1]).toMatchObject({ dsys: -22, ddia: -6 });
  });
  it('Abfall diastolisch ≥ 10 zählt ebenfalls; 19/9 nicht', () => {
    expect(orthoBp(bp([0, 120, 80], [3, 115, 70])).oh).toBe('frueh');
    expect(orthoBp(bp([0, 120, 80], [3, 101, 71])).oh).toBeNull();
  });
  it('Abfall erst nach 5 min: verzögert', () => {
    expect(orthoBp(bp([0, 120, 80], [1, 118, 80], [5, 96, 70])).oh).toBe('verzoegert');
  });
  it('ohne Liegend-Wert keine Beurteilung; Müll wird verworfen', () => {
    const r = orthoBp(bp([1, 100, 70]));
    expect(r.oh).toBeNull(); expect(r.msgs[0]).toMatch(/Kein Blutdruck im Liegen/);
    expect(orthoBp([{ min: 0, sys: 70, dia: 90 }])).toBeNull();
    expect(orthoBp(null)).toBeNull();
  });
  it('Pulsanstieg ≥ 30 ohne Blutdruckabfall: Pulskriterium, keine Diagnose', () => {
    const r = orthoBp(bp([0, 120, 80], [3, 118, 82]), { anstieg_letzte3: 34, anstieg_10min: 30 });
    expect(r.potsHr).toBe(true);
    expect(r.msgs.join(' ')).toMatch(/Pulskriterium.*POTS.*Keine Diagnose/);
  });
  it('standTest: Mittel der letzten 3 min nur nach ≥ 590 s Stehen', () => {
    const mk = (stehen) => { const rr = []; let t = 0; while (t < 300 + stehen) { const hr = t < 300 ? 60 : 90; rr.push(60000 / hr); t += 60 / hr; } return rr; };
    const full = standTest(mk(600), 300), short = standTest(mk(400), 300);
    expect(full.puls_letzte3).toBeCloseTo(90, 0); expect(full.anstieg_letzte3).toBeCloseTo(30, 0);
    expect(short.puls_letzte3).toBeNaN();
  });
});

import { leanTest, smoothHr, ratio3015 } from '../../docs/analysis/stehtest.js';
describe('Stehtest-Einordnung (leanTest)', () => {
  /** RR-Folge: liegend 60/min bis standAt, danach Puls +rise/min, 10 min Stehen */
  const series = (rise, standAt = 300, standS = 600) => {
    const rr = []; let t = 0;
    while (t < standAt + standS + 5) { const hr = t < standAt ? 60 : 60 + rise; const v = 60000 / hr; rr.push(v); t += v / 1000; }
    return rr;
  };
  const bpl = (...a) => a.map(([min, sys, dia, t]) => ({ min, sys, dia, t_s: t, label: '' }));
  const lie = [[-1, 118, 74, 40], [0, 120, 76, 250]];
  const run = (rise, stand, extra = []) => {
    const rr = series(rise);
    return leanTest({ rrClean: rr, standAt: 300, stand: standTestFor(rr), bpList: bpl(...lie, ...stand, ...extra), rmssdLie: 40 });
  };
  const standTestFor = (rr) => standTest(rr, 300);
  it('unauffällig: Puls +20, kein Blutdruckabfall', () => {
    const l = run(20, [[1, 125, 80, 360], [3, 118, 78, 480], [10, 119, 79, 870]]);
    expect(l.status).toBe('ok');
    expect(l.headline).toContain('nicht „gerissen“');
  });
  it('Puls +35 ohne Blutdruckabfall: auffällig (Pulskriterium)', () => {
    const l = run(35, [[1, 125, 80, 360], [3, 118, 78, 480], [10, 119, 79, 870]]);
    expect(l.status).toBe('auff');
    expect(l.headline).toContain('POTS');
  });
  it('Blutdruckabfall ≥ 20 systolisch innerhalb von 3 min: auffällig', () => {
    const l = run(20, [[1, 110, 72, 360], [3, 96, 70, 480]]);
    expect(l.status).toBe('auff');
    expect(l.headline).toContain('Blutdruckabfall');
  });
  it('ohne Blutdruck im Stehen: nicht vollständig einordenbar', () => {
    const l = run(20, []);
    expect(l.status).toBe('offen');
  });
  it('Auswertung zählt nur 10 min Stehen, auch wenn die Aufnahme länger läuft', () => {
    const rr = series(20, 300, 700), s = standTest(rr, 300);
    expect(s.stehtest_min).toBe(10);
    expect(Math.round(s.anstieg_letzte3)).toBe(20);
  });
  it('geglätteter Puls und Blutdruckzeit relativ zum Aufstehen', () => {
    const rr = series(20), sm = smoothHr(rr, 300);
    expect(sm.t[0]).toBeLessThan(0);
    expect(Math.round(sm.hr[sm.hr.length - 1])).toBe(80);
    const l = run(20, [[1, 125, 80, 360]]);
    expect(l.plot.bp.find((b) => b.min === 1).t).toBe(60);
  });
  it('30:15-Quotient ist ohne Schlagfolge NaN', () => {
    expect(ratio3015(series(0), 300)).toBeCloseTo(1, 1);
  });
});
