// Telefonate aus der Anrufliste: was eingetragen wird und was nicht. Werte erfunden.
import { it, expect } from 'vitest';
import { planCalls, isCall, isOpen } from '../../docs/calls.js';
const T = Date.parse('2026-03-20T10:00:00Z'), H = 3600000, now = T + 10 * H;
const act = (t, min, name, more) => ({ entry_id: 'act-x' + t, kind: 'act', datetime: new Date(t).toISOString(), act_name: name, act_min: min, act_strength: 1, ...more });
const times = (l) => l.map((e) => Date.parse(e.datetime));

it('ab 5 Minuten, ohne Stufe, Kennung aus dem Beginn', () => {
  const r = planCalls([[T, 299], [T + H, 300], [T + 2 * H, 1930]], [], [], now);
  expect(r.map((e) => [e.entry_id, e.act_name, e.act_min, e.act_strength])).toEqual([[`act-anruf-${T + H}`, 'Telefonat', 5, null], [`act-anruf-${T + 2 * H}`, 'Telefonat', 32, null]]);
  expect(r.every((e) => isCall(e) && isOpen(e))).toBe(true); expect(isOpen({ ...r[0], act_strength: 2 })).toBe(false);
});
it('nichts doppelt: schon da, auch im Papierkorb, gelöscht, zweimal in der Liste', () => {
  const list = [[T, 600], [T + H, 600], [T + H, 600], [T + 2 * H, 600]], first = planCalls(list, [], [], now);
  expect(first).toHaveLength(3);
  expect(planCalls(list, first, [], now)).toEqual([]);
  expect(times(planCalls(list, [{ ...first[0], deleted_at: 'x' }], [first[1].entry_id], now))).toEqual([T + 2 * H]);
});
it('von Hand eingetragenes Telefonat zur selben Zeit geht vor, andere Aktivitäten nicht', () => {
  const list = [[T, 600], [T + H, 600]];
  expect(times(planCalls(list, [act(T - 20 * 60000, 30, 'Telefonat')], [], now))).toEqual([T + H]);
  expect(planCalls(list, [act(T - 20 * 60000, 20, 'Telefonat'), act(T, 90, 'Spaziergang')], [], now)).toHaveLength(2);
});
it('Unsinniges fällt weg', () => expect(planCalls([[now + 1, 600], [0, 600], [T, 90000], [T, null]], [], [], now)).toEqual([]));
