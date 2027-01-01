// Selbst gemessene Aktivitäten in der Tageskurve: was eingetragen wird und was nicht. Werte erfunden.
import { it, expect } from 'vitest';
import { planRecActs as plan, isOpen, isNameless, watchName } from '../../docs/recacts.js';
import { clock, minuteOf } from '../../docs/daycurve.js';
import { dayOf } from '../../docs/survey.js';
const planRecActs = (metas, entries, gone, walkS) => plan({ metas, entries, gone, walkS });
const T = Date.parse('2026-03-20T10:00:00Z'), MIN = 60000;
const rec = (id, more) => ({ id, started: new Date(T).toISOString(), protocol: 'gehen', status: 'ok', wallDuration: 1800, duration: 1790, ...more });
const act = (min, name, more) => ({ entry_id: 'act-x', kind: 'act', datetime: new Date(T + 5 * MIN).toISOString(), act_name: name, act_min: min, act_strength: 1, ...more });
const brief = (r) => r.add.map((e) => [e.entry_id, e.act_name, e.act_min, e.act_strength]);

it('Spaziergang ohne das Stehen danach, offene Messung ohne Namen, beide ohne Stufe', () => {
  const r = planRecActs([rec('a', { walkEnd: 1620 }), rec('b'), rec('c', { protocol: 'aktivitaet', activity: 'offen' }), rec('d', { protocol: 'aktivitaet', activity: 'arztbesuch' })], [], [], (id) => (id === 'b' ? 1500 : null));
  expect(brief(r)).toEqual([['act-messung-a', 'Spaziergang', 27, null], ['act-messung-b', 'Spaziergang', 25, null], ['act-messung-c', 'Offene Messung', 30, null], ['act-messung-d', 'Arzttermin', 30, null]]);
  expect(r.add.every(isOpen)).toBe(true); expect(r.add.map(isNameless)).toEqual([false, false, true, false]);
});
it('nicht: andere Messungen, zu kurz, laufend, gelöscht, Demo, synthetisch, ohne Beginn', () => {
  const list = [{ protocol: 'ruhe' }, { walkEnd: 299 }, { status: 'recording' }, { deleted_at: 'x' }, { demo: true }, { synthetic: true }, { started: '' }].map((m, i) => rec('r' + i, m));
  expect(planRecActs(list, [])).toEqual({ add: [], drop: [] });
});
it('nichts doppelt: schon da, vom Nutzer gelöscht, von Hand eingetragen', () => {
  const first = planRecActs([rec('a')], []).add;
  expect(planRecActs([rec('a')], first)).toEqual({ add: [], drop: [] });
  expect(planRecActs([rec('a')], [], ['act-messung-a']).add).toEqual([]);
  expect(planRecActs([rec('a')], [act(30, 'Spaziergang')]).add).toEqual([]);
  expect(planRecActs([rec('a')], [act(30, 'Telefonat')]).add).toHaveLength(1);
  const open = rec('c', { protocol: 'aktivitaet', activity: 'offen' });
  expect(planRecActs([open], [act(30, 'Haushalt')]).add).toEqual([]);
  expect(planRecActs([open], [act(30, null, { act_strength: null })]).add).toHaveLength(1); // „Weiß ich nicht mehr“
});
it('unbewertet fällt mit der Messung oder durch einen eigenen Eintrag weg, bewertet bleibt', () => {
  const [e] = planRecActs([rec('a')], []).add, rated = { ...e, act_strength: 2, act_name: 'Sport' };
  expect(planRecActs([], [e]).drop).toEqual(['act-messung-a']);
  expect(planRecActs([rec('a', { deleted_at: 'x' })], [e]).drop).toEqual(['act-messung-a']);
  expect(planRecActs([rec('a')], [e, act(30, 'Spaziergang')])).toEqual({ add: [], drop: ['act-messung-a'] });
  expect(planRecActs([], [rated])).toEqual({ add: [], drop: [] });
});

const uhr = (from, min, type = 'walking', id = 7) => [{ date: dayOf(T), activities: [{ id, type, time: clock(minuteOf(T + from * MIN)), duration_s: min * 60 }] }];
it('Uhr: Name nach der Art, Unbekanntes ohne Namen, Atemübung und Kurzes nicht', () => {
  expect(['walking', 'hiking', 'indoor_cycling', 'strength_training', 'other', '', 'breathwork'].map(watchName)).toEqual(['Spaziergang', 'Spaziergang', 'Sport', 'Sport', 'Aktivität laut Uhr', 'Aktivität laut Uhr', null]);
  const [e] = plan({ days: uhr(0, 30) }).add; expect(e).toMatchObject({ entry_id: 'act-uhr-7', act_name: 'Spaziergang', act_min: 30, act_strength: null, datetime: new Date(T).toISOString() });
  expect(isNameless(plan({ days: uhr(0, 30, 'other') }).add[0])).toBe(true);
  expect(plan({ days: [...uhr(0, 4), ...uhr(0, 30, 'meditation'), { date: dayOf(T) }] }).add).toEqual([]);
});
it('Uhr und Gurt zugleich: nur die Messung, auch bei versetztem Beginn, anderer Art, umbenannt oder gelöschtem Eintrag', () => {
  const ids = (o) => plan(o).add.map((e) => e.entry_id), metas = [rec('a')];
  for (const d of [uhr(-6, 40), uhr(4, 20), uhr(0, 30, 'other'), uhr(-60, 100)]) expect(ids({ metas, days: d })).toEqual(['act-messung-a']);
  expect(ids({ metas, days: uhr(0, 30), gone: ['act-messung-a'] })).toEqual([]);
  const [e] = plan({ metas }).add; expect(plan({ metas, days: uhr(0, 30), entries: [{ ...e, act_name: 'Einkaufen', act_strength: 2 }] })).toEqual({ add: [], drop: [] });
  expect(ids({ metas, days: uhr(25, 30) })).toEqual(['act-messung-a', 'act-uhr-7']); // gleich danach: eigener Weg
});
it('Uhr zuerst da, Messung kommt dazu: unbewertet weicht, bewertet gilt', () => {
  const [w] = plan({ days: uhr(0, 30) }).add, o = { metas: [rec('a')], days: uhr(0, 30) }, r = plan({ ...o, entries: [w] });
  expect([r.add.map((e) => e.entry_id), r.drop]).toEqual([['act-messung-a'], ['act-uhr-7']]);
  expect(plan({ ...o, entries: [{ ...w, act_strength: 1 }] })).toEqual({ add: [], drop: [] });
  expect(plan({ days: [], entries: [w] }).drop).toEqual(['act-uhr-7']); // Garmin-Daten gelöscht
});
it('Uhr und von Hand: gleicher Name oder körperlich mit ähnlicher Zeit geht vor', () => {
  const body = (n) => n === 'Einkaufen' || n === 'Haushalt', n = (e) => plan({ days: uhr(0, 30), entries: [e], body }).add.length;
  expect([n(act(20, 'Spaziergang')), n(act(30, 'Einkaufen')), n(act(180, 'Haushalt')), n(act(30, 'Telefonat'))]).toEqual([0, 0, 1, 1]);
});
