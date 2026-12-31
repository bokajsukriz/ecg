// Tachos der Startseite: Lage in Worten, Farbe des Punkts, ohne Bereich, weniger Bildschirmzeit ist kein Hinweis. Werte erfunden.
import { describe, it, expect } from 'vitest';
import { gaugeTile, stripHtml } from '../../docs/garminview.js';

const base = { lo: 45, hi: 55, n: 30 }, tile = (x, o = {}) => gaugeTile({ k: 'Nacht-HRV', v: String(x), u: 'ms', x, base, range: '45–55', opt: { min: 2 }, go: 'night', ...o });
const at = (h) => h.match(/class="gz-p" cx="([\d.]+)" cy="([\d.]+)"/).slice(1).map(Number);
describe('Tacho', () => {
  it('sagt die Lage in Worten und rahmt nur deutliche Abweichungen', () => {
    expect(tile(50)).toContain('aria-label="Nacht-HRV 50 ms, im Bereich, üblich 45–55"'); expect(tile(50)).toContain('gz-0');
    expect(tile(42)).toContain('etwas darunter'); expect(tile(42)).toContain('gz-1');
    expect(tile(70)).toContain('deutlich darüber'); expect(tile(70)).toContain('gz-2');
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
    const h = tile(20, { less: 'weniger als üblich' }); expect(h).toContain('gz-0'); expect(h).toContain('weniger als üblich'); expect(h.match(/gz-z z0/g)).toHaveLength(3);
  });
  it('ohne Werte kein Streifen', () => { expect(stripHtml('', '')).toBe(''); expect(stripHtml('', 'x')).toContain('Bildschirm heute'); });
});
