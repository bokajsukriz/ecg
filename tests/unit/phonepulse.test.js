// Puls am Handy und Vergleich im Sitzen. Alle Werte erfunden.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { parseRecordingZip } from '../../docs/analysis/parse.js';
import { analyseRecording } from '../../docs/analysis/auswertung.js';
import { modeLabel, refUsable } from '../../docs/history.js';
import { dayDiff, splitDay, join, spread, phonePulse, sitOrder, sitResult, sitUse, sitSummary, SIT, MIN_DAYS } from '../../docs/phonepulse.js';
import { pulseHtml, sitHtml, sitCard } from '../../docs/screenview.js';

const M = 60000, T0 = Date.UTC(2026, 2, 3, 7), at = (m) => T0 + m * M, span = (a, b) => [at(a), at(b)];
/** Puls alle 2 min, f(Minute) */
const pulse = (f, n = 900) => Array.from({ length: n / 2 }, (_, i) => [at(i * 2), f(i * 2)]);
const base = { on: [], calm: [], acts: [], from: T0, to: at(900) };

describe('Tag', () => {
  it('Handyphase gegen Zeiten ohne Handy davor und danach', () => {
    const on = [span(200, 230), span(500, 520)], hit = (m) => (m >= 200 && m < 230) || (m >= 500 && m < 520);
    const r = dayDiff({ ...base, on, pulse: pulse((m) => (hit(m) ? 76 : 70)) });
    expect(r.n).toBe(2); expect(r.on).toBe(76); expect(r.ref).toBe(70); expect(r.diff).toBe(6);
  });
  it('kurze Nutzung zählt nicht, kurze Unterbrechungen trennen nicht', () => {
    expect(dayDiff({ ...base, on: [span(200, 209)], pulse: pulse(() => 70) })).toBe(null);
    expect(dayDiff({ ...base, on: [span(200, 206), span(209, 216)], pulse: pulse(() => 70) }).n).toBe(1);
  });
  it('Aktivität und Meditation bleiben auf beiden Seiten draußen, auch eine Weile danach', () => {
    const acts = [span(240, 270)], calm = [span(150, 165)], f = (m) => (m >= 240 && m < 300 ? 120 : m >= 150 && m < 180 ? 50 : 70);
    expect(dayDiff({ ...base, on: [span(200, 230)], acts, calm, pulse: pulse(f) }).ref).toBe(70);
    expect(dayDiff({ ...base, on: [span(245, 265)], acts, pulse: pulse(f) })).toBe(null); // Handy während der Aktivität
    const quick = [[at(190), at(191)]]; // kurzer Blick in eine ausgenommene App sperrt nicht die Viertelstunde danach
    expect(dayDiff({ ...base, on: [span(200, 230)], calm: quick, pulse: pulse(() => 70) }).n).toBe(1);
  });
  it('Schlaf, Aufwachen und die Zeit nach dem letzten Abruf zählen nicht', () => {
    expect(dayDiff({ ...base, from: at(215), on: [span(200, 240)], pulse: pulse(() => 70) })).toBe(null);
    expect(dayDiff({ ...base, to: at(190), on: [span(200, 240)], pulse: pulse(() => 70) })).toBe(null);
  });
  it('ohne genug Vergleichszeit kein Wert', () => expect(dayDiff({ ...base, on: [span(30, 880)], pulse: pulse(() => 70) })).toBe(null));
  it('Bildschirmzeit wird nach gezählt und ausgenommen getrennt', () => {
    expect(splitDay({ seg: [[0, 100, 'a'], [130, 50, 'a'], [400, 60, 'ruhe']] }, (p) => p === 'ruhe')).toEqual({ on: [[0, 180]], calm: [[400, 460]] });
    expect(splitDay(undefined)).toEqual({ on: [], calm: [] });
    expect(join([[0, 10], [12, 20]], 5)).toEqual([[0, 20]]);
  });
});

describe('Alle Tage', () => {
  it('Bereich nach Student, der Tag ist die Einheit', () => {
    const s = spread([1, 2, 3, 4, 5]); expect(s.m).toBe(3); expect(s.hi - s.m).toBeCloseTo(2.78 * Math.sqrt(2.5 / 5), 6); expect(s.sure).toBe(true);
    expect(spread([-3, 3, -2, 2]).sure).toBe(false); expect(spread([4]).lo).toBe(null); expect(spread([]).m).toBe(null);
  });
  const days = (d) => d.map((diff, i) => ({ date: `2026-03-${10 + i}`, n: 3, on: 70 + diff, ref: 70, diff }));
  it('Karte: zu wenige Tage, klarer und unklarer Unterschied', () => {
    expect(pulseHtml(phonePulse(days([3, 3])))).toContain(`ab ${MIN_DAYS} Tagen`); expect(pulseHtml(phonePulse([]))).toContain('Bisher: 0');
    const h = pulseHtml(phonePulse(days([2, 3, 4, 3, 2, 4, 3]))); expect(h).toContain('3 Schläge höher'); expect(h).toContain('keine Ursache'); expect(h).toContain('21 Handyphasen');
    expect(pulseHtml(phonePulse(days([-2, -3, -4, -3, -2, -4, -3])))).toContain('3 Schläge niedriger');
    expect(pulseHtml(phonePulse(days([-4, 4, -3, 3, -2, 2, 0])))).toContain('Kein klarer Unterschied');
  });
});

