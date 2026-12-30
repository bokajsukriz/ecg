// Tagebuch aus der Akte nachtragen: Auftrag, Antwort lesen, Planen (erfundene Werte)
import { describe, it, expect } from 'vitest';
import { buildPrompt, parseNachtrag, planNachtrag, dayOut, showFields, EST_ALL, EST_PART } from '../../docs/nachtrag.js';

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
    expect(a).toMatchObject({ status: 'neu', set: f, on: true, quality: EST_ALL }); expect(b).toMatchObject({ status: 'neu', on: true });
    expect(c).toMatchObject({ status: 'luecken', set: { q_headache: 3 }, on: false, quality: EST_PART });
    expect(e).toMatchObject({ status: 'geschaetzt', set: { q_fatigue: 9 }, on: false, quality: EST_ALL }); expect(g.status).toBe('gleich');
    expect(showFields(a.set)[0]).toEqual(['Zustand', 'Einbruch']);
  });
});
