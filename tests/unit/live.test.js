// Live-Werte: Fehlerfilter, Fenster für RMSSD und α1, α1-Hinweis, Puls-Hub. Nur synthetische Folgen.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LiveFilter, LiveCalc, LiveRmssd, hubSummary, rmssdOf, alphaAlertStep } from '../../docs/live.js';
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

/** Live-RMSSD Schlag für Schlag wie im Betrieb; der Taktstart kommt erst, wenn die Gurtzeit ihn erreicht */
function liveRmssd(rr, { settle = 0, pacer = null } = {}) {
  const c = new LiveCalc({ sections: [pacer == null ? settle : 0] }), ev = []; let t = 0, sent = false;
  for (const r of rr) {
    if (pacer != null && !sent && t + r / 1000 > pacer) { c.set({ sections: [0, pacer] }); sent = true; }
    t += r / 1000; ev.push(...c.feed([r]));
  }
  return { ev, c, vals: ev.filter((e) => e.type === 'rmssd') };
}
const alt = (n, a, b) => Array.from({ length: n }, (_, i) => (i % 2 ? b : a));
const near = (v, lo, hi) => { expect(v).toBeGreaterThanOrEqual(lo - 1); expect(v).toBeLessThanOrEqual(hi + 1); };

describe('Live-RMSSD: Sitzung und letzte 60 s', () => {
  it('A: nach dem Einschwingen zählt davor nichts mit, beide Werte immer 40', () => {
    const { vals } = liveRmssd([800, 700, 700, 710, 720, 950, 1050, 980, 900, 450, 430, 900, ...alt(220, 920, 880)], { settle: 30 });
    expect(vals[0].T).toBe(60); expect(vals.map((e) => e.T)).toEqual(vals.map((_, i) => 60 + 5 * i)); expect(vals.length).toBeGreaterThan(25);
    for (const e of vals) { near(e.session.value, 40, 40); near(e.last60.value, 40, 40); expect(e.session.valid && e.last60.valid).toBe(true); }
  });
  it('B: ein doppelt langer 3. Abstand wird nachträglich ersetzt', () => {
    const rr = alt(200, 920, 880); rr[2] = 1800;
    const { vals, c } = liveRmssd(rr);
    expect(c.rm.beats.filter((b) => b.replaced)).toHaveLength(1); expect(c.rm.beats[2].replaced).toBe(true);
    expect(vals[0].T).toBe(60);
    for (const e of vals) { near(e.session.value, 39, 40); near(e.last60.value, 39, 40); }
    expect(c.beats[2].rr).toBe(1800); // der gemeinsame Live-Filter (α1, Puls-Hub) bleibt unverändert
  });
  it('C: Atemübung mit zwei getrennten Abschnitten', () => {
    const { ev, vals } = liveRmssd([...alt(67, 910, 890), ...alt(200, 940, 860)], { pacer: 60.3 });
    expect(vals.slice(0, 2).map((e) => e.T)).toEqual([60, 95]); // T = 65 bis 90: kein Wert
    near(vals[0].session.value, 20, 20); near(vals[0].last60.value, 20, 20);
    for (const e of vals.slice(1)) { near(e.session.value, 79, 80); near(e.last60.value, 79, 80); near(e.before.value, 20, 20); }
    const coll = ev.filter((e) => e.type === 'collect' && e.t0 === 60.3);
    expect(coll[0].left).toBeGreaterThan(30); expect(coll[0].left).toBeLessThanOrEqual(35); expect(coll.at(-1).left).toBe(1);
  });
  it('sammelt bis 60 s, mit längerem Einschwingen bis 30 s danach', () => {
    const e = liveRmssd(alt(120, 1010, 990)).ev; expect(e[0]).toMatchObject({ type: 'collect', left: 59 });
    const l = liveRmssd(alt(120, 1010, 990), { settle: 60 }); expect(l.vals[0].T).toBe(90); expect(l.ev[0].left).toBe(89);
  });
  it('Einschwingen überspringen setzt den Startpunkt vor', () => {
    const c = new LiveCalc({ sections: [60] }); c.feed(alt(20, 1010, 990)); c.set({ sections: [20] });
    expect(c.feed(alt(60, 1010, 990)).find((e) => e.type === 'rmssd')).toMatchObject({ T: 60, t0: 20 });
  });
  it('grau über 5 % je Fenster getrennt; nach 3 Werten „Gurt prüfen“', () => {
    const rr = alt(300, 1010, 990); for (let i = 200; i < 240; i += 8) rr[i] = 2000;
    const { vals } = liveRmssd(rr), bad = vals.filter((e) => !e.last60.valid);
    expect(bad.length).toBeGreaterThan(2); expect(bad.every((e) => e.last60.replacedPct > 5 && e.session.valid)).toBe(true); expect(bad[2].checkStrap).toBe(true);
    expect(vals.at(-1).last60.valid).toBe(true); expect(vals.at(-1).checkStrap).toBe(false);
    expect(vals.every((e) => e.last60.valid === e.last60.replacedPct <= 5)).toBe(true);
  });
  it('nach einer Verbindungslücke (base) beginnt das Raster neu', () => {
    const r = new LiveRmssd({ sections: [100.4], base: 100.4 }), f = new LiveFilter(); f.cum = 100400;
    const ev = []; for (const x of alt(100, 1010, 990)) { r.add(f.push(x)); ev.push(...r.poll(f.cum / 1000)); }
    expect(ev.find((e) => e.type === 'rmssd').T).toBeCloseTo(160.4);
  });
  // Sollwerte aus reference/live_metrics.py (unabhängig in Python gerechnet)
  const exp = JSON.parse(fs.readFileSync(path.join(FIX, 'expected_live.json'), 'utf8'));
  for (const [name, x] of Object.entries(exp.cases)) it(`Referenz: ${name}`, () => {
    const { vals, c } = liveRmssd(x.rr_ms, { settle: x.settle_seconds, pacer: x.pacer_start_seconds });
    expect(c.rm.beats.filter((b) => b.replaced).length).toBe(x.replaced);
    expect(vals.map((e) => e.T)).toEqual(x.values.map((v) => v.T));
    x.values.forEach((v, i) => {
      for (const k of ['session', 'last60']) {
        expect(vals[i][k].value).toBeCloseTo(v[k].rmssd, 2); expect(vals[i][k].n).toBe(v[k].n); expect(!vals[i][k].valid).toBe(v[k].grey);
      }
    });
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
