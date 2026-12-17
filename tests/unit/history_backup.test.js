// Verlauf, Normalbereich, Exporte und summaries.csv – reine Funktionen, synthetische Werte.
import { describe, it, expect } from 'vitest';
import { buildRows, filterRows, comparable, normalRange, normalRangeText, mean7, meanLastDays, verlaufCsv, shortMarkdown, EXPORT_COLS, restRows, walkRows, walkRoutes, isWalkRow } from '../../docs/history.js';
import { parseSummaries, SUMMARY_COLS } from '../../docs/importer.js';
import { summariesCsv } from '../../docs/backup.js';
import { HIST_COLS } from '../../docs/analysis/auswertung.js';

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
        garmin_night_hrv_ms: null, wellbeing_0_10: null, note: 'Notiz, mit "Komma"', walk_hr_steady_bpm: null, walk_hrr60_bpm: null, route: null, symptoms: null, activities: null, kind: 'summary' },
      { entry_id: 'walk-1', datetime: '2027-01-02T16:00:00+01:00', source: 'Garmin', quality: 'Herstellerwert', protocol: 'gehen', posture: 'gehend', context: 'tagsueber',
        hr_bpm: 96, rmssd_ms: null, sdnn_ms: null, lf_ms2: null, hf_ms2: null, lf_hf: null, stressindex: null, extra_beats: null, stand_rise_bpm: null,
        garmin_night_hrv_ms: null, wellbeing_0_10: null, note: null, walk_hr_steady_bpm: 98, walk_hrr60_bpm: 17, route: 'Parkrunde', symptoms: null, activities: null, kind: 'summary' },
      { entry_id: 'day-1', datetime: '2027-01-03T20:00:00+01:00', source: 'EKG-Logger (Tageseintrag)', quality: 'eigene Angabe', protocol: null, posture: null, context: null,
        hr_bpm: null, rmssd_ms: null, sdnn_ms: null, lf_ms2: null, hf_ms2: null, lf_hf: null, stressindex: null, extra_beats: null, stand_rise_bpm: null,
        garmin_night_hrv_ms: 45, wellbeing_0_10: 6, note: null, walk_hr_steady_bpm: null, walk_hrr60_bpm: null, route: null, symptoms: 'Schwindel:2; Erschöpfung:1', activities: 'Haushalt:1', kind: 'day' },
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

describe('Gehen im Verlauf', () => {
  const mk = (id, h, extra) => ({ id, kind: 'rec', time: Date.parse('2027-01-0' + h + 'T07:00:00Z'), datum: '2027-01-0' + h, uhrzeit: '08:00', rohdaten: 1, kontext: 'morgens', ...extra });
  const rows = [
    ...[1, 2, 3, 4, 5].map((d) => mk('r' + d, d, { protocol: 'ruhe', lage: 'liegend', rmssd: 40 + d, ln_rmssd: Math.log(40 + d), puls: 60 })),
    mk('w1', 6, { protocol: 'gehen', lage: 'gehend', kontext: 'morgens', puls: 95, rmssd: null, ln_rmssd: null, strecke: 'Park', gehen_dauer_s: 600, gehen_puls_gleichmaessig: 98, erholung_60s: 15, gehen_dfa_a1_median: 0.9 }),
    mk('w2', 7, { protocol: 'gehen', lage: 'gehend', strecke: 'Feld', gehen_dauer_s: 900, gehen_puls_gleichmaessig: 102, erholung_60s: 12 }),
  ];
  it('Gehen zählt nicht zu Ruhe-Vergleichen und Ruhe-Mitteln', () => {
    expect(restRows(rows).map((r) => r.id)).toEqual(['r1', 'r2', 'r3', 'r4', 'r5']);
    const ref = { ...rows[0], id: 'neu', time: Date.parse('2027-01-09T07:00:00Z') };
    expect(comparable(rows, ref).every((r) => r.protocol === 'ruhe')).toBe(true);
    expect(comparable(rows, { ...rows[5], id: 'x', time: Date.parse('2027-01-09T07:00:00Z') })).toEqual([]);
  });
  it('Strecken getrennt', () => {
    expect(walkRoutes(rows)).toEqual(['Park', 'Feld']);
    expect(walkRows(rows, 'Park').map((r) => r.id)).toEqual(['w1']);
  });
  it('Kurzfassung: Spaziergänge in eigener Tabelle', () => {
    const md = shortMarkdown(rows, 14, Date.parse('2027-01-10T00:00:00Z'));
    const [rest, walk] = md.split('Spaziergänge');
    expect(rest).not.toContain('Park');
    expect(walk).toContain('| Park | 10.0 | 98 |');
    expect(walk).toContain('Feld');
  });
  it('Zusammenfassung ohne Rohdaten mit Geh-Spalten', () => {
    const r = buildRows([], [], [{ entry_id: 'e1', kind: 'summary', datetime: '2027-01-02T16:00:00+01:00', protocol: 'gehen', posture: 'gehend', walk_hr_steady_bpm: 98, walk_hrr60_bpm: 17, route: 'Park' }]);
    expect(r[0]).toMatchObject({ strecke: 'Park', gehen_puls_gleichmaessig: 98, erholung_60s: 17 });
    expect(isWalkRow(r[0])).toBe(true);
  });
});

