// Regressionstests aus dem Audit (doku/AUDIT.md). Nur synthetische Signale, keine Paritätstests.
import { describe, it, expect } from 'vitest';
import { analyseRecording } from '../../docs/analysis/auswertung.js';
import { ecgAnalysis } from '../../docs/analysis/ecg.js';
import { baevsky, detrendRr, timeDomain, checkedRr, analysisWindow } from '../../docs/analysis/hrv.js';
import { makeEcg, rng, gauss } from '../../tools/audit/synth.mjs';

/** Aufnahme ohne EKG aus einer RR-Folge */
const recFrom = (rr, extra = {}) => {
  let s = 0;
  return { meta: { study_datetime: '2027-01-01T07:00:00Z', study_id: 'x', settle_seconds: 0, protocol: 'ruhe', ...extra }, rr: { t_ms: rr.map((v) => (s += v)), rr_ms: rr }, ecg: null, markers: null };
};
/** 6 min Ruhe-RR: Atemschwankung (RSA, 0,25 Hz) plus langsame Drift des Pulses, drift = Änderung in ms über die Messung */
const rrSeries = (drift, seed = 3) => {
  const r = rng(seed), out = []; let t = 0;
  while (t < 360) { const v = 900 - drift * (t / 360) + 18 * Math.sin(2 * Math.PI * 0.25 * t) + 6 * gauss(r) / 3; out.push(v); t += v / 1000; }
  return out;
};

describe('Audit 2.4.0: Stressindex und SDNN ohne Trendbereinigung', () => {
  it('Stressindex = Baevsky der bereinigten, nicht trendbereinigten Folge; SDNN ebenso', () => {
    const a = analyseRecording(recFrom(rrSeries(80)), { timeZone: 'Europe/Berlin' });
    const rec = recFrom(rrSeries(80)), { rrClean } = checkedRr(rec.rr);
    const seg = analysisWindow(rec.meta, rec.rr, rrClean, null).seg; // Auswertefolge (bereinigt, nicht trendbereinigt)
    expect(a.bv.si).toBeCloseTo(baevsky(seg).si, 6);
    expect(a.td.sdnn).toBeCloseTo(timeDomain(seg).sdnn, 6);
  });
  it('langsame Drift verdoppelt den Stressindex nicht mehr', () => {
    const calm = analyseRecording(recFrom(rrSeries(0)), { timeZone: 'Europe/Berlin' }).bv.si;
    const drift = analyseRecording(recFrom(rrSeries(80)), { timeZone: 'Europe/Berlin' }).bv.si;
    // Gegenprobe: die trendbereinigte Folge würde den Index stark verändern (Fehler des alten Stands)
    const rec = recFrom(rrSeries(80)), { rrClean } = checkedRr(rec.rr);
    const seg = analysisWindow(rec.meta, rec.rr, rrClean, null).seg;
    expect(baevsky(detrendRr(seg)).si / baevsky(seg).si).toBeGreaterThan(1.3);
    expect(drift).toBeLessThan(calm * 1.2);   // Drift vergrößert die Spannweite → Index sinkt, nicht steigt
  });
});

describe('Audit: Pulstrend aus bereinigter Folge', () => {
  it('ein verpasster Schlag verändert den Pulstrend nicht', () => {
    const rr = rrSeries(0), dirty = rr.slice();
    dirty.splice(100, 2, rr[100] + rr[101]);
    const t0 = analyseRecording(recFrom(rr), { timeZone: 'Europe/Berlin' }).trend;
    const t1 = analyseRecording(recFrom(dirty), { timeZone: 'Europe/Berlin' }).trend;
    expect(Math.abs(t1 - t0)).toBeLessThan(0.15);
  });
});

