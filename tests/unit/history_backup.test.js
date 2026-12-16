// Verlauf, Normalbereich, Exporte und summaries.csv – reine Funktionen, synthetische Werte.
import { describe, it, expect } from 'vitest';
import { buildRows, filterRows, comparable, normalRange, normalRangeText, mean7, meanLastDays, verlaufCsv, shortMarkdown, EXPORT_COLS } from '../../ekg-logger/history.js';
import { parseSummaries, SUMMARY_COLS } from '../../ekg-logger/importer.js';
import { summariesCsv } from '../../ekg-logger/backup.js';
import { HIST_COLS } from '../../ekg-logger/analysis/analyse.js';

const DAY = 86400000;
const t0 = Date.parse('2027-01-01T06:30:00Z');
const row = (i, extra = {}) => ({ id: 'r' + i, kind: 'rec', time: t0 + i * DAY, protocol: 'ruhe', lage: 'liegend', kontext: 'morgens', rohdaten: 1,
  rmssd: 30 + i, ln_rmssd: Math.log(30 + i), puls: 60, datum: '2027-01-0' + ((i % 9) + 1), uhrzeit: '07:30', ...extra });

describe('Verlauf', () => {
  it('Normalbereich erst ab 5 vergleichbaren Messungen (gleiche Lage und Kontext, keine Übung)', () => {
    const rows = [0, 1, 2, 3].map((i) => row(i));
    rows.push(row(4, { lage: 'sitzend' }), row(5, { protocol: 'uebung' }), row(6, { rohdaten: 0, kind: 'summary' }));
    const ref = row(7);
    expect(comparable(rows, ref)).toHaveLength(4);
    expect(normalRange(rows, ref)).toEqual({ n: 4, missing: 1 });
    expect(normalRangeText(normalRange(rows, ref))).toMatch(/Noch 1 Messung mit/);
    rows.push(row(6.5));
    const nr = normalRange(rows, ref);
    const v = [0, 1, 2, 3, 6.5].map((i) => Math.log(30 + i));
    const mu = v.reduce((a, b) => a + b) / 5;
    const sd = Math.sqrt(v.reduce((a, b) => a + (b - mu) ** 2, 0) / 4);
    expect(nr.mu).toBeCloseTo(mu, 12);
    expect(nr.sd).toBeCloseTo(sd, 12);
    expect(nr.lo).toBeCloseTo(Math.exp(mu - sd), 10);
    expect(nr.pos).toBe('über'); // RMSSD 37 liegt über dem Bereich
  });
  it('Normalbereich nutzt höchstens die letzten 30', () => {
    const rows = Array.from({ length: 40 }, (_, i) => row(i));
    expect(normalRange(rows, row(41)).n).toBe(30);
  });
  it('7-Tage-Mittel und Mittel der letzten Tage', () => {
    const rows = [0, 1, 2, 10].map((i) => row(i));
    const m = mean7(rows, 'rmssd');
    expect(m.map((p) => p.v)).toEqual([30, 30.5, 31, 40]);
    expect(meanLastDays(rows, 'rmssd', 3, t0 + 10.5 * DAY)).toBe(40);
  });
  it('Filter nach Art, Lage, Kontext und ohne Rohdaten', () => {
    const rows = [row(0), row(1, { protocol: 'stehtest' }), row(2, { rohdaten: 0 }), row(3, { kontext: 'abends' })];
    expect(filterRows(rows, { protocol: 'ruhe' })).toHaveLength(3);
    expect(filterRows(rows, { withSummaries: false })).toHaveLength(3);
    expect(filterRows(rows, { kontext: 'abends' })).toHaveLength(1);
  });
  it('buildRows: Papierkorb und laufende Aufnahmen ausgeblendet, Einträge eingereiht', () => {
    const metas = [
      { id: 'a', started: '2027-01-02T06:00:00Z', status: 'completed' },
      { id: 'b', started: '2027-01-03T06:00:00Z', status: 'completed', deleted_at: '2027-01-04T00:00:00Z' },
      { id: 'c', started: '2027-01-03T07:00:00Z', status: 'recording' },
    ];
    const analyses = [{ id: 'a', row: { study_id: 'a', rmssd: 40, ln_rmssd: Math.log(40), lage: 'liegend', kontext: 'morgens' } }];
    const entries = [{ entry_id: 'd1', kind: 'day', datetime: '2027-01-01T20:00:00Z', garmin_night_hrv_ms: 42, wellbeing_0_10: 7 }];
    const rows = buildRows(metas, analyses, entries);
    expect(rows.map((r) => r.id)).toEqual(['d1', 'a']);
    expect(rows[0]).toMatchObject({ kind: 'day', rohdaten: 0, garmin_nacht_hrv: 42, befinden: 7 });
    expect(rows[1]).toMatchObject({ rohdaten: 1, rmssd: 40 });
  });
  it('verlauf.csv: Referenzspalten zuerst, neue Spalten hinten', () => {
    expect(EXPORT_COLS.slice(0, HIST_COLS.length)).toEqual(HIST_COLS);
    const csv = verlaufCsv([row(0, { study_id: 's0', notiz: 'a,"b"', rmssd: 31.23456 })]);
    const [head, line] = csv.trim().split('\n');
    expect(head.split(',')).toEqual(EXPORT_COLS);
    expect(line).toContain('"a,""b"""');
    expect(line).toContain('31.23');
  });
  it('Kurzfassung: nur die letzten 14 Tage, Hinweis kein Medizinprodukt', () => {
    const rows = [row(0), row(20)];
    const md = shortMarkdown(rows, 14, t0 + 21 * DAY);
    expect(md).toMatch(/kein Medizinprodukt/);
    expect(md.trim().split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Datum'))).toHaveLength(1);
  });
});

describe('summaries.csv', () => {
  it('Rundreise: Backup schreiben → Import lesen ergibt dieselben Einträge', () => {
    const entries = [
      { entry_id: 'kardio-1', datetime: '2027-01-02T06:00:00+01:00', source: 'KardioAS', quality: 'Zusammenfassung', protocol: 'ruhe', posture: 'liegend', context: 'morgens',
        hr_bpm: 61, rmssd_ms: 38.5, sdnn_ms: 44, lf_ms2: 500, hf_ms2: 700, lf_hf: 0.71, stressindex: 120, extra_beats: 0, stand_rise_bpm: null,
        garmin_night_hrv_ms: null, wellbeing_0_10: null, note: 'Notiz, mit "Komma"', kind: 'summary' },
      { entry_id: 'day-1', datetime: '2027-01-03T20:00:00+01:00', source: 'EKG-Logger (Tageseintrag)', quality: 'eigene Angabe', protocol: null, posture: null, context: null,
        hr_bpm: null, rmssd_ms: null, sdnn_ms: null, lf_ms2: null, hf_ms2: null, lf_hf: null, stressindex: null, extra_beats: null, stand_rise_bpm: null,
        garmin_night_hrv_ms: 45, wellbeing_0_10: 6, note: null, kind: 'day' },
    ];
    const csv = summariesCsv(entries);
    expect(csv.split('\n')[0].split(',')).toEqual([...SUMMARY_COLS, 'entry_kind']);
    const back = parseSummaries(new TextEncoder().encode(csv));
    expect(back).toEqual(entries);
  });
  it('Format aus IMPORT_FORMAT.md ohne entry_kind wird gelesen', () => {
    const csv = SUMMARY_COLS.join(',') + '\nx1,2027-01-01T07:00:00+01:00,KardioAS,,ruhe,liegend,morgens,60,40,,,,,,,,,,\n';
    const [e] = parseSummaries(new TextEncoder().encode(csv));
    expect(e).toMatchObject({ entry_id: 'x1', kind: 'summary', hr_bpm: 60, rmssd_ms: 40, sdnn_ms: null });
  });
});
