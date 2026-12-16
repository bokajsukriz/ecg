// Live-Werte: Fehlerfilter, Fenster für RMSSD und α1, α1-Hinweis, Puls-Hub. Nur synthetische Folgen.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LiveFilter, LiveCalc, hubSummary, rmssdOf, alphaAlertStep } from '../../docs/live.js';
import { parseRecordingZip } from '../../docs/analysis/parse.js';
import { analyseRecording } from '../../docs/analysis/auswertung.js';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'synthetic');

function run(seq) {
  const f = new LiveFilter(), out = [];
  for (const r of seq) out.push(...f.push(r));
  out.push(...f.flush());
  return out;
}
const base = (n, v = 800) => Array.from({ length: n }, (_, i) => v + 6 * Math.sin(i / 2));

describe('Fehlerfilter live', () => {
  it('ausgelassener Schlag (doppelter Abstand) wird ersetzt', () => {
    const seq = [...base(12), 1600, ...base(8)];
    const o = run(seq);
    expect(o[12].replaced).toBe(true);
    expect(o[12].rr).toBeCloseTo(800, -1);
    expect(o.filter((x) => x.replaced)).toHaveLength(1);
  });
  it('fälschlich geteilter Schlag (zwei halbe Abstände) wird ersetzt', () => {
    const o = run([...base(12), 400, 400, ...base(8)]);
    expect(o[12].replaced && o[13].replaced).toBe(true);
    expect(o.filter((x) => x.replaced)).toHaveLength(2);
  });
  it('Vorhof-Extraschlag (−25 %, danach Pause +20 %) ersetzt beide', () => {
    const o = run([...base(12), 600, 960, ...base(8)]);
    expect(o[12].replaced).toBe(true);
    expect(o[13].replaced).toBe(true);
    expect(o.filter((x) => x.replaced)).toHaveLength(2);
  });
  it('plötzlicher, anhaltender Pulsabfall beim Stehenbleiben bleibt', () => {
    const o = run([...base(12, 505), 692, 792, 815, 820, 818, 822, 819]);
    expect(o.filter((x) => x.replaced)).toHaveLength(0);
  });
  it('glatter Anstieg bleibt', () => {
    const o = run(Array.from({ length: 60 }, (_, i) => 900 - 6 * i));
    expect(o.filter((x) => x.replaced)).toHaveLength(0);
  });
  it('Zeitachse ist die Summe der Roh-Abstände, ein Schlag Verzögerung', () => {
    const f = new LiveFilter();
    expect(f.push(800)).toHaveLength(0);
    const d = f.push(800);
    expect(d).toHaveLength(1);
    expect(d[0].t).toBeCloseTo(0.8);
  });
});

describe('Live-Fenster', () => {
  it('RMSSD bei T = 60, 65, 70 … s mit Fenster (T − 60, T], vorher „sammelt“', () => {
    const c = new LiveCalc({ rmssd: true });
    const ev = [];
    for (let i = 0; i < 100; i++) ev.push(...c.feed([1000 + (i % 2 ? 20 : -20)]));
    const coll = ev.filter((e) => e.type === 'collect');
    expect(coll[0].left).toBe(60);
    expect(coll.at(-1).left).toBeLessThanOrEqual(2);
    const r = ev.filter((e) => e.type === 'rmssd');
    expect(r.map((e) => e.T)).toEqual([60, 65, 70, 75, 80, 85, 90, 95]);
    // Schläge mit Ende in (0, 60]: 60 Schläge à 1 s (Ende 1 … 60)
    expect(r[0].n).toBe(60);
    expect(r[0].value).toBeCloseTo(40, 5);
    expect(r[0].valid).toBe(true);
    expect(r[0].first.T).toBe(60);
  });
  it('ungültig bei mehr als 5 % ersetzten Schlägen; nach 3 ungültigen „Gurt prüfen“', () => {
    const c = new LiveCalc({ rmssd: true });
    const seq = [];
    for (let i = 0; i < 90; i++) seq.push(i > 10 && i % 8 === 0 ? 2000 : 1000 + (i % 2 ? 10 : -10));
    const ev = c.feed(seq).filter((e) => e.type === 'rmssd');
    expect(ev[0].valid).toBe(false);
    expect(ev[2].checkStrap).toBe(true);
  });
  it('α1 bei T = 120, 140 … s mit Fenster (T − 120, T], mindestens 50 Schläge', () => {
    const c = new LiveCalc({ rmssd: false, alpha: true });
    let s = 1; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const ev = c.feed(Array.from({ length: 260 }, () => 600 + 30 * (rnd() - 0.5))).filter((e) => e.type === 'alpha');
    expect(ev.map((e) => e.T)).toEqual([120, 140]);
    expect(ev[0].n).toBeGreaterThan(190);
    expect(ev[0].valid).toBe(true);
    expect(Number.isFinite(ev[0].value)).toBe(true);
  });
});

