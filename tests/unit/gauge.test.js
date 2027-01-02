// Tachos der Startseite: Lage in Worten, Farbe des Punkts, ohne Bereich, weniger Bildschirmzeit ist kein Hinweis. Werte erfunden.
import { describe, it, expect } from 'vitest';
import { gaugeTile, nightGauges, morningGauge, rangeTile, stripHtml } from '../../docs/garminview.js';

const base = { lo: 45, hi: 55, n: 30 }, tile = (x, o = {}) => gaugeTile({ k: 'Nacht-HRV', v: String(x), u: 'ms', x, base, range: '45–55', opt: { min: 2 }, go: 'night', ...o });
const at = (h) => h.match(/class="gz-p" cx="([\d.]+)" cy="([\d.]+)"/).slice(1).map(Number);
describe('Tacho', () => {
  it('sagt die Lage in Worten und kennt nur normal oder rot umrandet', () => {
    expect(tile(50)).toContain('aria-label="Nacht-HRV 50 ms, im Bereich, üblich 45–55"'); expect(tile(50)).not.toContain('gz-out');
    expect(tile(42)).toContain(', darunter, üblich'); expect(tile(42)).toContain('class="gz gz-out"');
    expect(tile(70)).toContain(', darüber, üblich'); expect(tile(70)).toContain('class="gz gz-out"');
  });
  it('setzt den Punkt links, oben oder rechts, auch bei Ausreißern auf den Bogen', () => {
    expect(at(tile(50))).toEqual([36, 5]); expect(at(tile(42))[0]).toBeLessThan(20); expect(at(tile(58))[0]).toBeGreaterThan(52);
    expect(at(tile(900))).toEqual(at(tile(400)));
  });
  it('kommt ohne üblichen Bereich und ohne Unterseite aus', () => {
    const h = tile(50, { base: { lo: null, n: 3 }, go: '' });
    expect(h).toMatch(/^<div role="img"/); expect(h).not.toContain('gz-p'); expect(h).toContain('3 von 7 normalen Tagen');
  });
  it('weniger als üblich bleibt grün, wenn es kein Hinweis sein soll', () => {
    const h = tile(20, { less: 'weniger als üblich' }); expect(h).not.toContain('gz-out'); expect(h).toContain('weniger als üblich'); expect(h.match(/z-ok/g)).toHaveLength(2);
  });
  it('Startseite: beide Pulswerte immer, fehlende ausgegraut, ohne Schlafdauer und Body Battery', () => {
    const h = nightGauges({ sleep_s: 25200, hrv: 50, sleep_hr: null, rhr: 61, bb_max: 70, sleep_score: 80 }, {});
    expect(h).toContain('aria-label="Nachtpuls –, keine Werte"'); expect(h).toContain('Ruhepuls 61 /min'); expect(h).not.toMatch(/Body Battery|"Schlaf /);
    expect([...h.matchAll(/aria-label="(\S+)/g)].map((m) => m[1])).toEqual(['Nacht-HRV', 'Nachtpuls', 'Ruhepuls', 'Schlafwert']);
    expect(nightGauges({ steps: 100 }, {})).toBe('');
  });
  it('Schlaf ist auf der Unterseite nach oben offen, zu kurz bleibt rot', () => {
    const sl = { lo: 6.5, hi: 7.5, n: 30 };
    const r = (x, o) => rangeTile({ k: 'Schlaf', v: x, x, base: sl, range: '', opt: { step: 1 / 60 }, ...o });
    expect(r(12, { more: 'mehr als üblich' })).not.toContain('rt-out'); expect(r(5, { more: 'mehr als üblich' })).toContain('rt-out'); expect(r(12)).toContain('rt-out');
  });
  it('ohne Werte kein Streifen', () => { expect(stripHtml('', '')).toBe(''); expect(stripHtml('', 'x')).toContain('aria-label="Bildschirm"'); });
  it('ohne Wert ausgegraut', () => { const h = tile(null, { v: '–', u: '', base: undefined }); expect(h).toContain('gz-none'); expect(h).toContain('aria-label="Nacht-HRV –, keine Werte"'); });
  it('Morgen-HRV: neben der Nacht-HRV, ohne Nacht allein, ohne Messung heute ausgegraut, ohne jede Messung weg', () => {
    const days = [{ date: '2026-03-19', rmssd: 31.6 }, { date: '2026-03-20', rmssd: null }], am = { lo: 25, hi: 40, n: 20 }, y = morningGauge(days, '2026-03-19', am), t = morningGauge(days, '2026-03-20', am);
    expect(y).toContain('data-go="value/rmssd"'); expect(y).toContain('aria-label="Morgen-HRV 32 ms, im Bereich, üblich 25–40"'); expect(t).toContain('aria-label="Morgen-HRV –, keine Werte"');
    expect(morningGauge(days, '2026-03-19', am, false)).toMatch(/^<div/); expect(morningGauge([{ date: '2026-03-20', rmssd: null }], '2026-03-20', am)).toBe('');
    expect([...nightGauges({ hrv: 50, sleep_hr: 60, rhr: 61 }, {}, true, y).matchAll(/aria-label="(\S+)/g)].map((m) => m[1])).toEqual(['Nacht-HRV', 'Morgen-HRV', 'Nachtpuls', 'Ruhepuls']); expect(nightGauges(undefined, {}, true, y)).toBe(y);
  });
});