describe('Messmodi und Tagebuch-Stufen', async () => {
  const { rowMode, modeLabel, parseLevels, levelsString, levelsText } = await import('../../docs/history.js');
  it('ältere Aufnahmen bekommen einen Modus', () => {
    expect(rowMode({ kind: 'rec', protocol: 'stehtest' })).toBe('morgen');
    expect(rowMode({ kind: 'rec', protocol: 'gehen' })).toBe('aktivitaet');
    expect(rowMode({ kind: 'rec', protocol: 'uebung' })).toBe('atemuebung');
    expect(rowMode({ kind: 'rec', protocol: 'frei' })).toBe('ruhe');
    expect(rowMode({ kind: 'day' })).toBe('tag');
  });
  it('Anzeigenamen', () => {
    expect(modeLabel({ kind: 'rec', modus: 'morgen', protocol: 'stehtest' })).toBe('Morgen + Stehtest');
    expect(modeLabel({ kind: 'rec', modus: 'aktivitaet', aktivitaet: 'haushalt' })).toBe('Haushalt');
    expect(modeLabel({ kind: 'rec', modus: 'atemuebung', atemuebung: '4-8' })).toMatch(/Atemübung 4\/8/);
  });
  it('Stufen hin und zurück', () => {
    const o = parseLevels('Schwindel:2; Haushalt:1');
    expect(o).toEqual({ Schwindel: 2, Haushalt: 1 });
    expect(parseLevels(levelsString(o))).toEqual(o);
    expect(levelsString({ A: 0 })).toBeNull();
    expect(levelsText('Schwindel:3')).toMatch(/Schwindel.*stark/);
  });
});

