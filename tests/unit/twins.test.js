// Doppelt gespeicherte Herzschläge (zwei Verbindungen am selben Gurt, bis App 2.5): synthetische Aufnahmen werden verdoppelt
// und müssen danach dieselben Ergebnisse liefern wie das Original.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { unzipRecording, parseRecordingFiles, dropTwins } from '../../docs/analysis/parse.js';
import { analyseRecording } from '../../docs/analysis/auswertung.js';

const FIX = 'tests/fixtures/synthetic';
const dec = new TextDecoder();
const load = async (f) => new Map([...await unzipRecording(fs.readFileSync(`${FIX}/${f}`))].map(([k, v]) => [k.split('/').pop(), dec.decode(v)]));

/** RR-Folge → Dateien; double: jede Meldung doppelt, Zeiten auf der gestreckten RR-Achse wie in der App */
function build(files, double) {
  const src = parseRecordingFiles(files), meta = JSON.parse(files.get('study_meta.json')), out = new Map(files);
  const n = src.rr.rr_ms.length, rows = ['index,t_ms,rr_raw,rr_ms,hr_bpm,flags,contact_supported,contact_detected,arrival_ms'], old = [], neu = [];
  let t = 0, k = 0, real = 0;
  for (let i = 0; i < n; i++) {
    const v = src.rr.rr_ms[i]; real += v; old.push(real);
    // die erste Meldung steht nur einmal da: Die App überspringt die allererste, also eine der beiden Kopien
    for (let c = 0; c < (double && i ? 2 : 1); c++) { t += v; rows.push([k++, Math.round(t), Math.round(v * 1.024), v, 60, '0x16', 1, 1, (real + 100 + c * 0.6).toFixed(1)].join(',')); }
    neu.push(t);
  }
  const map = (ms) => { if (ms >= old[n - 1]) return neu[n - 1] + ms - old[n - 1]; const i = old.findIndex((x) => x > ms); return (i ? neu[i - 1] : 0) + ms - (i ? old[i - 1] : 0); };
  for (const key of ['stand_at_seconds', 'walk_end_seconds', 'pacer_start_seconds']) if (typeof meta[key] === 'number') meta[key] = map(meta[key] * 1000) / 1000;
  out.set('study_meta.json', JSON.stringify(meta)); out.set('rr_raw.csv', rows.join('\n')); out.delete('markers.csv');
  return out;
}

describe('doppelt gespeicherte Herzschläge', () => {
  for (const f of ['synth_01_ruhe_normal.zip', 'synth_03_extraschlaege.zip', 'synth_05_stehtest.zip', 'synth_06_gehen.zip']) {
    it(`${f}: gleiche Ergebnisse wie ohne Dopplung`, async () => {
      const files = await load(f), one = parseRecordingFiles(build(files, false)), two = parseRecordingFiles(build(files, true));
      expect(one.meta.rr_twins_removed).toBeUndefined();
      expect(two.meta.rr_twins_removed).toBe(one.rr.rr_ms.length - 1);
      expect(Array.from(two.rr.rr_ms)).toEqual(Array.from(one.rr.rr_ms));
      two.rr.t_ms.forEach((v, i) => expect(Math.abs(v - one.rr.t_ms[i])).toBeLessThan(2));
      const a = analyseRecording(one, { timeZone: 'Europe/Berlin' }), b = analyseRecording(two, { timeZone: 'Europe/Berlin' });
      for (const k of ['puls', 'rmssd', 'sdnn', 'stressindex', 'extraschlaege', 'gehen_puls_gleichmaessig', 'gehen_dfa_a1_median', 'anstieg_10min']) {
        if (a.row[k] == null) expect(b.row[k]).toBe(a.row[k]);
        else expect(Math.abs(b.row[k] - a.row[k])).toBeLessThan(0.02 * Math.abs(a.row[k]) + 1e-6);
      }
      expect([...(b.notes || [])].join(' ')).toMatch(/doppelt gespeicherte Herzschläge entfernt/);
    });
  }
  const rr = (x, a) => { let t = 0; return { rr_ms: Float64Array.from(x), t_ms: Float64Array.from(x, (v) => (t += v)), arrival_ms: a && Float64Array.from(a) }; };
  it('echte gleich lange Schläge und einzelne Paare bleiben', () => {
    const x = Array.from({ length: 40 }, () => 1000);
    expect(dropTwins(rr(x, x.map((_, i) => i * 1000))).dropped).toBe(0);
    // vier Paare in einer Meldung hintereinander: unter der Mindestlänge
    expect(dropTwins(rr([900, 900, 910, 910, 920, 920, 930, 930, 950], [0, 0, 900, 900, 1800, 1800, 2700, 2700, 3600])).dropped).toBe(0);
    expect(dropTwins(rr(x, null)).dropped).toBe(0);
  });
  it('Meldungen mit zwei Abständen, Umrechnung von Zeit und Index', () => {
    const x = [], a = [];
    for (let i = 0; i < 8; i++) { const p = [900 + i, 950 + i]; x.push(...p, ...p); a.push(...Array(4).fill(i * 1850)); }
    const d = dropTwins(rr(x, a));
    expect(d.dropped).toBe(16); expect(d.rr.rr_ms.length).toBe(16);
    expect(Array.from(d.rr.rr_ms.slice(0, 4))).toEqual([900, 950, 901, 951]);
    expect(d.mapI(8)).toBe(4);
    expect(d.mapT(x.reduce((p, q) => p + q, 0))).toBeCloseTo(d.rr.rr_ms.reduce((p, q) => p + q, 0), 6);
  });
});
