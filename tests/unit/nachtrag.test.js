// Tagebuch aus der Akte nachtragen: Auftrag, Antwort lesen, Planen (erfundene Werte)
import { describe, it, expect } from 'vitest';
import { buildPrompt, parseNachtrag, planNachtrag, dayOut, showFields, estimatedDays } from '../../docs/nachtrag.js';
import { EST_ALL, EST_PART, estFields, estAfterEdit, withoutEst } from '../../docs/survey.js';
import { mergeEntry } from '../../docs/merge.js';
import { buildRows } from '../../docs/history.js';
import { overviewDays, overviewCalc } from '../../docs/overview.js';
import { timelineSvg } from '../../docs/overviewview.js';

const today = '2026-12-20', names = { symptoms: ['Herzrasen', 'Übelkeit'], activities: ['Haushalt'] };
const parse = (t) => parseNachtrag(typeof t === 'string' ? t : JSON.stringify(t), { today, names });
const own = { kind: 'day', quality: 'eigene Angabe', wellbeing_0_10: 6, q_fatigue: 4, q_crash: 0, q_dip: 1, q_wired: 0, q_infection: 0, q_load: 'mehr', symptoms: 'Herzrasen:2', note: 'Test "x"' };

describe('Nachtrag', () => {
  it('Rundreise: App-Stand im Auftrag hat dieselbe Form wie die Antwort', () => {
    const d = parse({ tage: [dayOut('2026-12-10', own)] });
    expect(d.notes).toEqual([]);
    const { kind, quality, ...f } = own; expect(d.days).toEqual([{ datum: '2026-12-10', fields: f }]);
    const p = buildPrompt({ from: '2026-11-29', to: '2026-12-19', today, byDate: { '2026-12-10': own, '2026-12-11': { kind: 'day', steps: 900 } }, ...names });
    expect(p).toContain(JSON.stringify(dayOut('2026-12-10', own))); expect(p).not.toContain('2026-12-11'); // nur Uhrwerte: kein Maßstab
    expect(parse(p).error).toMatch(/Auftrag/);
  });
  it('Antwort mit Text darum, Codeblock, abgeschnitten, typografischen Zeichen', () => {
    const j = '{"tage":[{"datum":"2026-12-01","erschoepfung":7,}]}';
    for (const t of [`Hier:\n\`\`\`json\n${j}\n\`\`\`\nMaßstab {grob}.`, `Gern: ${j} Fertig.`, j.replace(/"/g, '“')]) expect(parse(t).days[0].fields).toEqual({ q_fatigue: 7 });
    expect(parse('{"tage":[{"datum":"2026-12-01","ersch').error).toMatch(/Ende der Antwort/);
  });
  it('Unbrauchbares fällt einzeln weg, Fehlendes wird nicht zu 0', () => {
    const r = parse({ tage: [{ datum: '2026-12-01', befinden: 11, erschoepfung: '6,6', kopfschmerz: null, zustand: 'Tired & wired', belastung: 'wie üblich', symptome: { herzrasen: 'mittel', Husten: 2 }, x: 1 },
      { datum: '2026-12-32', befinden: 1 }, { datum: '2026-12-21', befinden: 1 }, { datum: '2026-12-02' }] });
    expect(r.days).toEqual([{ datum: '2026-12-01', fields: { q_fatigue: 7, q_crash: 0, q_dip: 0, q_wired: 1, q_load: 'ueblich', symptoms: 'Herzrasen:2' } }]);
    expect(r.notes).toHaveLength(6);
  });
  it('Plan: Eigenes bleibt, nur Lücken; früherer Nachtrag wird ersetzt; Uhrwerte stören nicht', () => {
    const f = { q_fatigue: 9, q_headache: 3, q_crash: 1, q_dip: 0, q_wired: 0, symptoms: 'Übelkeit:1' }, d = (datum) => ({ datum, fields: f });
    const [a, b, c, e, g] = planNachtrag(['1', '2', '3', '4', '5'].map(d), { 2: { kind: 'day', steps: 900 }, 3: own, 4: { ...f, kind: 'day', q_fatigue: 5, quality: EST_ALL }, 5: { kind: 'day', ...f } });
    expect(a).toMatchObject({ status: 'neu', set: f, on: true, mark: { est: 'q_fatigue; q_headache; q_crash; q_dip; q_wired; symptoms', quality: EST_ALL } }); expect(b).toMatchObject({ status: 'neu', on: true });
    expect(c).toMatchObject({ status: 'luecken', set: { q_headache: 3 }, on: false, mark: { est: 'q_headache', quality: EST_PART } });
    expect(e).toMatchObject({ status: 'geschaetzt', set: { q_fatigue: 9 }, on: false, mark: { quality: EST_ALL } }); expect(g.status).toBe('gleich');
    expect(showFields(a.set)[0]).toEqual(['Zustand', 'Einbruch']);
  });

  const mixed = { entry_id: 'day-2026-12-10', kind: 'day', datetime: '2026-12-10T11:00:00.000Z', steps: 900, wellbeing_0_10: 6, q_fatigue: 9, q_crash: 1, q_dip: 0, q_wired: 0, est: 'q_fatigue; q_crash; q_dip; q_wired', quality: EST_PART };
  it('Ändern macht eine Angabe zur eigenen, der Zustand zählt als eine', () => {
    expect(estAfterEdit(mixed, { ...mixed, q_fatigue: 5 })).toEqual({ est: 'q_crash; q_dip; q_wired', quality: EST_PART });
    expect(estAfterEdit(mixed, { ...mixed, q_crash: 0, note: 'x' })).toEqual({ est: 'q_fatigue', quality: EST_PART });
    expect(estAfterEdit(mixed, { q_fatigue: 5, q_dip: 1 })).toEqual({ est: null, quality: 'eigene Angabe' });
    expect(estAfterEdit(mixed, { note: 'x' }).est).toBe(mixed.est); expect(estAfterEdit(null, {})).toEqual({ quality: 'eigene Angabe' });
  });
  it('Entfernen lässt Eigenes und Uhrwerte stehen; ohne Rest verschwindet der Tag; auch für 3.21.0', () => {
    expect(withoutEst(mixed)).toMatchObject({ steps: 900, wellbeing_0_10: 6, q_fatigue: null, q_crash: null, est: null, quality: 'eigene Angabe' });
    const old = { kind: 'day', q_fatigue: 9, note: 'a', quality: EST_ALL };
    expect(withoutEst(old)).toBeNull(); expect(withoutEst({ ...old, steps: 5 })).toMatchObject({ steps: 5, note: null });
    expect(estimatedDays({ a: mixed, b: own, c: old, d: { ...own, quality: EST_PART } }).map((d) => [d.datum, d.unclear, d.rest])).toEqual([['d', true, true], ['c', false, false], ['a', false, true]]);
  });
  it('Backup abgleichen: Kennzeichen folgt der Quelle jeder Angabe', () => {
    const cur = { ...mixed, q_fatigue: 5, est: 'q_crash; q_dip; q_wired' };
    expect(mergeEntry(cur, mixed, { overwrite: false })).toMatchObject({ entry: { q_fatigue: 5, est: 'q_crash; q_dip; q_wired' }, changes: [] });
    expect([...estFields(mergeEntry(cur, mixed).entry)]).toContain('q_fatigue');
    expect([...estFields(mergeEntry(mixed, { ...cur, est: null, quality: 'eigene Angabe' }).entry)]).not.toContain('q_fatigue');
  });
  it('Zeitachse: nur Geschätztes bekommt helle Streifen', () => {
    const svg = (e) => { const d = overviewDays(buildRows([], [], [e]), '2026-12-10'); return timelineSvg(d, overviewCalc(d), { width: 360, span: d.length, sel: 0 }).inner; };
    expect(svg(mixed).match(/class="ov-est"/g)).toHaveLength(2); expect(svg({ ...mixed, est: null, quality: 'eigene Angabe' })).not.toContain('class="ov-est"');
  });
});