describe('Audit: Kohärenz Atmung–Herz bei wenigen Welch-Segmenten', () => {
  it('kurzes Fenster, nicht gekoppelt: keine Kohärenz ausgeben (früher immer 1,00)', () => {
    for (const dur of [70, 90]) for (const seed of [1, 2]) {
      const { x, fs } = makeEcg({ dur, breathBpm: 12, coupled: false, seed });
      const r = ecgAnalysis(x, fs);
      expect(Number.isNaN(r.breath_coh)).toBe(true);
      expect(r.breath_coh_nseg).toBeLessThan(6);
    }
  });
  it('300 s: nicht gekoppelt niedrig, gekoppelt hoch, Segmentzahl ≥ 6', () => {
    const un = ecgAnalysis(...Object.values((({ x, fs }) => ({ x, fs }))(makeEcg({ dur: 300, breathBpm: 12, coupled: false, seed: 2 }))));
    expect(un.breath_coh_nseg).toBeGreaterThanOrEqual(6);
    expect(un.breath_coh).toBeLessThan(0.6);
    const co = ecgAnalysis(...Object.values((({ x, fs }) => ({ x, fs }))(makeEcg({ dur: 300, breathBpm: 12, coupled: true, seed: 2 }))));
    expect(co.breath_coh).toBeGreaterThan(0.7);
  });
});

describe('Audit: EDR-Atemfrequenz unter 6/min', () => {
  it('4/8-Atmung (5/min) wird als etwa 5/min erkannt, nicht als 6/min', () => {
    for (const [b, seed] of [[5, 3], [4.5, 4], [6, 5]]) {
      const { x, fs } = makeEcg({ dur: 300, breathBpm: b, seed });
      const r = ecgAnalysis(x, fs);
      expect(Math.abs(r.breath_raw_min - b)).toBeLessThan(0.6);
    }
  });
});

describe('Ergebniskarte: 7-Tage-Mittel und LF/HF bei langsamer Atmung', async () => {
  const { weekMean } = await import('../../docs/history.js');
  const DAY = 86400000, t0 = Date.parse('2027-01-10T07:00:00Z');
  const row = (id, dDays, extra = {}) => ({ id, kind: 'rec', time: t0 - dDays * DAY, protocol: 'ruhe', lage: 'liegend', kontext: 'morgens', rohdaten: 1, puls: 60, rmssd: 40, ...extra });
  it('Mittel der letzten 7 Tage: nur gleiche Art, ohne die Messung selbst, RMSSD geometrisch', () => {
    const rows = [row('cur', 0, { rmssd: 99 }), row('a', 1, { rmssd: 20 }), row('b', 3, { rmssd: 80 }), row('alt', 8, { rmssd: 500 }),
      row('sitz', 2, { lage: 'sitzend', rmssd: 500 }), row('demo', 2, { demo: true, rmssd: 500 }), row('unsicher', 2, { qualitaet_unsicher: 1, rmssd: 500 })];
    const m = weekMean(rows, rows[0], 'rmssd', { log: true });
    expect(m.n).toBe(2); expect(m.v).toBeCloseTo(40, 9);       // √(20·80)
    expect(weekMean(rows, rows[0], 'puls').v).toBe(60);
    expect(weekMean([rows[0]], rows[0], 'rmssd')).toBeNull();
  });
  it('Atmung unter 9/min: LF/HF und n.u.-Anteile werden nicht ausgegeben', async () => {
    const fs = await import('node:fs');
    const { parseRecordingZip } = await import('../../docs/analysis/parse.js');
    const a = analyseRecording(await parseRecordingZip(fs.readFileSync('tests/fixtures/synthetic/synth_02_langsame_atmung.zip')), { timeZone: 'Europe/Berlin' });
    expect(a.row.atmung_min).toBeLessThan(9);
    expect(a.fd.atmung_langsam).toBe(1); expect(Number.isNaN(a.fd.lf_hf)).toBe(true); expect(a.row.lf_hf).toBeNull();
    const b = analyseRecording(await parseRecordingZip(fs.readFileSync('tests/fixtures/synthetic/synth_01_ruhe_normal.zip')), { timeZone: 'Europe/Berlin' });
    expect(b.fd.atmung_langsam).toBe(0); expect(b.fd.lf_hf).toBeGreaterThan(0);
  });
});
