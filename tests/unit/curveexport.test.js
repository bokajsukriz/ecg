// Testdaten zur Tageskurve: nichts Persönliches, und die Rechnung ergibt damit dasselbe. Alle Werte erfunden.
import { it, expect } from 'vitest';
import { curveExport, CURVE_DAYS } from '../../docs/curveexport.js';
import { slotsOf, usualOf, sections, timeAt } from '../../docs/daycurve.js';
import { addDays } from '../../docs/survey.js';

const T = '2026-03-20', series = (k, up) => Array.from({ length: 720 }, (_, i) => [timeAt(k, i * 2), 70 + (i % 5) + (up && i >= 320 && i < 345 ? 25 : 0)]);
const pulse = new Map(Array.from({ length: 40 }, (_, a) => { const k = addDays(T, -a); return [k, series(k, a === 1)]; }));
pulse.delete(addDays(T, -4)); pulse.get(T)[3] = [timeAt(T, 6), null];
const act = (o) => ({ kind: 'act', entry_id: 'GEHEIM', note: 'GEHEIM', datetime: new Date(timeAt(T, 600)).toISOString(), act_name: 'Haushalt', act_min: 30, act_strength: 2, ...o });
const out = curveExport({
  today: T, version: '9.9.9', pulse, catOf: (n) => (n === 'GEHEIM k' ? 'k' : null),
  watch: [{ date: T, sleep_start: Date.UTC(2026, 2, 19, 22, 30), sleep_end: Date.UTC(2026, 2, 20, 7, 10), activities: [{ id: 4711, name: 'GEHEIM', time: '15:12', duration_s: 2400, type: 'walking' }, { time: '16:00', duration_s: 60, type: 'GEHEIM' }] }],
  rows: [{ kind: 'day', datum: addDays(T, -2), einbruch: 1, notiz: 'GEHEIM' }], acts: [act(), act({ act_name: 'GEHEIM k' }), act({ act_name: 'GEHEIM' }), act({ act_name: null, act_strength: null })],
});

it('kein Datum, kein Freitext, keine Kennung', () => {
  const s = JSON.stringify(out); expect(s).not.toMatch(/GEHEIM|4711|20\d\d-|\d{10,}/);
  expect(out.tage[0].benannt.map((b) => b.name)).toEqual(['Haushalt', 'eigene (kognitiv)', 'eigene', null]);
  expect(out.tage[0].uhr).toEqual([{ ab_min: 912, dauer_min: 40, art: 'walking' }, { ab_min: 960, dauer_min: 1, art: null }]);
});
it('30 Tage, fehlende Tage bleiben Lücken, Schlaf und Einbruch am richtigen Tag', () => {
  expect(out.tage).toHaveLength(CURVE_DAYS - 1); expect(out.tage.some((d) => d.tag === -4)).toBe(false);
  expect(out.tage[0]).toMatchObject({ tag: 0, aufgewacht_min: 430, eingeschlafen_min: null, einbruch: false }); expect(out.tage[1].eingeschlafen_min).toBe(1350);
  expect(out.tage.filter((d) => d.einbruch).map((d) => d.tag)).toEqual([-2]); expect(out.tage[0].puls[3]).toBeNull();
});
it('die Abschnitte aus dem Export sind dieselben wie in der App', () => {
  const day = addDays(T, -1), find = (m) => { const d = new Map([...m].map(([k, v]) => [k, slotsOf(v, k)])); return sections(d.get(day).v, usualOf(d, day)); };
  const again = new Map(out.tage.map((d) => { const k = addDays(T, d.tag); return [k, d.puls.map((p, i) => [timeAt(k, i * 2), p])]; }));
  expect(find(again)).toHaveLength(1); expect(find(again)).toEqual(find(new Map([...pulse].slice(0, CURVE_DAYS - 1))));
});
