// Auffällige RR-Abstände im EKG nachsehen (docs/analysis/beatcheck.js), nur mit synthetischen Aufnahmen.
import { describe, it, expect } from 'vitest';
import { analyseRecording } from '../../docs/analysis/auswertung.js';
import { resultHtml } from '../../docs/views.js';
import { buildReport } from '../../docs/report.js';

const FS = 130;
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const g = (t, m, s, a) => a * Math.exp(-((t - m) ** 2) / (2 * s * s));
/** Normaler Schlag mit P-Welle; Kammer-Extraschlag: ohne P, breit, flacher, tiefe S-Zacke, hohe T-Welle (µV, t in s ab der R-Zacke) */
const SHAPE = {
  normal: (t) => g(t, -0.16, 0.02, 90) + g(t, 0, 0.011, 1800) + g(t, 0.035, 0.012, -450) + g(t, 0.24, 0.035, 220),
  pvc: (t) => g(t, 0, 0.022, 1300) + g(t, 0.055, 0.025, -1000) + g(t, 0.25, 0.05, 450),
};
SHAPE.pac = SHAPE.normal;

/**
 * Herzschläge mit Extraschlägen. ev: { Schlagnummer: { kind: 'pvc' | 'pac', c: Kopplung in s, swallow: der Gurt meldet ihn nicht } }
 * oder { miss: true } (normaler Schlag, den der Gurt verpasst). lag: EKG-Zeit minus RR-Zeit in s.
 */
function make({ n = 700, rr = 0.64, ev = {}, lag = 1.2, noise = [], lost = [], ecg = true, meta = {}, seed = 7, contactOff = [] } = {}) {
  const r = rng(seed), beats = [{ t: 0, kind: 'normal' }];
  let t = 0;
  for (let i = 1; i < n; i++) {
    const v = rr * (1 + 0.015 * Math.sin(i / 3.1) + 0.012 * (r() - 0.5)), e = ev[i];
    if (e?.kind) { beats.push({ t: t + e.c, ...e }); t += (e.kind === 'pac' ? e.c + 1.1 * rr : 2 * v); beats.push({ t, kind: 'normal' }); } // volle Pause bei PVC
    else if (e?.pause) { t += e.pause; beats.push({ t, kind: 'normal' }); } else { t += v; beats.push({ t, kind: 'normal', ...e }); }
  }
  const off = [], rrMs = [], tMs = [], sup = [], det = []; let last = 0, cum = 0;
  beats.slice(1).forEach((b, k) => {
    if (b.swallow || b.miss) return;
    const d = 1000 * (b.t - last); last = b.t;
    if (lost.some(([a, z]) => b.t >= a && b.t < z)) return; // Meldung verloren: Der Abstand fehlt auch auf der RR-Achse
    for (const x of (noise.some(([a, z]) => b.t >= a && b.t < z) && k % 2 ? [0.42 * d, 0.58 * d] : [d])) { cum += x; rrMs.push(x); tMs.push(cum); sup.push(1); det.push(contactOff.some(([a, z]) => b.t >= a && b.t < z) ? 0 : 1); }
    off.push(b.t);
  });
  const len = Math.floor((t + lag + 1) * FS), x = new Float64Array(len);
  for (const b of beats) for (let k = Math.max(0, Math.floor((b.t + lag - 0.4) * FS)); k < Math.min(len, (b.t + lag + 0.5) * FS); k++) x[k] += SHAPE[b.kind](k / FS - b.t - lag);
  for (let k = 0; k < len; k++) {
    x[k] += 25 * (r() - 0.5) + 60 * Math.sin(k / FS * 1.6);
    if (noise.some(([a, z]) => k / FS - lag >= a - 2 && k / FS - lag < z + 2)) x[k] += 2200 * (r() - 0.5) + 900 * Math.sin(k / FS * 21);
  }
  const rec = {
    meta: { app: 'EKG-Logger', synthetic: true, study_id: 'synth-beat', study_datetime: '2027-03-01T10:00:00Z', actual_duration_seconds: Math.round(t), ecg_sampling_rate_hz: FS, settle_seconds: 0, ...meta },
    rr: { t_ms: Float64Array.from(tMs), rr_ms: Float64Array.from(rrMs), contact_supported: Float64Array.from(sup), contact_detected: Float64Array.from(det), arrival_ms: null },
    ecg: ecg ? { ecg_uV: x, time_s: Float64Array.from(x, (_, i) => i / FS) } : null,
  };
  return { rec, beats };
}
const run = (o) => { const { rec, beats } = make(o); return { a: analyseRecording(rec, { timeZone: 'Europe/Berlin' }), rec, beats, txt: '' }; };
const MODES = {
  Gehen: { protocol: 'gehen', posture: 'gehend', walk_end_seconds: 330, recovery_posture: 'stehend' },
  Aktivität: { protocol: 'aktivitaet', activity: 'haushalt', posture: 'aktiv' },
  Ruhe: { protocol: 'ruhe', posture: 'liegend' },
};
const counts = (a) => [a.row.extraschlaege, a.row.messfehler, a.row.unklare_abstaende];
const text = (a) => a.msgs.join(' ');