describe('Bezug und Tageshinweis (erfundene Testwerte)', async () => {
  const { dayHint, referenceFor, DAY_HINT } = await import('../../docs/history.js');
  const R = { kind: 'settings', mu: 3.6, sd: 0.15, hr_mu: 62, hr_sd: 2 };
  const h = (rmssd, puls, night) => dayHint({ rmssd, puls, night }, R, 40);
  it('Fälle aus dem Auftrag', () => {
    expect(h(38, 61, 48)).toMatchObject({ count: 0, text: DAY_HINT[0] });
    expect(h(30, 63, null)).toMatchObject({ count: 1, names: ['RMSSD'], text: 'Ein Wert liegt außerhalb deines Bereichs (RMSSD). Achte heute auf dein Gefühl.' });
    expect(h(30, 68, null)).toMatchObject({ count: 2, names: ['RMSSD', 'Puls'], text: 'Mehrere Werte liegen außerhalb deines Bereichs (RMSSD, Puls). Heute eher ein ruhiger Tag.' });
    expect(h(31, 70, 35)).toMatchObject({ names: ['RMSSD', 'Puls', 'Nacht-HRV'], text: 'Mehrere Werte liegen außerhalb deines Bereichs (RMSSD, Puls, Nacht-HRV). Heute eher ein ruhiger Tag.' });
    expect(h(null, 66, null)).toMatchObject({ count: 0 });
    expect(h(null, null, null)).toBeNull();
  });
  it('Reihenfolge der Bezüge: Lage+Tageszeit → Lage → Einstellungen → keiner', () => {
    const mk = (i, kontext, lage = 'liegend') => ({ id: 'r' + i, kind: 'rec', protocol: 'ruhe', modus: 'ruhe', rohdaten: 1, time: i * 86400000, lage, kontext, rmssd: 35, ln_rmssd: Math.log(35 + i), puls: 62 });
    const ref = { id: 'x', time: 1e12, lage: 'liegend', kontext: 'morgens' };
    const rest = { posture: 'liegend', ln_rmssd_mean: 3.6, ln_rmssd_sd: 0.15, hr_bpm: 62, hr_sd: 2 };
    expect(referenceFor([], ref, { rest: null }).kind).toBe('none');
    expect(referenceFor([], ref, { rest }).kind).toBe('settings');
    expect(referenceFor([], { ...ref, lage: 'sitzend' }, { rest }).kind).toBe('none');
    const five = [1, 2, 3, 4, 5].map((i) => mk(i, 'abends'));
    expect(referenceFor(five, ref, { rest }).kind).toBe('lage');
    const fiveM = [6, 7, 8, 9, 10].map((i) => mk(i, 'morgens'));
    const R2 = referenceFor([...five, ...fiveM], ref, { rest });
    expect(R2.kind).toBe('lage_tageszeit');
    expect(R2.n).toBe(5);
    expect(R2.hr_mu).toBe(62);
    // frei (Ruhe ohne feste Dauer) zählt nie
    expect(referenceFor([1, 2, 3, 4, 5].map((i) => ({ ...mk(i, 'morgens'), protocol: 'frei' })), ref, { rest: null }).kind).toBe('none');
  });
});

describe('Backup in Ordner schreiben (File System Access, Attrappe)', () => {
  const fakeDir = (opts = {}) => {
    const files = new Map(); const log = [];
    return {
      files, log,
      async getFileHandle(name, { create }) {
        if (!files.has(name) && !create) throw Object.assign(new Error('nicht da'), { name: 'NotFoundError' });
        if (!files.has(name)) files.set(name, { locked: false, data: null });
        return { async createWritable() {
          const f = files.get(name);
          if (f.locked) throw Object.assign(new Error('gesperrt'), { name: 'NoModificationAllowedError' });
          return { async write(b) { f.pending = b; }, async close() { f.data = f.pending; }, async abort() { log.push('abort'); } };
        } };
      },
      async removeEntry(name) { log.push('remove'); files.delete(name); },
    };
  };
  it('schreibt normal', async () => {
    const { writeFileToDir } = await import('../../docs/backup.js');
    const d = fakeDir(); const r = await writeFileToDir(d, 'x', 'a.zip');
    expect(r.ok).toBe(true); expect(d.files.get('a.zip').data).toBe('x');
  });
  it('legt eine gesperrte alte Datei neu an', async () => {
    const { writeFileToDir } = await import('../../docs/backup.js');
    const d = fakeDir({ lockedExisting: true }); d.files.set('a.zip', { locked: true });
    const r = await writeFileToDir(d, 'y', 'a.zip');
    expect(r).toMatchObject({ ok: true, recreated: true }); expect(d.files.get('a.zip').data).toBe('y');
  });
  it('meldet den Fehler mit Namen statt ihn zu verschlucken', async () => {
    const { writeFileToDir } = await import('../../docs/backup.js');
    const d = { async getFileHandle() { throw Object.assign(new Error('Zugriff verweigert'), { name: 'NotAllowedError' }); }, async removeEntry() { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); } };
    const r = await writeFileToDir(d, 'z', 'a.zip');
    expect(r.ok).toBe(false); expect(r.error).toMatch(/NotAllowedError: Zugriff verweigert/);
  });
});
