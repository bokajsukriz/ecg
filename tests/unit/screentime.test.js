import { describe, it, expect } from 'vitest';
import { perDay as sums, toDays, byApp, isSkipped, totalDone, eveDone, withScreen, screenStates, eveningHrv, parseBackup, BACKUP_FORMAT } from '../../docs/screentime.js';
import { addDays } from '../../docs/survey.js';
// Alle Werte erfunden.
const perDay = (r, out) => sums(toDays(r), out);
const T = (s) => new Date(s).getTime(), min = 60000;
describe('Bildschirmzeit je Tag', () => {
  it('erster, unvollständiger Tag entfällt; Mitternacht teilt die Tagessumme, nicht Abend und Phase', () => {
    const r = perDay({ first: T('2026-03-01T15:00'), now: T('2026-03-03T12:00'), on: [[T('2026-03-01T16:00'), T('2026-03-01T17:00')], [T('2026-03-02T20:30'), T('2026-03-02T21:15')], [T('2026-03-02T23:30'), T('2026-03-03T00:40')]] });
    expect(r.map((d) => d.date)).toEqual(['2026-03-02', '2026-03-03']);
    expect(r[0]).toMatchObject({ total: 75 * 60, eve: 85 * 60, long: 70 * 60, longs: 2 });
    expect(r[1]).toMatchObject({ total: 40 * 60, eve: 0, long: 0 });
    expect([totalDone(r[0]), eveDone(r[0]), totalDone(r[1])]).toEqual([true, true, false]);
  });
  it('kurze Unterbrechungen trennen eine Phase nicht und zählen nicht mit', () => {
    const a = T('2026-03-02T10:00'), r = perDay({ first: T('2026-03-01T10:00'), now: T('2026-03-02T20:00'), on: [[a, a + 20 * min], [a + 24 * min, a + 35 * min], [a + 40 * min, a + 50 * min]] });
    expect(r[0]).toMatchObject({ total: 41 * 60, long: 31 * 60, longs: 1 });
  });
  it('Tage der Zeitumstellung, Abend bis 4 Uhr offen, nichts aufgezeichnet', () => {
    expect(perDay({ first: null, now: T('2026-03-02T20:00'), on: [] })).toEqual([]);
    const r = perDay({ first: T('2026-03-27T10:00'), now: T('2026-03-30T03:00'), on: [] });
    expect(r.map((d) => [d.date, d.total, totalDone(d), eveDone(d)])).toEqual([['2026-03-28', 0, true, true], ['2026-03-29', 0, true, false], ['2026-03-30', 0, false, false]]);
  });
});
describe('Apps', () => {
  const a = T('2026-03-02T21:00'), M = 'com.getsomeheadspace.android', r = { first: T('2026-03-01T10:00'), now: T('2026-03-03T12:00'), on: [[a, a + 20 * min, 'a.b'], [a + 20 * min, a + 40 * min, M], [a + 40 * min, a + 55 * min, 'a.b']] };
  it('ausgenommene App: nicht am Tag, nicht am Abend, wirkt als Pause, bleibt aber sichtbar', () => {
    const out = (p) => isSkipped(p);
    expect(perDay(r)[0]).toMatchObject({ total: 55 * 60, eve: 55 * 60, long: 55 * 60, skipped: 0 });
    expect(perDay(r, out)[0]).toMatchObject({ total: 35 * 60, eve: 35 * 60, long: 20 * 60, longs: 0, skipped: 20 * 60 });
    expect(byApp(perDay(r, out), out)).toEqual([{ pkg: 'a.b', s: 2100, skip: false }, { pkg: M, s: 1200, skip: true }]);
  });
  it('Vorgabe und eigene Auswahl', () => {
    expect(['de.sevenmind.android', 'de.paispace', 'de.ekglogger.vorab', 'a.b', ''].map((p) => isSkipped(p))).toEqual([true, true, true, false, false]);
    expect([isSkipped(M, { [M]: false }), isSkipped('a.b', { 'a.b': true })]).toEqual([false, true]);
  });
});
describe('Vergleich', () => {
  const days = Array.from({ length: 31 }, (_, i) => ({ date: addDays('2026-05-01', i), state: 'none', crash: 0, night: null }));
  const scr = days.slice(0, 30).map((d, i) => ({ date: d.date, at: T('2026-07-01T00:00'), total: 7200, eve: i % 2 ? 6000 : 600, long: 1800, longs: 0 }));
  it('Nacht-HRV steht am Folgetag; Abende im Einbruch zählen nicht', () => {
    const d = days.map((x, i) => ({ ...x, night: i % 2 ? 50 : 40 })); // Folgetag eines ungeraden Tages ist gerade
    expect(eveningHrv(withScreen(d, scr))).toMatchObject({ n: 30, cut: 55, more: { n: 15 }, less: { n: 15 }, ok: true });
    expect(eveningHrv(withScreen(d, scr)).more.hrv).toBeCloseTo(40); expect(eveningHrv(withScreen(d, scr)).less.hrv).toBeCloseTo(50);
    d[3] = { ...d[3], state: 'crash', crash: 1 };
    expect(eveningHrv(withScreen(d, scr)).more.n).toBe(14);
  });
  it('gleiche Abende: kein Vergleich', () => expect(eveningHrv(withScreen(days.map((d) => ({ ...d, night: 40 })), scr.map((s) => ({ ...s, eve: 0 })))).ok).toBe(false));
  it('3 Tage vor einem Einbruch', () => {
    const d = days.map((x, i) => (i === 20 || i === 21 ? { ...x, state: 'crash', crash: 1 } : x)), s = scr.map((x, i) => (i >= 17 && i < 20 ? { ...x, total: 14400 } : x));
    const r = screenStates(withScreen(d, s))[0];
    expect(r.before).toEqual({ n: 3, v: 240 }); expect(r.crash).toMatchObject({ n: 2, v: null }); expect(r.calm.v).toBeGreaterThan(120);
  });
});
it('Backup: Unbekanntes entfällt', () => {
  const ok = { date: '2026-03-02', at: 1772000000000, seg: [[60, 30, 'a.b']] };
  const p = (o) => parseBackup(JSON.stringify({ format: BACKUP_FORMAT, format_version: 1, ...o }));
  expect(p({ days: [{ ...ok, app: 'x', seg: [...ok.seg, [-1, 2, 'a'], [1, 2, '<b>'], 7] }, { ...ok, date: '<b>' }, null], apps: { 'a.b': 'Lesen', '<b>': 'x', c: 1 }, skip: { 'a.b': true, d: 'ja' } })).toEqual({ days: [ok], apps: { 'a.b': 'Lesen' }, skip: { 'a.b': true } });
  expect(() => parseBackup('{}')).toThrow();
});
