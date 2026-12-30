// EKG-Export ohne persönliche Angaben: nur Erlaubtes kommt hinein, die Auswertung bleibt dieselbe. Synthetische Werte.
import { it, expect } from 'vitest';
import fs from 'node:fs';
import { anonRecording } from '../../docs/anonexport.js';
import { parseRecordingZip, parseRecordingFiles } from '../../docs/analysis/parse.js';
import { analyseEkg } from '../../docs/analysis/ekg.js';

const load = () => parseRecordingZip(fs.readFileSync('tests/fixtures/synthetic/synth_03_extraschlaege.zip'));
const back = (r) => parseRecordingFiles(Object.fromEntries(r.files.map((f) => [f.name, f.data])));
const text = (r) => r.files.map((f) => f.data).join('\n');

it('Persönliches bleibt draußen, auch in unbekannten Feldern, Markern und falschen Typen', async () => {
  const rec = await load();
  Object.assign(rec.meta, { device_name: 'Polar H10 GEHEIM', study_datetime: '2027-01-06T12:00:00Z', note: 'GEHEIM', symptoms: ['GEHEIM'], route: 'GEHEIM', neu: 'GEHEIM', posture: 'GEHEIM', mode: 'ekg',
    settle_seconds: 'GEHEIM', warnings: ['GEHEIM'], motion_seconds: [[3, 5, 'GEHEIM'], 'GEHEIM'], ecg_sampling_rate_estimated_hz: 130.237 });
  rec.markers = { header: ['t_ms', 'ecg_sample', 'ecg_time_s', 'label', 'uncertain'], rows: [['1000', '130', '1.000', 'gespürt', '0'], ['2000', '260', '2.000', 'GEHEIM', '0'], ['3000', '390', '3.000', 'Markierung', '1']] };
  const r = anonRecording(rec, 'ekg-001'), all = text(r);
  expect(all).not.toMatch(/GEHEIM|Polar|2027-01|synth-03/);
  expect(Object.keys(r.meta).sort()).toEqual(['actual_duration_seconds', 'ble_ecg_sequence_gaps', 'duplicate_ecg_packets', 'ecg_sample_count', 'ecg_sampling_rate_estimated_hz', 'ecg_sampling_rate_hz',
    'missing_ecg_samples', 'mode', 'motion_seconds', 'protocol', 'study_id', 'synthetic']);
  expect(r.meta.motion_seconds).toEqual([[3, 5]]); expect(r.meta.ecg_sampling_rate_estimated_hz).toBe(130.2);
  expect(back(r).markers.rows).toEqual([['1000', '130', 'gespürt', '0'], ['3000', '390', 'Markierung', '1']]);
});

it('EKG, Abstände und Auswertung bleiben gleich, mit und ohne Lücke', async () => {
  const ctx = { when: new Date(0), kontext: '', notiz: '', tz: 'UTC', version: 'x' }, run = (x) => analyseEkg(x, { ...ctx, row: {} }).ekg;
  for (const gap of [false, true]) {
    const rec = await load();
    if (gap) for (let i = 9000; i < rec.ecg.time_s.length; i++) rec.ecg.time_s[i] += 2;
    const r = anonRecording(rec, 'ekg-001'), b = back(r);
    expect(r.files[1].data.startsWith(gap ? 'time_s\tecg_uV' : 'ecg_uV\n')).toBe(true);
    expect([...b.ecg.ecg_uV]).toEqual([...rec.ecg.ecg_uV]); expect([...b.rr.rr_ms]).toEqual([...rec.rr.rr_ms]); expect([...b.rr.arrival_ms]).toEqual([...rec.rr.arrival_ms]);
    if (gap) expect(b.ecg.time_s[9000] - b.ecg.time_s[8999]).toBeCloseTo(2 + 1 / 130, 5);
    expect(run(b)).toEqual(run(rec));
  }
});

it('Uhrzeiten statt Zeiten ab Beginn werden auf 0 gesetzt; ohne EKG kein Eintrag', async () => {
  const rec = await load(), day = 1.8e9;
  rec.ecg.time_s = rec.ecg.time_s.map((t) => t + day); rec.rr.arrival_ms = rec.rr.arrival_ms.map((t) => t + day * 1000);
  const r = anonRecording(rec, 'ekg-001');
  expect(text(r)).not.toMatch(/18000\d{5}/); expect(r.files[1].data.startsWith('ecg_uV\n')).toBe(true);
  expect(anonRecording({ ...rec, ecg: null }, 'ekg-001')).toBeNull();
});
