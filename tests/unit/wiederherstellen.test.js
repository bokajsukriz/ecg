// Einstellungen aus einem Backup ergänzen und Herkunft der Garmin-Werte. Alle Werte erfunden.
import { describe, it, expect } from 'vitest';
import { fillSettings, parseSummaries, SUMMARY_COLS } from '../../docs/importer.js';
import { summariesCsv } from '../../docs/backup.js';
import { actFrom } from '../../docs/daycurve.js';

describe('Einstellungen ergänzen', () => {
  it('Listen werden vereint, Fehlendes kommt dazu, Eingestelltes bleibt', () => {
    const own = { customSymptoms: ['A'], actCat: { X: 'k' }, settle: 90, histTab: 'morgen' };
    expect(fillSettings(own, { customSymptoms: ['A', 'B'], actCat: { X: 'p', Y: 'b' }, settle: 30, blind: true, histTab: 'ruhe', gone: ['e1'] })).toEqual({ customSymptoms: ['A', 'B'], actCat: { X: 'k', Y: 'b' }, blind: true, gone: ['e1'] });
  });
  it('Gerätesache, letzte Ansicht und Zugriffe auf Handydaten kommen nicht nebenbei mit', () => {
    expect(fillSettings({}, { backupName: 'x.zip', backupWriting: 5, updateFound: { version: '9' }, histRange: '30', calls: true, screenTime: true, warn: true, prefs: {} })).toEqual({});
  });
});
describe('garmin_auto', () => {
  it('übersteht Backup und Wiederherstellen; ohne Angabe fehlt das Feld', () => {
    expect(SUMMARY_COLS).toContain('garmin_auto');
    const csv = summariesCsv([{ entry_id: 'day-2026-03-01', kind: 'day', datetime: '2026-03-01T11:00:00.000Z', steps: 3000, garmin_auto: { steps: 3000 } }, { entry_id: 'day-2026-03-02', kind: 'day', datetime: '2026-03-02T11:00:00.000Z', steps: 10 }]);
    const [a, b] = parseSummaries(typeof csv === 'string' ? new TextEncoder().encode(csv) : csv); expect(a.garmin_auto).toEqual({ steps: 3000 }); expect('garmin_auto' in b).toBe(false);
  });
});
it('Uhrzeit eines Eintrags wird einmal gerechnet', () => { const e = { datetime: new Date(2026, 2, 1, 9, 30).toISOString() }; expect(actFrom(e)).toBe(570); e.datetime = null; expect(actFrom(e)).toBe(570); });
