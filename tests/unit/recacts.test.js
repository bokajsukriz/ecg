// Selbst gemessene Aktivitäten in der Tageskurve: was eingetragen wird und was nicht. Werte erfunden.
import { it, expect } from 'vitest';
import { planRecActs, isOpen, isNameless } from '../../docs/recacts.js';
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