describe('Vergleich im Sitzen', () => {
  const steps = [{ key: 'handy', start_s: 60, end_s: 660 }, { key: 'ohne', start_s: 660, end_s: 1260 }];
  /** Abstände bis 1265 s: hr und Wechsel ±w ms je Teil */
  const rr = (hr, w) => { const out = []; let t = 0, i = 0; while (t < 1265) { const k = t < 660 ? 0 : 1, x = 60000 / hr[k] + (i++ % 2 ? w[k] : -w[k]); out.push(x); t += x / 1000; } return out; };
  it('Puls und RMSSD je Teil', () => {
    const r = sitResult(rr([75, 66], [10, 20]), { steps });
    expect(r.valid).toBe(true); expect(r.first).toBe('handy'); expect(r.handy.puls).toBeCloseTo(75, 0); expect(r.ohne.puls).toBeCloseTo(66, 0); expect(r.handy.rmssd).toBeCloseTo(20, 0); expect(r.ohne.rmssd).toBeCloseTo(40, 0);
    expect(sitCard({ ...r, steps })).toContain('RMSSD am Handy 20 ms, ohne Handy 40 ms');
  });
  it('zählt nicht: abgebrochen, getrennt, zu kurz', () => {
    const x = rr([75, 66], [10, 10]);
    expect(sitResult(x, { steps }, { reason: 'stopped' }).why).toBe('vorzeitig beendet');
    expect(sitResult(x, { steps: steps.slice(0, 1) }).valid).toBe(false);
    expect(sitResult(x, { steps }, { disconnects: 1 }).why).toContain('Verbindung');
    expect(sitResult(x.slice(0, 900), { steps }).why).toContain('gestört');
    expect(sitCard({ valid: false, why: 'vorzeitig beendet' })).toContain('zählt nicht');
  });
  it('Reihenfolge wechselt nach gültigen Vergleichen', () => {
    expect(sitOrder([])).toEqual(['handy', 'ohne']); expect(sitOrder([{ ok: true, first: 'handy' }])).toEqual(['ohne', 'handy']);
    expect(sitOrder([{ ok: false, first: 'handy' }])[0]).toBe('handy'); expect(sitOrder([{ ok: true, first: 'handy' }, { ok: true, first: 'ohne' }])[0]).toBe('handy');
  });
  it('Bildschirmzeit prüft, ob das Handy wie gedacht benutzt wurde', () => {
    const on = (a, b) => [[T0 + a * 1000, T0 + b * 1000]];
    expect(sitUse(steps, T0, on(70, 655))).toBe(null); expect(sitUse(steps, T0, on(70, 200))).toContain('kaum'); expect(sitUse(steps, T0, on(70, 900))).toContain('auch im anderen Teil');
  });
  it('Zusammenfassung ab 6 Vergleichen', () => {
    const one = (d, ok = true) => ({ id: 'x', time: T0, ok, why: ok ? null : 'vorzeitig beendet', r: { handy: { puls: 72 + d, rmssd: 30 }, ohne: { puls: 70, rmssd: 33 + d } } });
    const list = [1, 2, 1, 3, 2, 1].map((d) => one(d)), s = sitSummary(list);
    expect(s.ready).toBe(true); expect(s.puls.m).toBeCloseTo(3.67, 1); expect(s.puls.sure).toBe(true); expect(s.rmssd.m).toBeLessThan(0);
    expect(sitHtml(list, s)).toContain('4 Schläge höher'); expect(sitHtml(list, s)).toMatch(/RMSSD: am Handy im Mittel \d+ % niedriger/);
    const few = [one(1), one(2, false)]; expect(sitSummary(few).ready).toBe(false); expect(sitHtml(few, sitSummary(few))).toContain('1 von 6'); expect(sitHtml(few, sitSummary(few))).toContain('zählt nicht: vorzeitig beendet');
    expect(sitHtml([], sitSummary([]))).toContain('Vergleich starten');
  });
  it('Auswertung einer Aufnahme: beide Teile, keine Ruhemessung, kein Hinweis auf den Hintergrund', async () => {
    const rec = await parseRecordingZip(fs.readFileSync('tests/fixtures/synthetic/synth_05_stehtest.zip')), end = rec.rr.t_ms.at(-1) / 1000, mid = (60 + end) / 2;
    const own = [{ key: 'handy', start_s: 60, end_s: mid }, { key: 'ohne', start_s: mid, end_s: end }], { stand_at_seconds, orthostatic_bp, ...meta } = rec.meta;
    const a = analyseRecording({ ...rec, markers: null, meta: { ...meta, protocol: 'handyvergleich', mode: 'ruhe', settle_seconds: 60, recording_reason: 'completed', background_events: [{ at_s: 70, duration_s: 300 }], phone_compare: { steps: own } } }, { timeZone: 'Europe/Berlin' });
    expect(a.vergleich).toMatchObject({ first: 'handy', valid: true, steps: own }); expect(a.vergleich.ohne.puls).toBeGreaterThan(a.vergleich.handy.puls); // im Testfall steht die Person später
    expect(a.notes.join(' ')).not.toContain('Hintergrund'); expect(modeLabel({ ...a.row, protocol: 'handyvergleich' })).toBe('Handy-Vergleich'); expect(refUsable({ ...a.row, protocol: 'handyvergleich' })).toBe(false);
  });
  it('Zeiten passen zueinander', () => expect(SIT.step - SIT.skip).toBeGreaterThanOrEqual(300));
});
