// Anstrengung des Tages, 0–100. Alle Werte erfunden.
import { describe, it, expect } from 'vitest';
import { dayLoad, dayScores, points, coverage } from '../../docs/dayload.js';
import { timeAt } from '../../docs/daycurve.js';
import { addDays } from '../../docs/survey.js';

const DAY = '2026-03-20', N = 144, awake = { from: 420, to: 1320 };
/** Wach 60–75, dazu extra(Feld) */
const mk = (extra = () => 0, acts = []) => ({ v: Array.from({ length: N }, (_, i) => (i < 42 || i >= 132 ? 50 : 60 + (i % 4) * 5 + extra(i))), last: 1, awake, acts });
const act = (from, min, s, name = 'Telefonat', day = DAY) => ({ act_name: name, act_min: min, act_strength: s, datetime: new Date(timeAt(day, from)).toISOString() });
const world = (own, n = 10, other = (i) => mk((x) => (x % 9 < i % 3 ? 4 : 0))) => new Map([[DAY, own], ...Array.from({ length: n }, (_, i) => [addDays(DAY, -1 - i), other(i)])]);

describe('Anstrengung des Tages', () => {
  it('üblicher Tag etwa 50, mehr Puls mehr Punkte, nie über 100', () => {
    const usual = dayLoad(world(mk((x) => (x % 9 < 1 ? 4 : 0))), DAY), busy = dayLoad(world(mk((i) => (i >= 60 && i < 84 ? 30 : 0))), DAY), max = dayLoad(world(mk(() => 90)), DAY);
    expect(Math.abs(usual.score - 50)).toBeLessThan(6); expect(usual.word).toBe('wie sonst'); expect(busy.score).toBeGreaterThan(usual.score + 10); expect(busy.word).toBe('deutlich mehr als sonst'); expect(max.score).toBeLessThanOrEqual(100);
    expect(dayLoad(world(mk(() => -12)), DAY)).toMatchObject({ score: 0, word: 'weniger als sonst' });
  });
  it('Puls und Angabe zur selben Zeit zählen nicht doppelt, ruhiges Telefonat zählt über die Angabe', () => {
    const calm = 60, p = (d) => { const x = points(d, calm); return x.pulse + x.felt; }, high = (i) => (i >= 84 && i < 90 ? 60 : 0);
    expect(p(mk(high, [act(840, 60, 3)]))).toBeCloseTo(p(mk(high)), 6); expect(p(mk(high, [act(840, 60, 1)]))).toBeCloseTo(p(mk(high)), 6);
    const quiet = points(mk(() => 0, [act(840, 60, 3)]), calm); expect(quiet.felt).toBeGreaterThan(10); expect(quiet.by.get('Telefonat')).toBe(18);
    expect(points(mk(() => 0, [act(840, 60, null)]), calm).felt).toBe(0); // unbewertet
    expect(points(mk(() => -30, [act(840, 15, 2)]), calm).felt).toBeCloseTo(3, 6); // angebrochenes Feld anteilig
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
  it('Angaben zählen nur auf gleicher Grundlage: bei zu wenig bewerteten Tagen bleibt es beim Puls, unbewertete Tage werden nicht kleiner', () => {
    const own = mk(() => 0, [act(840, 60, 3)]), rated = (k) => (i) => mk(() => 0, i < k ? [act(840, 60, 3, 'Telefonat', addDays(DAY, -1 - i))] : []), plain = dayLoad(world(mk(), 10, rated(0)), DAY).score;
    for (const k of [0, 3]) expect(dayLoad(world(own, 10, rated(k)), DAY)).toMatchObject({ unrated: true, word: '', felt: 0, score: plain, top: [] });
    const l = dayLoad(world(own, 10, rated(4)), DAY); expect(l.unrated).toBe(false); expect(l.felt).toBeGreaterThan(0); expect(l.word).toBe('wie sonst'); expect(Math.abs(l.score - 50)).toBeLessThan(3);
    expect(dayLoad(world(mk(), 10, rated(8)), DAY)).toMatchObject({ unrated: false, score: plain });
  });
  it('Belastung je Tag: gleiche Zahl wie über der Pulskurve, heute als Zwischenstand, Tage mit Lücken fehlen', () => {
    const day = (k, to = 1440, hole = false) => { const v = []; for (let m = 0; m < to; m += 2) if (!hole || m < 600 || m > 1000) v.push([timeAt(k, m), m < 420 ? 50 : 62 + ((m / 10 | 0) % 4) * 4]); return v; };
    const pulse = new Map(Array.from({ length: 12 }, (_, i) => { const k = addDays(DAY, -i); return [k, day(k, i ? 1440 : 800, i === 3)]; }));
    const r = dayScores({ pulse, watch: [], acts: [], bad: new Set([addDays(DAY, -2)]), today: DAY, dayOf: () => '', from: addDays(DAY, -6) });
    expect([...r.keys()].sort()).toEqual([6, 5, 4, 2, 1, 0].map((i) => addDays(DAY, -i))); expect(r.get(DAY).part).toBe(true); expect(r.get(DAY).score).toBeLessThan(45); expect(r.get(addDays(DAY, -1))).toEqual({ score: 50, part: false });
  });
  it('Lücken: Hinweis, kein Vergleich, und als Vergleichstag ungeeignet', () => {
    const d = mk(); d.v = d.v.map((x, i) => (i > 70 && i < 110 ? null : x)); expect(coverage(d)).toBeLessThan(0.6);
    expect(dayLoad(world(d), DAY)).toMatchObject({ gaps: true, word: '' }); expect(dayLoad(world(mk(), 10, () => d), DAY).n).toBe(0);
  });
});
