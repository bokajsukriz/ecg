import { describe, it, expect } from 'vitest';
import { standTest } from '../../docs/analysis/hrv.js';
import { hrRiseFor, orthoBp, BP_PLAN, STAND_S } from '../../docs/analysis/orthostase.js';

const bp = (...a) => a.map(([min, sys, dia]) => ({ min, sys, dia }));
describe('Blutdruck im Stehtest', () => {
  it('Bezug ist liegend am Ende; Anfang und Ende werden beide gezeigt, Anfang allein dient als Ersatz', () => {
    const r = orthoBp(bp([-1, 126, 82], [0, 118, 78], [1, 110, 76]));
    expect(r.rows.map((x) => x.label)).toEqual(['liegend, Anfang', 'liegend, Ende', 'nach 1 min']);
    expect(r.rows[2]).toMatchObject({ dsys: -8, ddia: -2 }); // gegen 118/78, nicht gegen 126/82
    expect(r.rows[0].dsys).toBeNull();
    const only = orthoBp(bp([-1, 120, 80], [1, 97, 74], [3, 96, 74]));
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
    expect(orthoBp(bp([0, 120, 80], [1, 116, 69], [3, 115, 70])).oh).toBe('frueh');
    expect(orthoBp(bp([0, 120, 80], [3, 101, 71])).oh).toBeNull();
  });
  it('Abfall erst nach 5 min: verzögert', () => {
    expect(orthoBp(bp([0, 120, 80], [1, 118, 80], [5, 96, 70], [7, 98, 71])).oh).toBe('verzoegert');
  });
  it('ein einzelner knapper Wert ist nur „möglich“; ein deutlicher Einzelwert zählt', () => {
    const r = orthoBp(bp([0, 120, 80], [1, 118, 80], [3, 98, 76], [5, 117, 79]), { anstieg_letzte3: 34 });
    expect(r).toMatchObject({ oh: null, maybe: true }); expect(r.msgs.join(' ')).toMatch(/Möglicher Blutdruckabfall: nur ein Wert \(98\/76, nach 3 min\)/); expect(r.msgs.join(' ')).not.toMatch(/ohne Blutdruckabfall|kein Blutdruckabfall/);
    expect(orthoBp(bp([0, 120, 80], [1, 88, 60], [3, 115, 78]))).toMatchObject({ oh: 'frueh', maybe: false });
  });
  it('Pulsschwelle nach Alter: 12–19 Jahre 40/min, sonst 30/min', () => {
    expect([null, 11, 12, 19, 20, 45].map(hrRiseFor)).toEqual([30, 30, 40, 40, 30, 30]);
    const b = bp([0, 120, 80], [3, 118, 82]); expect(orthoBp(b, { anstieg_letzte3: 34 }, 40).potsHr).toBe(false); expect(orthoBp(b, { anstieg_letzte3: 34 }).potsHr).toBe(true);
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
    expect(r.msgs.join(' ')).toMatch(/Pulskriterium.*POTS.*ärztliche Abklärung/);
  });
  it('standTest: Mittel der letzten 3 min nur nach ≥ 590 s Stehen', () => {
    const mk = (stehen) => { const rr = []; let t = 0; while (t < 300 + stehen) { const hr = t < 300 ? 60 : 90; rr.push(60000 / hr); t += 60 / hr; } return rr; };
    const full = standTest(mk(600), 300), short = standTest(mk(400), 300);
    expect(full.puls_letzte3).toBeCloseTo(90, 0); expect(full.anstieg_letzte3).toBeCloseTo(30, 0);
    expect(short.puls_letzte3).toBeNaN();
  });
});