/** α1-Hinweis: Fensterergebnisse (Zahl = gültig, null = ungültig) alle 20 s ab 120 s */
function alertSeq(values) {
  const st = { belowRun: 0, lastAlertT: -Infinity };
  return values.map((v, k) => alphaAlertStep(st, { T: 120 + 20 * k, value: v, valid: v != null }));
}
describe('α1-Hinweis', () => {
  it('zwei gültige Werte unter 0,75 → Hinweis', () => {
    expect(alertSeq([0.9, 0.7, 0.7])).toEqual([false, false, true]);
  });
  it('ungültiges Fenster dazwischen → kein Hinweis', () => {
    expect(alertSeq([0.7, null, 0.7, 0.9])).toEqual([false, false, false, false]);
  });
  it('zweiter Hinweis frühestens nach 120 s', () => {
    // Hinweis bei T = 140; danach jede Folge unter der Schwelle, nächster frühestens bei T ≥ 260
    const a = alertSeq([0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 0.7]);
    const Ts = a.map((x, k) => (x ? 120 + 20 * k : null)).filter((x) => x != null);
    expect(Ts[0]).toBe(140);
    expect(Ts[1] - Ts[0]).toBeGreaterThanOrEqual(120);
  });
  it('echte Rechnung: Hinweis erst nach zwei Fenstern unter der Schwelle, nicht nach dem Stehenbleiben', () => {
    // weißes Rauschen hat α1 ≈ 0,5; erst 300 s glatte Folge (α1 hoch), dann Rauschen
    let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const smooth = []; let x = 0;
    for (let i = 0; i < 500; i++) { x = 0.97 * x + 8 * (rnd() - 0.5); smooth.push(600 + x); }
    const noisy = Array.from({ length: 700 }, () => 520 + 20 * (rnd() - 0.5));
    const c = new LiveCalc({ alpha: true, rmssd: false });
    const ev = c.feed([...smooth, ...noisy]).filter((e) => e.type === 'alpha');
    const firstBelow = ev.find((e) => e.below);
    const alert = ev.find((e) => e.alert);
    expect(alert).toBeTruthy();
    expect(alert.T).toBeGreaterThanOrEqual(firstBelow.T + 20);
    const c2 = new LiveCalc({ alpha: true, rmssd: false, walkEnd: 250 });
    expect(c2.feed([...smooth, ...noisy]).filter((e) => e.alert)).toHaveLength(0);
  });
});

describe('Puls-Hub', () => {
  it('Atemübung: 1 min Atmung 14/min mit kleiner Schwankung, dann 6/min mit großer → im Takt deutlich mehr Hub', () => {
    const rr = []; let t = 0;
    while (t < 360) {
      const slow = t >= 60;
      const f = slow ? 6 / 60 : 14 / 60, amp = slow ? 90 : 15;
      const v = 900 + amp * Math.sin(2 * Math.PI * f * t);
      rr.push(v); t += v / 1000;
    }
    const h = hubSummary(rr, 60, 10);
    expect(h.before).toBeGreaterThan(0);
    expect(h.during).toBeGreaterThan(3 * h.before);
    const c = new LiveCalc({ rmssd: false, pacer: { start_s: 60, cycle_s: 10 } });
    const ev = c.feed(rr).filter((e) => e.type === 'hub');
    expect(ev[0].T).toBe(70);
    expect(ev.at(-1).mean3).toBeCloseTo(h.cycles.slice(-3).reduce((a, x) => a + x.hub, 0) / 3, 0);
  });
});

describe('Live-RMSSD gegen vollständige Korrektur (synthetische Aufnahmen)', () => {
  for (const file of ['synth_01_ruhe_normal.zip', 'synth_03_extraschlaege.zip', 'synth_04_messfehler.zip']) {
    it(file, async () => {
      const rec = await parseRecordingZip(fs.readFileSync(path.join(FIX, file)));
      const a = analyseRecording(rec, { timeZone: 'Europe/Berlin' });
      const w0 = a.window[0], w1 = a.window[1] ?? Infinity;
      const out = run(Array.from(rec.rr.rr_ms));
      const live = rmssdOf(out.filter((x) => x.t > w0 && x.t <= w1).map((x) => x.rr));
      expect(Math.abs(live - a.td.rmssd)).toBeLessThan(1.5);
    });
  }
});
