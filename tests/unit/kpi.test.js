import { describe, it, expect } from 'vitest';
import { compare, sparkline, kpiTile, standRise, SI_ZONES } from '../../docs/kpi.js';
import { recentValues } from '../../docs/history.js';

const DAY = 86400000;
const T0 = Date.parse('2027-03-20T07:00:00Z');
const rec = (i, extra = {}) => ({ kind: 'rec', id: 'r' + i, rohdaten: 1, time: T0 - i * DAY, modus: 'morgen', protocol: 'ruhe_5', lage: 'liegend', kontext: 'morgens', rmssd: 40 + i, puls: 60, ...extra });

describe('Ergebnis-Kacheln (kpi.js)', () => {
  it('compare: Richtung und Bewertung gegenüber dem Ø', () => {
    const prior = [40, 42, 44, 41, 43];
    const up = compare(prior, 50, { dir: 1 });
    expect(up.arrow).toBe('↑'); expect(up.tone).toBe('good'); expect(up.mean).toBeCloseTo(42);
    expect(compare(prior, 50, { dir: -1 }).tone).toBe('bad');
    expect(compare(prior, 50, { dir: 0 }).tone).toBe('flat');
    const same = compare(prior, 42.2, { dir: 1 });
    expect(same.arrow).toBe('→'); expect(same.tone).toBe('flat');
    expect(compare([], 50, { dir: 1 })).toBeNull();
    // geometrisches Mittel für RMSSD
    expect(compare([20, 80], 40, { log: true }).mean).toBeCloseTo(40);
  });

  it('sparkline: Punkt rechts in der Farbe der Bewertung, Zonen statt Band', () => {
    const svg = sparkline({ prior: [110, 120, 100], v: 96, m: 110, zones: SI_ZONES, ext: [50, 220], tone: 'good', label: 'x' });
    expect(svg).toContain('kpi-zone z-ok'); expect(svg).toContain('kpi-zone z-hi'); expect(svg).toContain('kpi-zone z-lo');
    expect(svg).toContain('kpi-dot good'); expect(svg).not.toContain('kpi-band');
    expect(svg).not.toMatch(/style=/); // CSP: keine Inline-Styles
    expect(sparkline({ prior: [], v: 5, m: 5 })).toBe('');
  });

  it('kpiTile: Wert, Pfeil, Ø; ohne frühere Werte kein Vergleich', () => {
    const t = kpiTile({ label: 'RMSSD', v: 48, text: '48', unit: 'ms', prior: [40, 43, 38, 41, 45], dir: 1, band: [31, 55], big: true });
    expect(t).toContain('kpi big'); expect(t).toContain('↑'); expect(t).toContain('Ø 41'); expect(t).toContain('kpi-spark');
    const none = kpiTile({ label: 'Puls', v: 62, text: '62', prior: [] });
    expect(none).toContain('noch kein Vergleich'); expect(none).not.toContain('kpi-spark');
  });

  it('standRise: erster vorhandener Anstieg (10, 5, 3, 1 min)', () => {
    expect(standRise({ anstieg_10min: NaN, anstieg_5min: 22, anstieg_3min: 18 })).toEqual([5, 22]);
    expect(standRise(null)).toBeNull();
  });

  it('recentValues: gleiche Art, ohne die Messung selbst, ohne Demo und unsichere, nach Zeit sortiert', () => {
    const cur = rec(0);
    const rows = [cur, rec(1), rec(2), rec(3, { demo: true }), rec(4, { qualitaet_unsicher: 1 }), rec(5, { lage: 'sitzend' }), rec(40), rec(6, { modus: 'ruhe' })];
    expect(recentValues(rows, cur, 'rmssd')).toEqual([42, 41]);
    expect(recentValues(rows, cur, 'rmssd', { n: 1 })).toEqual([41]);
  });
});

describe('Hinweise neben den Kacheln', () => {
  it('blendet nur Sätze aus, die Kachelwerte wiederholen', async () => {
    const { repeatsTile } = await import('../../docs/analysis/auswertung.js');
    expect(repeatsTile('RMSSD 38 ms (Schlag-zu-Schlag-Schwankung, vor allem vom Vagus gesteuert) liegt im Mittelfeld gesunder Erwachsener (Bezug nicht nach Alter getrennt); PNS-Index 0,0, Stressindex 153.')).toBe(true);
    expect(repeatsTile('Atmung etwa 12/min, im normalen Bereich; LF/HF 0,1.')).toBe(true);
    expect(repeatsTile('Stehtest: Anstieg 22 Schläge/min von Minute 3 bis 10.')).toBe(true);
    // echte Zusatzinformationen bleiben
    expect(repeatsTile('Atmung etwa 8/min, also langsamer als 9/min. Die Atemschwankung fällt ins LF-Band; LF/HF wird deshalb nicht angezeigt.')).toBe(false);
    expect(repeatsTile('2 Extraschläge erkannt und herausgerechnet (ohne Korrektur: RMSSD 51 statt 38 ms).')).toBe(false);
    expect(repeatsTile('Im Atemtakt schwankt dein Puls um etwa 6 Schläge/min.')).toBe(false);
  });
});