for (const [name, meta] of Object.entries(MODES)) {
  describe(`Extraschläge im EKG nachsehen: ${name}`, () => {
    it('verschluckter Extraschlag: Der Gurt meldet nur einen doppelt langen Abstand', () => {
      const { a, beats } = run({ meta, ev: { 300: { kind: 'pvc', c: 0.4, swallow: true } } });
      expect(a.art.missed.length).toBe(1); // aus den RR-Abständen allein sieht es wie ein verpasster Schlag aus
      expect(counts(a)).toEqual([1, 0, 0]);
      const e = a.ecto_rows[0], b = beats.find((x) => x.kind === 'pvc');
      expect(e.kind).toBe('kammer');
      expect(Math.abs(e.ecg_s - (b.t + 1.2))).toBeLessThan(0.02);
      expect(Math.abs(e.t - b.t)).toBeLessThan(0.08);
      expect(Math.abs(e.coupling_ms - 400)).toBeLessThan(20);
      expect(e.snip.v[e.snip.at]).toBeGreaterThan(700);
      expect(text(a)).toMatch(/1 Extraschlag erkannt, im EKG bestätigt/);
      expect(text(a)).not.toMatch(/Erkennungsfehler/);
    });
    it('gemeldete Extraschläge: eher Vorhof und eher Kammer', () => {
      const { a } = run({ meta, ev: { 200: { kind: 'pac', c: 0.45 }, 300: { kind: 'pvc', c: 0.42 } } });
      expect(counts(a)).toEqual([2, 0, 0]);
      expect(a.ecto_rows.map((e) => e.kind)).toEqual(['vorhof', 'kammer']);
      expect([a.row.extraschlaege_vorhof, a.row.extraschlaege_kammer]).toEqual([1, 1]);
    });
    it('viele Extraschläge (über 1 %): alle gezählt, kein „schlechter Gurtkontakt“', () => {
      const ev = {}; for (let k = 0; k < 24; k++) ev[40 + k * 26] = { kind: 'pvc', c: 0.36 + 0.005 * k, swallow: k % 3 !== 0 };
      const { a } = run({ meta, ev });
      expect(counts(a)).toEqual([24, 0, 0]);
      expect(a.row.extraschlaege_kammer).toBe(24);
      expect(text(a)).not.toMatch(/Gurtkontakt|Viele Störungen/);
    });
    it('echter verpasster Normalschlag bleibt ein Erkennungsfehler', () => {
      const { a } = run({ meta, ev: { 300: { miss: true } } });
      expect(counts(a)).toEqual([0, 1, 0]);
      expect(text(a)).toMatch(/1 Erkennungsfehler korrigiert/);
    });
    it('Bewegungsstörung: unklar statt Extraschlag; bestätigte Extraschläge anderswo bleiben gezählt', () => {
      const { a } = run({ meta, noise: [[100, 112], [250, 262]], ev: { 300: { kind: 'pvc', c: 0.4, swallow: true }, 500: { kind: 'pvc', c: 0.4 } } });
      expect(a.row.extraschlaege).toBe(2);
      expect(a.row.messfehler).toBe(0);
      expect(a.row.unklare_abstaende).toBeGreaterThan(4);
      expect(text(a)).toMatch(/\d+ unklare Abstände, EKG ansehen\. Das EKG ist dort gestört/);
      expect(text(a)).not.toMatch(/Erkennungsfehler korrigiert/);
      if (a.noise) { expect(a.noise.noisy).toBe(true); expect(text(a)).toMatch(/vermutlich schlechter Gurtkontakt/); }
    });
    it('ohne EKG: unklare Abstände, weder Erkennungsfehler noch Gurtkontakt behauptet', () => {
      const ev = {}; for (let k = 0; k < 9; k++) ev[60 + k * 65] = { kind: 'pvc', c: 0.4, swallow: true };
      const { a } = run({ meta, ev, ecg: false });
      expect(counts(a)).toEqual([0, 0, 9]);
      expect(text(a)).toMatch(/9 unklare Abstände, EKG ansehen\. Dafür fehlt ein auswertbares EKG/);
      expect(text(a)).not.toMatch(/Erkennungsfehler korrigiert|Gurtkontakt/);
    });
    it('die Korrektur und damit RMSSD und α1 hängen nicht vom EKG ab', () => {
      const ev = { 200: { kind: 'pvc', c: 0.4, swallow: true }, 400: { kind: 'pvc', c: 0.42 } };
      const p = run({ meta, ev }).a, q = run({ meta, ev, ecg: false }).a;
      expect(p.art).toEqual(q.art);
      for (const k of ['rmssd', 'dfa_a1', 'sdnn', 'gehen_dfa_a1_median', 'erholung_rmssd_60s', 'korrigiert_anteil_pct']) expect(p.row[k]).toEqual(q.row[k]);
    });
    it('Ergebnis und Bericht zeigen Zeitpunkt und EKG-Ausschnitt', () => {
      const { a, rec } = run({ meta, ev: { 300: { kind: 'pvc', c: 0.4, swallow: true }, 450: { kind: 'pvc', c: 0.4 } } });
      const m = { ...rec.meta, started: rec.meta.study_datetime }, res = { ...a, id: 'x' };
      for (const html of [resultHtml({ a: res, meta: m, rows: [] }), buildReport(res, [], m)]) {
        expect(html.match(/aria-label="EKG-Ausschnitt/g).length).toBe(2);
        expect(html).toContain('3:12'); // Schlag 300 bei 0,64 s
      }
    });
  });
}

describe('Extraschläge im EKG: Sonderfälle', () => {
  const meta = MODES.Gehen;
  it('sehr früher Schlag unter 0,3 s geht nicht verloren', () => {
    const { a } = run({ meta, rr: 0.56, ev: { 300: { kind: 'pvc', c: 0.27, swallow: true } } });
    expect(counts(a)).toEqual([1, 0, 0]);
    expect(a.ecto_rows[0].coupling_ms).toBeLessThan(300);
  });
  it('zusätzlich gemeldeter Schlag ohne QRS ist ein Erkennungsfehler', () => {
    const { rec } = make({ meta });
    const rr = rec.rr, v = Array.from(rr.rr_ms); v.splice(300, 1, 0.45 * v[300], 0.55 * v[300]);
    let t = 0; rec.rr = { rr_ms: Float64Array.from(v), t_ms: Float64Array.from(v, (x) => (t += x)), contact_supported: null, contact_detected: null, arrival_ms: null };
    const a = analyseRecording(rec, { timeZone: 'Europe/Berlin' });
    expect(a.row.extraschlaege).toBe(0); expect(a.row.messfehler).toBeGreaterThan(0); expect(a.row.unklare_abstaende).toBe(0);
  });
  it('verlorene Meldungen verschieben die RR-Achse: Extraschläge davor und danach werden gefunden', () => {
    const { a } = run({ meta, lost: [[200, 203]], ev: { 150: { kind: 'pvc', c: 0.4, swallow: true }, 450: { kind: 'pvc', c: 0.4, swallow: true }, 600: { kind: 'pvc', c: 0.4, swallow: true } } });
    expect(counts(a)).toEqual([3, 0, 0]);
  });
  it('langer Abstand ohne Schlag im EKG: weder Extraschlag noch Fehler', () => {
    const { a } = run({ meta, ev: { 300: { pause: 1.3 } } });
    expect(counts(a)).toEqual([0, 0, 0]);
    expect(text(a)).toMatch(/1 längerer Abstand, in dem auch das EKG keinen Herzschlag zeigt/);
  });
  it('fehlender Hautkontakt bei sauberem EKG-Rest: Gurtkontakt wird gemeldet', () => {
    const { a } = run({ meta, contactOff: [[100, 112]] });
    expect(a.noise.noisy).toBe(true);
    expect(text(a)).toMatch(/schlechter Gurtkontakt/);
  });
  it('falsch erkannte Zacken bei sauberem EKG: Erkennungsfehler, aber kein Gurtkontakt', () => {
    const ev = {}; for (let k = 0; k < 12; k++) ev[60 + k * 45] = { miss: true };
    const { a } = run({ meta, ev });
    expect(counts(a)).toEqual([0, 12, 0]);
    expect(text(a)).not.toMatch(/Gurtkontakt/);
  });
});