import { leanTest, smoothHr, ratio3015 } from '../../docs/analysis/stehtest.js';
import { leanBlock } from '../../docs/views.js';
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
    expect(l.headline).toContain('unter den üblichen Schwellen');
    expect(l.headline).toContain('schließt eine Kreislaufstörung im Stehen nicht aus');
  });
  it('Puls +35 ohne Blutdruckabfall: Pulskriterium, erst beim zweiten Mal auffällig', () => {
    const l = run(35, [[1, 125, 80, 360], [3, 118, 78, 480], [10, 119, 79, 870]]);
    expect(l).toMatchObject({ status: 'grenz', badge: 'bitte wiederholen', single: true });
    expect(l.headline).toContain('POTS'); expect(l.headline).toContain('Beschwerden im Stehen zählen mehr'); expect(l.headline).not.toContain('jeder dritte');
    expect(leanBlock(l)).toContain('bitte wiederholen'); expect(leanBlock(l, { again: true })).toContain('wiederholt auffällig');
  });
  it('Blutdruckabfall ≥ 20 systolisch innerhalb von 3 min: auffällig', () => {
    const l = run(20, [[1, 99, 72, 360], [3, 96, 70, 480]]);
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
  const good = [[1, 125, 80, 360], [3, 118, 78, 480], [10, 119, 79, 870]];
  const at = (rr, stand, more = {}) => leanTest({ rrClean: rr, standAt: 300, stand: standTestFor(rr), bpList: bpl(...lie, ...stand), rmssdLie: 40, ...more });
  it('vorzeitig beendet (90 s, 3 min, 8:40): nie „ok“, auch mit Blutdruck', () => {
    for (const s of [85, 175, 515]) {
      const l = at(series(15, 300, s), good);
      expect(l.status).toBe('offen');
      expect(l.headline).toMatch(/keine Entwarnung|Zu kurz gestanden/);
    }
  });
  it('rascher Pulsabfall im Stehen wird gemeldet und ist nie „ok“', () => {
    const rr = []; let t = 0;
    while (t < 905) { const v = 60000 / (t < 300 ? 60 : t < 780 ? 80 : 42); rr.push(v); t += v / 1000; }
    const l = at(rr, good);
    expect(l.status).toBe('grenz'); expect(l.badge).toBe('Pulsabfall'); expect(l.headline).toMatch(/rasch ab \(bei [78]:\d\d auf \d\d\/min\)/);
    // langsames Schwanken und die normale Spitze gleich nach dem Aufstehen lösen nichts aus
    const wav = []; t = 0;
    while (t < 905) { const v = 60000 / (t < 300 ? 60 : t < 325 ? 100 : 80 + 6 * Math.sin(t / 25)); wav.push(v); t += v / 1000; }
    expect(at(wav, good).badge).toBeNull();
  });
  it('Abbruch wegen Beschwerden ist auffällig, unabhängig von Puls und Blutdruck', () => {
    const l = at(series(15, 300, 200), good, { abort: 'beschwerden' });
    expect(l.status).toBe('auff'); expect(l.headline).toContain('wegen Beschwerden beendet');
  });
  it('Beschwerden beim Stehen oder danach: nie „ok“; „keine“ zählt nicht als Beschwerde', () => {
    const rr = series(20);
    expect(at(rr, good, { sym: { during: ['Schwindel'], after: [] } })).toMatchObject({ status: 'grenz', badge: 'Beschwerden' });
    expect(at(rr, good, { sym: { during: ['keine'], after: ['Schwäche'] } }).headline).toContain('Schwäche');
    expect(at(rr, good, { sym: { during: ['keine'], after: ['keine'] } }).status).toBe('ok');
  });
  it('ein einzelner Blutdruckwert genügt nicht für „kein Abfall“', () => {
    const l = run(20, [[10, 119, 79, 870]]);
    expect(l.status).toBe('offen'); expect(l.headline).toContain('nur einem Teil');
  });
  it('sehr hohe und niedrige Werte bekommen einen Hinweis, auch ohne Abfall', () => {
    const rr = series(20), list = (a, b) => ({ bpList: bpl([0, ...a, 250], [1, ...b, 360], [5, ...b, 600]) });
    const hi = at(rr, [], list([205, 115], [200, 112])); expect(hi.status).toBe('auff'); expect(hi.alerts[0]).toContain('112');
    const lo = at(rr, [], list([92, 58], [84, 52])); expect(lo.status).toBe('grenz'); expect(lo.alerts[0]).toMatch(/Niedriger Blutdruck/);
    expect(at(rr, good).alerts).toEqual([]);
  });
  it('möglicher Abfall: „bitte wiederholen“ statt „auffällig“, mit Beschwerden abklären', () => {
    const one = [[1, 98, 74, 360], [3, 118, 78, 480], [10, 119, 79, 870]], rr = series(20);
    expect(at(rr, one)).toMatchObject({ status: 'grenz', badge: 'bitte wiederholen' }); expect(at(rr, one).headline).toContain('nur in einer Messung');
    expect(at(rr, one, { sym: { during: ['Schwindel'], after: [] } }).headline).toContain('ärztlich abklären');
    expect(at(series(35), one)).toMatchObject({ status: 'auff' }); expect(at(series(35), one).headline).toContain('mit möglichem Blutdruckabfall');
  });
  it('kurze Spitze gleich nach dem Aufstehen ist nicht „grenzwertig“, eine spätere schon; Schwelle 40 bei Jugendlichen', () => {
    const mk = (hr) => { const rr = []; let t = 0; while (t < 905) { const v = 60000 / hr(t - 300); rr.push(v); t += v / 1000; } return rr; };
    const early = at(mk((s) => (s < 0 ? 60 : s < 60 ? 95 : 78)), good); expect(early.status).toBe('ok'); expect(early.headline).toContain('Anfangs stieg er kurz höher');
    expect(at(mk((s) => (s < 0 ? 60 : s > 240 && s < 300 ? 95 : 78)), good).status).toBe('grenz');
    expect(at(series(34), good, { limit: 40 })).toMatchObject({ status: 'ok', limit: 40, plot: { hrRise: 40 } }); expect(at(series(34), good)).toMatchObject({ status: 'grenz', single: true });
    expect(at(series(34), good, { morning: true }).headline).toContain('Morgens erreicht das auch etwa jeder dritte Gesunde'); expect(at(series(34), good, { sym: { during: ['Schwindel'], after: [] } }).status).toBe('auff');
  });
  it('30:15-Quotient ist ohne Schlagfolge NaN', () => {
    expect(ratio3015(series(0), 300)).toBeCloseTo(1, 1);
  });
});
