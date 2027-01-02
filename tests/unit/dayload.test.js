// Puls des Tages, 0–100, und getrennt davon die geistige Anstrengung. Alle Werte erfunden.
import { describe, it, expect } from 'vitest';
import { dayLoad, dayScores, points, coverage, offDays, mindMinutes, mindLoad } from '../../docs/dayload.js';
import { timeAt } from '../../docs/daycurve.js';
import { addDays } from '../../docs/survey.js';

const DAY = '2026-03-20', N = 144, awake = { from: 420, to: 1320 };
/** Wach 60–75, dazu extra(Feld) */
const mk = (extra = () => 0, acts = []) => ({ v: Array.from({ length: N }, (_, i) => (i < 42 || i >= 132 ? 50 : 60 + (i % 4) * 5 + extra(i))), last: 1, awake, acts });
const act = (from, min, s, name = 'Telefonat', day = DAY) => ({ act_name: name, act_min: min, act_strength: s, datetime: new Date(timeAt(day, from)).toISOString() });
const world = (own, n = 10, other = (i) => mk((x) => (x % 9 < i % 3 ? 4 : 0))) => new Map([[DAY, own], ...Array.from({ length: n }, (_, i) => [addDays(DAY, -1 - i), other(i)])]);

describe('Puls im Vergleich zu sonst', () => {
  it('üblicher Tag etwa 50, mehr Puls mehr Punkte, nie über 100', () => {
    const usual = dayLoad(world(mk((x) => (x % 9 < 1 ? 4 : 0))), DAY), busy = dayLoad(world(mk((i) => (i >= 60 && i < 84 ? 30 : 0))), DAY), max = dayLoad(world(mk(() => 90)), DAY);
    expect(Math.abs(usual.score - 50)).toBeLessThan(6); expect(usual.word).toBe('wie sonst'); expect(busy.score).toBeGreaterThan(usual.score + 10); expect(busy.word).toBe('deutlich mehr als sonst'); expect(max.score).toBeLessThanOrEqual(100);
    expect(dayLoad(world(mk(() => -12)), DAY)).toMatchObject({ score: 0, word: 'weniger als sonst' });
  });
  it('die Zahl kommt nur vom Puls: Einträge ändern sie nicht, weder am Tag selbst noch an den Vergleichstagen', () => {
    const rated = (i) => mk(() => 0, i < 8 ? [act(840, 120, 3, 'Telefonat', addDays(DAY, -1 - i))] : []), plain = dayLoad(world(mk(), 10, () => mk()), DAY);
    expect(dayLoad(world(mk(() => 0, [act(840, 60, 3)]), 10, () => mk()), DAY)).toEqual(plain); expect(dayLoad(world(mk(), 10, rated), DAY)).toEqual(plain); expect(plain.score).toBe(50);
    expect(points(mk(() => 0), 60)).toBeGreaterThan(0);
  });
  it('heute nur bis zum letzten Puls, verglichen mit derselben Uhrzeit', () => {
    const d = mk(); d.v = d.v.map((x, i) => (i < 72 ? x : null)); const l = dayLoad(world(d), DAY, { end: 72 });
    expect(l.gaps).toBe(false); expect(l.score).toBeLessThan(35); expect(l.hi).toBeLessThan(40); expect(['wie sonst', 'weniger als sonst']).toContain(l.word);
  });
  it('zu wenig Tage: keine Zahl, dann vorläufig, dann Vergleich; Einbruchstage zählen nicht', () => {
    expect(dayLoad(world(mk(), 2), DAY)).toMatchObject({ score: null, n: 2 }); expect(dayLoad(world(mk(), 5), DAY)).toMatchObject({ prelim: true, word: '', lo: null, n: 5 }); expect(dayLoad(world(mk(), 5), DAY).score).toBeGreaterThan(0);
    expect(dayLoad(world(mk(), 10), DAY, { normal: (k) => k < addDays(DAY, -5) }).n).toBe(5);
    expect(dayLoad(world({ ...mk(), last: null }), DAY)).toBeNull();
  });
  it('Belastung je Tag: gleiche Zahl wie über der Pulskurve, heute als Zwischenstand, Tage mit Lücken fehlen', () => {
    const day = (k, to = 1440, hole = false) => { const v = []; for (let m = 0; m < to; m += 2) if (!hole || m < 600 || m > 1000) v.push([timeAt(k, m), m < 420 ? 50 : 62 + ((m / 10 | 0) % 4) * 4]); return v; };
    const pulse = new Map(Array.from({ length: 12 }, (_, i) => { const k = addDays(DAY, -i); return [k, day(k, i ? 1440 : 800, i === 3)]; }));
    const r = dayScores({ pulse, watch: [], bad: new Set([addDays(DAY, -2)]), today: DAY, from: addDays(DAY, -6) });
    expect([...r.keys()].sort()).toEqual([6, 5, 4, 2, 1, 0].map((i) => addDays(DAY, -i))); expect(r.get(DAY).part).toBe(true); expect(r.get(DAY).score).toBeLessThan(45); expect(r.get(addDays(DAY, -1))).toEqual({ score: 50, part: false });
  });
  it('Lücken: Hinweis, kein Vergleich, und als Vergleichstag ungeeignet', () => {
    const d = mk(); d.v = d.v.map((x, i) => (i > 70 && i < 110 ? null : x)); expect(coverage(d)).toBeLessThan(0.6);
    expect(dayLoad(world(d), DAY)).toMatchObject({ gaps: true, word: '' }); expect(dayLoad(world(mk(), 10, () => d), DAY).n).toBe(0);
  });
});

