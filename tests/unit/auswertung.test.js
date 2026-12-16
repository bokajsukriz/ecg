import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { parseRecordingZip } from '../../docs/analysis/parse.js';
import { analyseRecording, HIST_COLS } from '../../docs/analysis/auswertung.js';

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

import { parseRecordingFiles } from '../../docs/analysis/parse.js';
import { alarmsOf, HUB_NOTE } from '../../docs/analysis/auswertung.js';

/** Synthetische RR-Folge ohne EKG: Atmung 12/min, ab pacerAt 6/min mit größerer Schwankung */
function synthBreathing(pacerAt = 60, total = 360) {
  const lines = ['index,t_ms,rr_raw,rr_ms,hr_bpm,flags,contact_supported,contact_detected,arrival_ms'];
  let t = 0, i = 0;
  while (t < total * 1000) {
    const s = t / 1000;
    const phase = s < pacerAt ? 2 * Math.PI * 0.2 * s : 2 * Math.PI * (0.2 * pacerAt + 0.1 * (s - pacerAt));
    const amp = s < pacerAt ? 0.03 : 0.08;
    const rr = 1000 * (1 + amp * Math.sin(phase));
    t += rr;
    lines.push(`${i++},${t.toFixed(0)},${Math.round(rr * 1.024)},${rr.toFixed(2)},${Math.round(60000 / rr)},0x16,1,1,${t.toFixed(1)}`);
  }
  const meta = { app: 'EKG-Logger', study_id: 'synth-uebung', study_datetime: '2027-01-04T08:00:00Z', synthetic: true,
    actual_duration_seconds: total, protocol: 'uebung', settle_seconds: pacerAt, posture: 'sitzend', mode: 'atemuebung',
    breathing_pattern: '5-5', pacer_inhale_s: 4, pacer_exhale_s: 6, pacer_start_seconds: pacerAt };
  return { 'study_meta.json': JSON.stringify(meta), 'rr_raw.csv': lines.join('\n') };
}

describe('Atemübung: Puls-Hub im Takt und vorher', () => {
  it('Median-Hub im Takt größer als vorher, Hinweissatz, Verlaufsspalten', () => {
    const a = analyseRecording(parseRecordingFiles(synthBreathing()), { timeZone: 'Europe/Berlin' });
    expect(a.hub).toBeTruthy();
    expect(a.hub.cycles.length).toBeGreaterThan(25);
    expect(a.hub.during).toBeGreaterThan(a.hub.before * 2);
    expect(a.row.puls_hub_takt).toBeCloseTo(a.hub.during, 5);
    expect(a.row.puls_hub_vorher).toBeCloseTo(a.hub.before, 5);
    expect(a.msgs).toContain(HUB_NOTE);
    expect(HUB_NOTE).toBe('Nicht mit Ruhewerten vergleichen; langsames Atmen verschiebt die Schwankung ins LF-Band und erhöht RMSSD.');
  });
  it('ohne Taktstart kein Puls-Hub', () => {
    const f = synthBreathing();
    const m = JSON.parse(f['study_meta.json']); delete m.pacer_start_seconds; f['study_meta.json'] = JSON.stringify(m);
    const a = analyseRecording(parseRecordingFiles(f), { timeZone: 'Europe/Berlin' });
    expect(a.hub).toBeNull();
    expect(a.row.puls_hub_takt).toBeNull();
  });
});

describe('Geh-Hinweise aus markers.csv', () => {
  it('liest alarm_alpha1 und alarm_puls, ignoriert andere Marker', () => {
    const markers = { header: ['t_ms', 'ecg_sample', 'ecg_time_s', 'label', 'uncertain'],
      rows: [['60000', '7800', '60.000', 'gehen_ende', '0'], ['420500', '0', '0', 'alarm_alpha1', '0'], ['500000', '0', '0', 'alarm_puls', '1'], ['x', '', '', 'alarm_puls', '0']] };
    expect(alarmsOf(markers)).toEqual([{ t: 420.5, kind: 'alpha1' }, { t: 500, kind: 'puls' }]);
    expect(alarmsOf(null)).toEqual([]);
  });
});
