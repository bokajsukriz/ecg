// Abgleich vorhandener Einträge mit dem Backup, Angabe für Angabe
import { describe, it, expect } from 'vitest';
import { mergeEntry, mergeContext, findEntry, isFragment } from '../../docs/merge.js';
import { summariesCsv } from '../../docs/backup.js';
import { parseSummaries } from '../../docs/importer.js';

const day = (o) => ({ entry_id: 'day-2026-12-22', kind: 'day', datetime: '2026-12-22T11:00:00.000Z', ...o });
describe('mergeEntry', () => {
  const old = day({ note: 'alt', wellbeing_0_10: 4, steps: 3000, q_fatigue: 6, q_crash: 1, q_time: 'T1', symptoms: 'Schwindel:2; Übelkeit:1', activities: 'Haushalt:1' });
  const inc = day({ note: null, wellbeing_0_10: 7, steps: null, q_fatigue: 0, q_headache: 2, q_crash: 0, q_time: 'T2', symptoms: 'Schwindel:3; Ohrensausen:1', activities: null });
  it('überschreibt nur ausgefüllte Angaben, Listen Punkt für Punkt, 0 zählt als Angabe', () => {
    const { entry, changes } = mergeEntry(old, inc);
    expect(entry).toMatchObject({ note: 'alt', wellbeing_0_10: 7, steps: 3000, q_fatigue: 0, q_headache: 2, q_crash: 0, q_time: 'T2', symptoms: 'Schwindel:3; Übelkeit:1; Ohrensausen:1', activities: 'Haushalt:1' });
    expect(changes).toContainEqual({ label: 'Schwindel', from: 'mittel', to: 'schwer' });
    expect(changes).toContainEqual({ label: 'Einbruch heute', from: 'ja', to: 'nein' });
    expect(changes).toHaveLength(6);
    expect(old.symptoms).toBe('Schwindel:2; Übelkeit:1');
  });
  it('ohne Überschreiben nur Leeres ergänzen', () => {
    const { entry, changes } = mergeEntry(old, inc, { overwrite: false });
    expect(entry).toMatchObject({ wellbeing_0_10: 4, q_fatigue: 6, q_headache: 2, symptoms: 'Schwindel:2; Übelkeit:1; Ohrensausen:1' });
    expect(changes.map((c) => c.label)).toEqual(['Kopfschmerz', 'Ohrensausen']);
  });
  it('dieselben Daten über das Backup-Format gelesen: keine scheinbaren Änderungen', () => {
    const list = [day({ note: ' mit "Zitat", Komma\nund Zeile ', steps: 1200, q_short: 1, q_load: 'mehr', symptoms: 'Schwindel:2' }),
      { entry_id: 'event-1', kind: 'event', datetime: '2026-12-22T09:00:00.000Z', ev_types: 'geistig; koerperlich', ev_strength: 2, ev_duration_min: 30, ev_worse: 'ja', ev_worse_at: '2026-12-22T10:00:00.000Z' },
      { entry_id: 'week-2026-12-21', kind: 'week', datetime: '2026-12-21T11:00:00.000Z', week_start: '2026-12-21', w_talk: 0, w_focus: 'na' }];
    const back = parseSummaries(new TextEncoder().encode(summariesCsv(list)));
    list.forEach((e, i) => expect(mergeEntry(e, back[i]).changes).toEqual([]));
  });
});
it('Tageseintrag mit anderer ID wird über den Kalendertag gefunden, gelöschter nicht', () => {
  const list = [day({ entry_id: 'alt-id' })];
  expect(findEntry(list, day({}))?.entry_id).toBe('alt-id');
  expect(findEntry([{ ...list[0], deleted_at: 'x' }], day({}))).toBeNull();
});
it('Angaben zur Messung: Symptome ergänzen, Rest überschreiben, Leeres löscht nichts', () => {
  const have = { note: 'alt', symptoms: ['Schwindel'], posture: 'liegend' }, inc = { note: 'neu', symptoms: ['Übelkeit'], posture: '', caffeine: 'ja' }, keys = ['note', 'symptoms', 'posture', 'caffeine'];
  expect(mergeContext(have, inc, keys).patch).toEqual({ note: 'neu', symptoms: ['Schwindel', 'Übelkeit'], caffeine: 'ja' });
  expect(mergeContext(have, inc, keys, { overwrite: false }).patch).toEqual({ symptoms: ['Schwindel', 'Übelkeit'], caffeine: 'ja' });
});

describe('Tag, der bis 2.11.0 beim Einspielen abgeschnitten wurde', () => {
  const full = day({ note: 'Zeile 1\nZeile 2', symptoms: 'Schwindel:2', steps: 5 }), broken = { ...day({ note: 'Zeile 1', symptoms: null, steps: null }), kind: 'summary' };
  it('wird aus dem Backup repariert, auch ohne Überschreiben', () => {
    expect(mergeEntry(broken, full, { overwrite: false }).entry).toMatchObject({ kind: 'day', note: 'Zeile 1\nZeile 2', symptoms: 'Schwindel:2', steps: 5 });
  });
  it('kürzt umgekehrt keinen vollständigen Tag', () => expect(mergeEntry(full, broken)).toMatchObject({ entry: full, changes: [] }));
  it('Restzeilen erkannt, echte Einträge nicht', () => {
    expect(isFragment({ entry_id: 'Zeile 2,,,Schwindel:2', kind: 'summary', datetime: null })).toBe(true);
    expect(isFragment({ entry_id: 'müde', kind: 'summary', datetime: ' Kopfweh 3' })).toBe(true);
    expect([full, broken, { entry_id: 'x', kind: 'summary', datetime: '2026-01-01T08:00:00' }].some(isFragment)).toBe(false);
  });
});