describe('Kopf und Gefühle, getrennt vom Puls', () => {
  const mind = (n) => n !== 'Haushalt', before = addDays(DAY, -1);
  it('nur Geistiges, Gleichzeitiges einmal mit der höheren Stufe, unbewertet getrennt', () => {
    expect(mindMinutes([act(600, 60, 1), act(630, 60, 3, 'Arbeit'), act(600, 300, 3, 'Haushalt'), act(900, 15, null)], [], mind)).toEqual({ min: 105, by: [15, 30, 0, 60] });
  });
  it('über Mitternacht: jeder Tag bekommt seinen Teil', () => {
    const e = act(1410, 90, 2, 'Arbeit', before); expect(mindMinutes([e], [], mind).min).toBe(30); expect(mindMinutes([], [e], mind)).toEqual({ min: 60, by: [0, 0, 60, 0] });
  });
  it('Vergleich nur mit Tagen, an denen etwas eingetragen ist, ab 5; ein kurzer Eintrag ändert nichts an den anderen Tagen', () => {
    const on = (n) => new Map([[DAY, [act(600, 120, 3)]], ...Array.from({ length: n }, (_, i) => { const k = addDays(DAY, -2 - 2 * i); return [k, [act(600, i ? 60 : 5, 2, 'Telefonat', k)]]; })]);
    expect(mindLoad(on(4), DAY, { mind }).usual).toBeNull(); expect(mindLoad(on(7), DAY, { mind })).toMatchObject({ min: 120, n: 7, usual: 60 });
    expect(mindLoad(on(7), DAY, { mind, normal: (k) => k > addDays(DAY, -9) }).usual).toBeNull(); expect(mindLoad(on(7), addDays(DAY, -1), { mind })).toBeNull();
  });
  it('kein Vergleich mit Einbruch, Infekt und den 3 Tagen danach, auch bei früheren „Crash/PEM“-Einträgen', () => {
    const row = (datum, x) => ({ kind: 'day', datum, ...x }), off = offDays([row('2026-02-27', { einbruch: 1 }), row('2026-03-10', { infekt: 1 }), row('2026-03-15', { einbruch: 0, infekt: 0 })]);
    expect([...off]).toEqual(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02', '2026-03-10', '2026-03-11', '2026-03-12', '2026-03-13']);
  });
});
