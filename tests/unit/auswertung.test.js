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
    expect(r.row.stehtest_min).toBe(10);
    expect(r.msgs.join(' ')).toMatch(/Stehtest: Anstieg 22 Schläge\/min von Minute 3 bis 10\./);
  });
  it('Stehtest: bereinigte RR, letzter Wert aus den letzten 30 s, Marker „Aufstehen“ hat Vorrang', async () => {
    const rec = await parseRecordingZip(fs.readFileSync('tests/fixtures/synthetic/synth_05_stehtest.zip'));
    const a0 = analyseRecording(rec, { timeZone: 'Europe/Berlin' });
    // nach 3 min 5 s Stehen beenden, ein Schlag im 3-min-Fenster doppelt gezählt (geteilt)
    const keep = []; for (let i = 0; i < rec.rr.t_ms.length; i++) if (rec.rr.t_ms[i] <= (360 + 185) * 1000) keep.push(i);
    const cut = (a) => Float64Array.from(keep, (i) => a[i]);
    const rr = { t_ms: cut(rec.rr.t_ms), rr_ms: cut(rec.rr.rr_ms), contact_supported: cut(rec.rr.contact_supported), contact_detected: cut(rec.rr.contact_detected), arrival_ms: cut(rec.rr.arrival_ms) };
    const j = rr.t_ms.findIndex((t) => t > 535000);
    const split = (a, f) => Float64Array.from([...a.slice(0, j), ...f(a[j]), ...a.slice(j + 1)]);
    const rrs = { ...rr, rr_ms: split(rr.rr_ms, (v) => [v * 0.45, v * 0.55]), t_ms: split(rr.t_ms, (v) => [v - rr.rr_ms[j] * 0.55, v]),
      contact_supported: split(rr.contact_supported, (v) => [v, v]), contact_detected: split(rr.contact_detected, (v) => [v, v]), arrival_ms: split(rr.arrival_ms, (v) => [v, v]) };
    const a = analyseRecording({ ...rec, rr: rrs }, { timeZone: 'Europe/Berlin' });
    expect(a.row.stehtest_min).toBe(3);
    expect(a.row.anstieg_5min).toBeNull();
    expect(Math.abs(a.row.anstieg_3min - a0.row.anstieg_3min)).toBeLessThan(1);
    expect(a.msgs.join(' ')).toMatch(/Stehtest: Anstieg 2\d Schläge\/min nach 3 Minuten Stehen\./);
    expect(a.notes.join(' ')).toMatch(/kürzer als 10 Minuten/);
    const markers = { header: ['t_ms', 'ecg_sample', 'ecg_time_s', 'label', 'uncertain'], rows: [['370000', '0', '0', 'Aufstehen', '0']] };
    const b = analyseRecording({ ...rec, markers }, { timeZone: 'Europe/Berlin' });
    expect(b.stand_at).toBe(370);
    expect(b.window).toEqual([60, 365]);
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

describe('EKG-Lücken (time_s springt)', () => {
  /** jedes k-te Paket zu 73 Werten entfernen, Werte und time_s gemeinsam */
  const drop = (rec, keepFn) => {
    const x = rec.ecg.ecg_uV, t = rec.ecg.time_s, keep = [];
    for (let i = 0; i < x.length; i++) if (keepFn(i, t[i])) keep.push(i);
    return { ...rec, ecg: { ecg_uV: Float64Array.from(keep, (i) => x[i]), time_s: Float64Array.from(keep, (i) => t[i]) } };
  };
  const zip = (f) => parseRecordingZip(fs.readFileSync(`tests/fixtures/synthetic/${f}`));
  it('Paketverlust 6,6 %: Atmung und Puls-Hub wie ohne Lücken, Lücken gezählt', async () => {
    const rec = await zip('synth_01_ruhe_normal.zip');
    const a0 = analyseRecording(rec, { timeZone: 'Europe/Berlin' });
    const a = analyseRecording(drop(rec, (i) => (Math.floor(i / 73) + 1) % 15 !== 0), { timeZone: 'Europe/Berlin' });
    expect(a.row.atmung_min).toBeCloseTo(a0.row.atmung_min, 1);
    expect(Math.abs(a.row.rsa_bpm - a0.row.rsa_bpm)).toBeLessThan(0.5);
    expect(a.row.ekg_luecken).toBeGreaterThan(30);
    expect(a.row.ekg_luecken_s).toBeCloseTo(a.row.ekg_luecken * 73 / 130, 1);
    expect(a0.row.ekg_luecken).toBe(0);
    expect(a.notes.join(' ')).toMatch(/EKG-Lücken im Auswertefenster/);
  });
  it('Lücke alle 10 s: Kammer-Extraschlag bleibt „eher Kammer“; Schlag in einer Lücke bleibt unklar', async () => {
    const rec = await zip('synth_03_extraschlaege.zip');
    const cut = (t) => !((t * 1000) % 10000 >= 0 && (t * 1000) % 10000 < 73 / 0.13 && t >= 10);
    expect(analyseRecording(drop(rec, (i, t) => cut(t)), { timeZone: 'Europe/Berlin' }).ecto_rows.map((x) => x.kind)).toEqual(['vorhof', 'kammer', 'vorhof']);
    const a = analyseRecording(drop(rec, (i, t) => t < 100 || t >= 130), { timeZone: 'Europe/Berlin' });
    expect(a.ecto_rows.map((x) => x.kind)).toEqual(['vorhof', null, 'vorhof']);
  });
});

describe('Datenqualität im Auswertefenster', () => {
  const zip = (f) => parseRecordingZip(fs.readFileSync(`tests/fixtures/synthetic/${f}`));
  it('saubere Messung: Anteil korrigiert klein, keine RR-Lücken, nicht unsicher', async () => {
    const a = analyseRecording(await zip('synth_01_ruhe_normal.zip'), { timeZone: 'Europe/Berlin' });
    expect(a.row.korrigiert_anteil_pct).toBeLessThan(1);
    expect(a.row.rr_luecken).toBe(0);
    expect(a.row.qualitaet_unsicher).toBe(0);
    expect(a.msgs.join(' ')).not.toMatch(/Messqualität/);
  });
  it('Schläge ohne Hautkontakt wie Messfehler; verlorene Meldung als RR-Lücke', async () => {
    const rec = await zip('synth_01_ruhe_normal.zip');
    const rr = { ...rec.rr, rr_ms: rec.rr.rr_ms.slice(), contact_detected: rec.rr.contact_detected.slice(), arrival_ms: rec.rr.arrival_ms.slice() };
    for (let i = 200; i < 225; i++) { rr.contact_detected[i] = 0; rr.rr_ms[i] *= i % 2 ? 1.35 : 0.7; }
    for (let i = 300; i < rr.arrival_ms.length; i++) rr.arrival_ms[i] += 1900; // zwei Schläge fehlen ab Index 300
    const a0 = analyseRecording(rec, { timeZone: 'Europe/Berlin' });
    const a = analyseRecording({ ...rec, rr }, { timeZone: 'Europe/Berlin' });
    expect(a.row.kontaktverlust).toBe(25);
    expect(a.row.korrigiert_anteil_pct).toBeGreaterThan(5);
    expect(Math.abs(a.td.rmssd - a0.td.rmssd)).toBeLessThan(3);
    expect(a.row.rr_luecken).toBe(1);
    expect(a.row.qualitaet_unsicher).toBe(1);
    expect(a.msgs[1]).toMatch(/^Messqualität eingeschränkt: \d+,\d % der Schläge korrigiert und 1 Lücke im Pulssignal ohne Verbindungsabbruch\./);
    // an einer Neuverbindung zählt der Sprung nicht
    const b = analyseRecording({ ...rec, rr, meta: { ...rec.meta, warnings: ['Neu verbunden ab RR-Index 300 / EKG-Sample 0: RR-Zeitachse (t_ms) ab hier nicht lückenlos'] } }, { timeZone: 'Europe/Berlin' });
    expect(b.row.rr_luecken).toBe(0);
  });
});
