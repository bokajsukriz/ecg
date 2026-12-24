// Nachgetragene Messung (z. B. Elite HRV): mit counts wie eine eigene Aufnahme, ohne nur sichtbar
import { describe, it, expect } from 'vitest';
import { buildRows, referenceFor, dayHintFor, lnWeek, pastValues, restMeanFor, refUsable } from '../../docs/history.js';
import { summaryMarkdown } from '../../docs/backup.js';
import { historyTabHtml } from '../../docs/views.js';

const at = (d) => new Date(2026, 11, d, 7, 30).toISOString();
const entry = (d, o = {}) => ({ entry_id: 'm' + d, kind: 'summary', datetime: at(d), source: 'Elite HRV', protocol: 'ruhe', mode: 'ruhe', posture: 'liegend', context: 'morgens', hr_bpm: 60, rmssd_ms: 40, counts: 1, ...o });
const rec = (d) => [{ id: 'r' + d, started: at(d), mode: 'ruhe', protocol: 'ruhe' }, { id: 'r' + d, row: { protokoll: 'ruhe', modus: 'ruhe', lage: 'liegend', kontext: 'morgens', puls: 60, rmssd: 40, ln_rmssd: Math.log(40) }, msgs: [], notes: [] }];
const build = (recs, entries) => { const x = recs.map(rec); return buildRows(x.map((a) => a[0]), x.map((a) => a[1]), entries); };

describe('nachgetragene Messung', () => {
  it('mit „Zählt mit“: dieselben Ergebnisse wie eine echte Aufnahme an dem Tag', () => {
    const real = build([1, 2, 3, 4, 5, 6], []), mixed = build([1, 2, 3, 4, 6], [entry(5)]), last = (r) => r.at(-1);
    expect(referenceFor(mixed, last(mixed))).toEqual(referenceFor(real, last(real)));
    expect(referenceFor(mixed, last(mixed)).n).toBe(5);
    expect(lnWeek(mixed, last(mixed))).toEqual(lnWeek(real, last(real)));
    expect(pastValues(mixed, last(mixed), 'puls')).toEqual([60, 60, 60, 60, 60]);
    expect(restMeanFor(mixed, 'liegend', Infinity)).toMatchObject({ n: 3, puls: 60 });
  });
  it('bekommt selbst einen Tageshinweis', () => {
    const rows = build([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [entry(11, { hr_bpm: 80 })]);
    expect(dayHintFor(rows, rows.at(-1))?.names).toContain('Puls');
  });
  it('ohne Häkchen und bei älteren Einträgen: zählt nicht', () => {
    for (const counts of [0, null, undefined]) {
      const rows = build([1, 2, 3, 4, 6], [entry(5, { counts })]);
      expect(refUsable(rows[4])).toBe(false); expect(referenceFor(rows, rows.at(-1)).missing).toBe(1); expect(dayHintFor(rows, rows[4])).toBeNull();
    }
  });
  it('Morgen und Ruhe bleiben getrennt; Zusammenfassung und Verlauf enthalten den Wert', () => {
    const rows = build([], [entry(4), entry(5), entry(6, { mode: 'morgen' })]), now = Date.parse(at(6));
    const tab = (t) => historyTabHtml(t, rows, { now, includeSummaries: false }).body;
    expect(tab('morgen')).toContain('06.12.'); expect(tab('ruhe')).toContain('05.12.'); expect(tab('ruhe')).not.toContain('06.12.');
    expect(tab('ruhe')).not.toContain('tag hollow');
    expect(summaryMarkdown(rows, [], now)).toMatch(/Ruhe, liegend/);
  });
});
