// Gesamtbelastung des Tages, 0–100, aus Puls und geistiger Anstrengung. Alle Werte erfunden.
import { describe, it, expect } from 'vitest';
import { dayLoad, dayScores, points, coverage, offDays, mindOf, mindBook, isMind } from '../../docs/dayload.js';
import { timeAt } from '../../docs/daycurve.js';
import { addDays } from '../../docs/survey.js';

const DAY = '2026-03-20', N = 144, awake = { from: 420, to: 1320 };
/** Wach 60–75, dazu extra(Feld) */
const mk = (extra = () => 0) => ({ v: Array.from({ length: N }, (_, i) => (i < 42 || i >= 132 ? 50 : 60 + (i % 4) * 5 + extra(i))), last: 1, awake });
const act = (from, min, s, name = 'Telefonat', day = DAY) => ({ act_name: name, act_min: min, act_strength: s, datetime: new Date(timeAt(day, from)).toISOString() });
const world = (own, n = 10, other = (i) => mk((x) => (x % 9 < i % 3 ? 4 : 0))) => new Map([[DAY, own], ...Array.from({ length: n }, (_, i) => [addDays(DAY, -1 - i), other(i)])]);

describe('Gesamtbelastung: Anteil des Pulses', () => {
  it('üblicher Tag etwa 50, mehr Puls mehr Punkte, nie über 100', () => {
    const usual = dayLoad(world(mk((x) => (x % 9 < 1 ? 4 : 0))), DAY), busy = dayLoad(world(mk((i) => (i >= 60 && i < 84 ? 30 : 0))), DAY), max = dayLoad(world(mk(() => 90)), DAY);
    expect(Math.abs(usual.score - 50)).toBeLessThan(6); expect(usual.word).toBe('wie sonst'); expect(busy.score).toBeGreaterThan(usual.score + 10); expect(busy.word).toBe('deutlich mehr als sonst'); expect(max.score).toBeLessThanOrEqual(100);
    expect(dayLoad(world(mk(() => -12)), DAY)).toMatchObject({ score: 0, word: 'weniger als sonst' });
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

describe('Gesamtbelastung: Kopf und Gefühle kommen zum Puls dazu', () => {
  const before = addDays(DAY, -1), same = world(mk(), 10, () => mk()), pure = dayLoad(same, DAY);
  /** 10 gleiche Vergleichstage; an n davon 60 min mittel (12 Punkte); own: Einträge des gezeigten Tages */
  const load = (own = [], n = 6, o = {}, days = same) => dayLoad(days, DAY, { book: mindBook({ entries: [...own, ...Array.from({ length: n }, (_, i) => act(600, 60, 2, 'Telefonat', addDays(DAY, -1 - i)))], today: o.today, now: o.now }), ...o });
  it('geistig zählt zum Puls dazu, körperlich nicht noch einmal', () => {
    const a = load([act(600, 120, 2)]), b = load([act(600, 120, 3)]), calm = 65;
    expect(pure.score).toBe(50); expect(a.score).toBeGreaterThan(50); expect(b.score).toBeGreaterThan(a.score); expect(a.mind).toMatchObject({ min: 120, from: 'own', n: 6 });
    const p = points(mk(), calm); expect(a.score).toBe(Math.round(100 * (1 - 2 ** (-(p + 24) / (p + 12))))); expect(a.head).toBe(Math.round((a.score * 24) / (p + 24)));
    expect(load([act(600, 120, 2), act(600, 300, 3, 'Haushalt'), act(900, 60, 3, 'Duschen')])).toEqual(a);
    expect(isMind('Aufregung')).toBe(true); expect(isMind('Duschen')).toBe(false);
  });
  it('ein Tag ohne Einträge wirkt nicht leichter, und fehlende Einträge an den Vergleichstagen machen ihn nicht schwerer', () => {
    for (const n of [5, 6, 10]) { const l = load([], n); expect(l.score).toBe(50); expect(l.word).toBe('wie sonst'); expect(l.mind.from).toBe('usual'); expect(load([act(600, 60, 2)], n).score).toBe(50); }
  });
  it('ein Eintrag senkt die Zahl nie, mehr Einträge nie weniger', () => {
    let last = load().score; for (const min of [5, 30, 60, 90, 200, 600]) for (const s of [null, 1, 2, 3]) expect(load([act(480, min, s)]).score).toBeGreaterThanOrEqual(50);
    for (const min of [5, 60, 90, 200, 600]) { const x = load([act(480, min, 2)]).score; expect(x).toBeGreaterThanOrEqual(last); last = x; } expect(last).toBeGreaterThan(70); expect(last).toBeLessThanOrEqual(100);
  });
  it('unter 5 Tagen mit Bewertung nur Puls; von selbst eingetragene Anrufe ohne Bewertung machen einen Tag nicht bekannt', () => {
    const few = load([act(600, 200, 3)], 4); expect(few).toMatchObject({ score: 50, head: 0 }); expect(few.mind).toMatchObject({ from: null, n: 4, min: 200 });
    const calls = Array.from({ length: 9 }, (_, i) => act(600, 30, null, 'Telefonat', addDays(DAY, -1 - i))); expect(mindBook({ entries: calls }).usual(DAY)).toEqual({ n: 0, pts: null });
  });
  it('heute: üblicher Wert nur anteilig bis jetzt, was später liegt, zählt noch nicht, heute ist kein Vergleich', () => {
    const d = mk(); d.v = d.v.map((x, i) => (i < 72 ? x : null)); const days = world(d, 10, () => mk()), o = { today: DAY, now: 720, end: 72 }, none = load([], 6, o, days);
    const p = points(mk(), 65), q = points(mk(), 65, 72); expect(none.score).toBe(Math.round(100 * (1 - 2 ** (-(q + 12 / 3) / (p + 12))))); // 420 bis 720 von 420 bis 1320
    expect(load([act(780, 300, 3)], 6, o, days).score).toBe(none.score); expect(load([act(600, 120, 3)], 6, o, days).score).toBeGreaterThan(none.score + 10);
    expect(mindBook({ entries: [act(600, 60, 3)], today: DAY }).usual(before).n).toBe(0);
  });
  it('dieselbe Zahl in Kurve und Überblick', () => {
    const pulse = new Map(Array.from({ length: 11 }, (_, i) => { const k = addDays(DAY, -i), v = []; for (let m = 0; m < 1440; m += 2) v.push([timeAt(k, m), m < 420 ? 50 : 62 + ((m / 10 | 0) % 4) * 4]); return [k, v]; }));
    const book = mindBook({ entries: [act(600, 200, 3), ...Array.from({ length: 6 }, (_, i) => act(600, 60, 2, 'Telefonat', addDays(DAY, -1 - i)))] }), o = { pulse, watch: [], bad: new Set(), today: '2026-04-01' };
    expect(dayScores({ ...o, book }).get(DAY).score).toBeGreaterThan(dayScores(o).get(DAY).score + 8); expect(dayScores({ ...o, book }).get(addDays(DAY, -9)).score).toBe(50);
  });
  it('Gleichzeitiges einmal mit der höheren Stufe, unbewertet wie leicht, über Mitternacht geteilt', () => {
    expect(mindOf([act(600, 60, 1), act(630, 60, 3, 'Arbeit'), act(600, 300, 3, 'Haushalt'), act(900, 15, null)], [], (n) => n !== 'Haushalt')).toMatchObject({ min: 105, by: [15, 30, 0, 60], rated: true });
    const e = act(1410, 90, 2, 'Telefonat', before), b = mindBook({ entries: [e, act(900, 20, null)] }); expect(b.of(before)).toMatchObject({ min: 30, pts: 6 }); expect(b.of(DAY)).toMatchObject({ min: 80, by: [20, 0, 60, 0], pts: 14 });
  });
  it('kein Vergleich mit Einbruch, Infekt und den 3 Tagen danach, auch bei früheren „Crash/PEM“-Einträgen', () => {
    const row = (datum, x) => ({ kind: 'day', datum, ...x }), off = offDays([row('2026-02-27', { einbruch: 1 }), row('2026-03-10', { infekt: 1 }), row('2026-03-15', { einbruch: 0, infekt: 0 })]);
    expect([...off]).toEqual(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02', '2026-03-10', '2026-03-11', '2026-03-12', '2026-03-13']);
  });
});
