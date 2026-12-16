import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { parseRecordingZip } from '../../ekg-logger/analysis/parse.js';
import { analyseRecording, HIST_COLS } from '../../ekg-logger/analysis/analyse.js';

const load = async (f) => analyseRecording(await parseRecordingZip(fs.readFileSync(`tests/fixtures/synthetic/${f}`)), { timeZone: 'Europe/Berlin' });

describe('Auswertung: Klartext und Struktur', () => {
  it('Ruhe: Einschwingphase ausgeschlossen, alle Verlaufsspalten vorhanden', async () => {
    const r = await load('synth_01_ruhe_normal.zip');
    expect(r.window[0]).toBe(60);
    for (const c of HIST_COLS) expect(r.row).toHaveProperty(c);
    expect(r.row.kontext).toBe('morgens');
    expect(r.msgs[0]).toMatch(/Keine Extraschläge\. P-Welle sichtbar/);
    expect(JSON.parse(JSON.stringify(r)).study_id).toBe('synth-01-ruhe-normal'); // speicherbar
  });
  it('Langsame Atmung und unruhiger Start werden gemeldet', async () => {
    const r = await load('synth_02_langsame_atmung.zip');
    expect(r.msgs.join(' ')).toMatch(/langsamer als 9\/min/);
    expect(r.notes.join(' ')).toMatch(/Unruhiger Start/);
  });
  it('Extraschläge: Form Vorhof/Kammer', async () => {
    const r = await load('synth_03_extraschlaege.zip');
    expect(r.ecto_rows.map((x) => x.kind)).toEqual(['vorhof', 'kammer', 'vorhof']);
    expect(r.msgs[0]).toMatch(/^3 Extraschläge erkannt/);
  });
  it('Stehtest: Fenster bis 5 s vor dem Aufstehen, Anstieg', async () => {
    const r = await load('synth_05_stehtest.zip');
    expect(r.window).toEqual([60, 355]);
    expect(r.stand.anstieg_10min).toBeGreaterThan(21);
    expect(r.msgs.join(' ')).toMatch(/Stehtest: Anstieg 22–22/);
  });
});
