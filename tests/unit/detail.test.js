import { describe, it, expect } from 'vitest';
import { within, periodStats, rank, kinds, around, recovery, streak } from '../../docs/detail.js';
import { dayCurve, phases, screenNow } from '../../docs/screentime.js';
import { valueHtml, VALUES } from '../../docs/detailview.js';
import { addDays } from '../../docs/survey.js';
// Alle Werte erfunden.
const today = '2026-03-31', base = { lo: 56, hi: 60, v: 58 };
/** n Tage bis heute; crash: Abstände zu heute */
const mk = (n, v, crash = []) => Array.from({ length: n }, (_, i) => { const a = n - 1 - i, c = crash.includes(a); return { date: addDays(today, -a), rhr: v(a, c), crash: c ? 1 : 0, state: c ? 'crash' : 'none' }; });
const ser = (days) => days.map((d) => ({ date: d.date, v: d.rhr }));
describe('Zeitraum', () => {
  const s = ser(mk(70, (a) => (a < 30 ? 58 : 62)));
  it('7 und 30 Tage samt heute, alles, Zeitraum davor', () => {
    expect([within(s, '7', today).length, within(s, '30', today).length, within(s, '', today).length]).toEqual([7, 30, 70]);
    expect(within(s, '7', today, 1).map((d) => d.date)).toEqual([13, 12, 11, 10, 9, 8, 7].map((a) => addDays(today, -a))); expect(within(s, '', today, 1)).toEqual([]);
  });
  it('Kennzahlen; Vergleich nur mit genug Tagen in beiden Zeiträumen', () => {
    expect(periodStats(s, { key: 'rhr', range: '30', today, base })).toMatchObject({ n: 30, mean: 58, inside: 30, diff: -4 });
    expect(periodStats(s.slice(30), { key: 'rhr', range: '30', today, base }).diff).toBeNull();
    expect(periodStats(s, { key: 'rhr', range: '', today, base })).toMatchObject({ n: 70, inside: 30, diff: null });
    expect(periodStats(s, { key: 'rhr', range: '7', today, base: { n: 3 } }).inside).toBeNull();
    expect(periodStats([{ date: today, v: null }], { key: 'rhr', range: '7', today, base })).toEqual({ n: 0 });
  });
  it('Bildschirmzeit: darunter zählt wie im Bereich', () => {
    const low = ser(mk(7, () => 40)); expect(periodStats(low, { key: 'scr', range: '7', today, base }).inside).toBe(0); expect(periodStats(low, { key: 'scr', range: '7', today, base, calm: -1 }).inside).toBe(7);
  });
});
describe('Einordnung und Einbrüche', () => {
  it('Rang nur gegen normale Tage, ohne heute, Einbruch und die 3 Tage danach', () => {
    const d = mk(20, (a, c) => (c ? 80 : a % 2 ? 57 : 59), [10]);
    expect(rank(d, 'rhr', 58)).toEqual({ n: 15, higher: 7, lower: 8 }); expect(rank(d.slice(-6), 'rhr', 58)).toBeNull(); expect(rank(d, 'rhr', null)).toBeNull();
  });
  it('normal, Tag davor, Einbruch', () => {
    const k = kinds(mk(60, (a, c) => (c ? 66 : [11, 31, 51].includes(a) ? 61 : 58), [10, 30, 50]), 'rhr');
    expect(k).toMatchObject({ before: { n: 3, v: 61 }, crash: { n: 3, v: 66 }, few: true }); expect(kinds(mk(30, () => 58), 'rhr')).toBeNull();
  });
  it('Tage rund um den Beginn, höchstens drei, jüngster zuerst, Lücken bleiben null', () => {
    const d = mk(90, (a, c) => (a === 9 ? null : c ? 66 : 58), [10, 30, 50, 70]), e = around(d, 'rhr');
    expect(e.map((x) => x.date)).toEqual([10, 30, 50].map((a) => addDays(today, -a))); expect(e[0].v).toEqual([58, 58, 58, 66, null, 58, 58, 58, 58, 58]);
    expect(around(mk(5, (a, c) => (c ? 66 : null), [0]), 'rhr')).toEqual([]);
  });
  it('Rückkehr in den Bereich; Lücke, laufender Einbruch oder nie außerhalb: keine Aussage', () => {
    const f = (v, crash = [6, 5]) => recovery(mk(20, v, crash), 'rhr', base);
    expect(f((a, c) => (c || a >= 3 ? 66 : 58))).toEqual({ date: addDays(today, -5), days: 3 }); expect(f(() => 66)).toEqual({ date: addDays(today, -5), days: null });
    expect(f((a) => (a >= 5 || a === 3 ? 66 : 58))).toEqual({ date: addDays(today, -5), days: 3 }); // ein einzelner guter Tag (a = 4) zählt nicht
    expect(f((a) => (a >= 2 ? 66 : 58))).toEqual({ date: addDays(today, -5), days: null }); // zwei gute Tage reichen noch nicht
    expect(f((a) => (a === 4 ? null : a > 4 ? 66 : 58))).toBeNull(); expect(f(() => 58)).toBeNull(); expect(f(() => 66, [0])).toBeNull();
  });
  it('Reihe außerhalb auf derselben Seite', () => {
    expect(streak(mk(9, (a) => (a < 3 ? 63 : 50)), 'rhr', base)).toEqual({ n: 3, side: 1 }); expect(streak(mk(9, (a) => (a ? 58 : 63)), 'rhr', base)).toBeNull();
  });
  it('nach oben offen (Schlaf): mehr zählt wie im Bereich, weniger weiter nicht', () => {
    const hi = mk(20, () => 66, [6, 5]), lo = mk(20, () => 40, [6, 5]), o = [undefined, 1];
    expect(periodStats(ser(hi), { key: 'rhr', range: '7', today, base, calm: 1 }).inside).toBe(7); expect(streak(hi, 'rhr', base, ...o)).toBeNull(); expect(recovery(hi, 'rhr', base, ...o)).toBeNull();
    expect(periodStats(ser(lo), { key: 'rhr', range: '7', today, base, calm: 1 }).inside).toBe(0); expect(streak(lo, 'rhr', base, ...o)).toEqual({ n: 20, side: -1 });
  });
});
const D = Array.from({ length: 12 }, (_, i) => addDays(today, i - 11)), diary = D.map((date) => ({ date, state: 'none', crash: 0, night: 45 }));
const T = (k, h) => new Date(`${k}T${String(h).padStart(2, '0')}:00`).getTime();
const screen = { apps: { a: '<b>Lesen</b>', x: 'Musik' }, skip: { x: true }, days: D.map((date) => ({ date, at: date === today ? T(date, 12) : T(addDays(date, 1), 6), seg: [[9 * 3600, 1800, 'a'], [11 * 3600, 600, 'x'], ...(date === today ? [] : [[20 * 3600, 3600, 'a']])] })) };
describe('Bildschirm über den Tag', () => {
  const out = (p) => p === 'x';
  it('Kurve endet beim Abruf und passt zum Stand der Kachel', () => {
    const c = dayCurve(screen.days, diary, out), s = screenNow(screen.days, diary, out);
    expect(c.today.at(-1)).toEqual({ h: 12, v: 30 }); expect(c.today.at(-1).v).toBe(s.total); expect(c.band[12].hi).toBeCloseTo(s.base.total.hi); expect(c.band[24].hi).toBeCloseTo(s.full.total.hi);
    expect(dayCurve(screen.days.slice(-3), diary.slice(-3), out).band).toBeNull(); expect(dayCurve(screen.days.slice(0, -1), diary, out)).toBeNull();
  });
  it('Phasen: kurze Pausen trennen nicht, ausgenommene Apps schon', () => {
    expect(phases({ seg: [[0, 600, 'a'], [700, 600, 'a'], [1300, 900, 'x'], [2200, 660, 'a'], [9000, 60, 'a']] }, out)).toEqual([{ from: 0, s: 1200 }, { from: 2200, s: 660 }]);
  });
});
describe('Unterseite', () => {
  const watch = D.map((date) => ({ date, hrv: 45, sleep_hr: 58, rhr: 57, sleep_s: 25200, bb_max: 70, sleep_score: 80 }));
  it('jeder Wert, jeder Zeitraum: ohne NaN und undefined, Namen maskiert; auch ganz ohne Daten', () => {
    for (const k of Object.keys(VALUES)) for (const range of ['7', '30', '']) for (const o of [{ diary, watch, screen }, { diary: [], watch: [], screen: { days: [], apps: {}, skip: {} } }, { diary: diary.slice(-2), watch: watch.slice(-1), screen: { ...screen, days: screen.days.slice(-1) } }]) {
      const h = valueHtml(k, { ...o, range, today }); expect(h, `${k} ${range}`).not.toMatch(/NaN|undefined|Infinity|style=|null/); expect(h).not.toContain('<b>Lesen');
    }
  });
  it('Body Battery zeigt den Stand von heute', () => expect(valueHtml('bb_max', { diary, watch, today })).toContain('>70<'));
});
