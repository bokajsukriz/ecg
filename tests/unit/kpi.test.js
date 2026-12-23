import { describe, it, expect } from 'vitest';
import { compare, usualRange, sparkline, kpiTile, standRise, restKpis, riseZones, liveKpis } from '../../docs/kpi.js';
import { recentValues } from '../../docs/history.js';

const DAY = 86400000;
const T0 = Date.parse('2027-03-20T07:00:00Z');
const rec = (i, extra = {}) => ({ kind: 'rec', id: 'r' + i, rohdaten: 1, time: T0 - i * DAY, modus: 'morgen', protocol: 'ruhe_5', lage: 'liegend', kontext: 'morgens', rmssd: 40 + i, puls: 60, ...extra });

describe('Ergebnis-Kacheln (kpi.js)', () => {
  it('compare: nur „im Rahmen“, „höher“ oder „niedriger“ gegen die eigene Schwankung, nie eine Wertung', () => {
    const prior = [40, 42, 44, 41, 43]; // Mittel 42, SD 1,58 → 42 ± 2,776 · 1,58 · √1,2 = 37,2 bis 46,8
    const [lo, hi] = usualRange(prior);
    expect(lo).toBeCloseTo(37.19, 1); expect(hi).toBeCloseTo(46.81, 1);
    expect(compare(prior, 50)).toMatchObject({ mean: 42, delta: 8, word: 'höher' });
    expect(compare(prior, 46).word).toBe('im Rahmen'); expect(compare(prior, 36).word).toBe('niedriger');
    expect(Object.keys(compare(prior, 50))).toEqual(['mean', 'delta', 'range', 'word']);
    expect(compare([], 50)).toBeNull();
    // unter 5 Werten kein Urteil
    expect(compare([40, 42, 44, 41], 90)).toMatchObject({ range: null, word: null });
    // geometrisches Mittel für RMSSD, Bereich bleibt positiv
    expect(compare([20, 80], 40, { log: true }).mean).toBeCloseTo(40);
    expect(usualRange([10, 20, 40, 80, 15], { log: true })[0]).toBeGreaterThan(0);
    // gerundet gleich: angezeigt wird kein Unterschied, also auch kein „höher“
    expect(compare([60, 60, 60, 60, 60], 60.3).word).toBe('im Rahmen');
  });

  it('bei gleichbleibendem Zustand liegt nur etwa jede 20. Messung außerhalb', () => {
    let s = 7; const u = () => (s = (s * 48271) % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
    for (const n of [5, 14]) {
      let out = 0; const M = 6000;
      for (let k = 0; k < M; k++) if (compare(Array.from({ length: n }, () => 60 + 4 * g()), 60 + 4 * g(), { dec: 6 }).word !== 'im Rahmen') out++;
      expect(out / M).toBeGreaterThan(0.035); expect(out / M).toBeLessThan(0.065);
    }
  });

  it('sparkline und Kachel: neutral, ohne Pfeile und Wertungsfarben', () => {
    const svg = sparkline({ prior: [10, 12, 9], v: 34, m: 10, zones: riseZones(), ext: [0, 40], label: 'x' });
    expect(svg).toContain('kpi-zone z-hi'); expect(svg).not.toContain('z-ok'); expect(svg).not.toContain('kpi-band');
    expect(svg).not.toMatch(/style=/); // CSP: keine Inline-Styles
    expect(sparkline({ prior: [], v: 5, m: 5 })).toBe('');
    const t = kpiTile({ label: 'RMSSD', v: 90, text: '90', unit: 'ms', prior: [40, 43, 38, 41, 45], log: true, big: true });
    expect(t).toContain('kpi big'); expect(t).toContain('>höher<'); expect(t).toMatch(/Ø 41 · Schwankung 3\d bis \d\d/); expect(t).toContain('kpi-band');
    expect(t + svg).not.toMatch(/[↑↓→]|good|bad|günstig/);
    expect(kpiTile({ label: 'Puls', v: 62, text: '62', prior: [60, 61] })).toContain('erst 2 von 5 Werten');
    const none = kpiTile({ label: 'Puls', v: 62, text: '62', prior: [] });
    expect(none).toContain('noch kein Vergleich'); expect(none).not.toContain('kpi-spark');
    expect(kpiTile({ label: 'Puls', v: 63, text: '63', prior: [60, 60], live: true })).toContain('>+3<');
  });

  it('restKpis: oben Puls, RMSSD und Stressindex mit Zonen, der Rest eingeklappt; Pulsabfall im Stehen gilt nicht als gut', () => {
    const cur = rec(0, { atmung_min: 12 }), rows = [cur, ...[1, 2, 3, 4, 5].map((i) => rec(i, { anstieg_10min: 20 + i, stressindex: 100 + i }))];
    const K = restKpis({ a: { td: { rmssd: 40, puls: 60 }, row: cur, bv: { si: 300 }, pns: -3, dfa: 1, stand: { anstieg_10min: -5 } }, rows, cur });
    expect(K.main.join('').match(/kpi-k">[^<]+/g)).toEqual(['kpi-k">Puls', 'kpi-k">RMSSD', 'kpi-k">Stressindex (Baevsky)']);
    for (const z of ['z-lo', 'z-ok', 'z-hi']) expect(K.main[2]).toContain(z);
    expect(K.main.slice(0, 2).join('')).not.toContain('kpi-zone');
    expect(K.more.join('')).not.toContain('Stressindex'); expect(K.more.join('')).toContain('PNS-Index');
    expect(K.stand).toContain('niedriger'); expect(K.stand).not.toContain('z-ok'); expect(JSON.stringify(K)).not.toMatch(/good|bad|[↑↓→]/);
  });

  it('liveKpis: Stressindex mit Zonen, unsicheres Fenster gekennzeichnet', () => {
    const D = (unsure) => ({ T: 320, s: { si: [[300, 120], [310, 125], [320, 130, unsure ? 1 : 0]] }, isUnsure: () => unsure });
    const ok = liveKpis(D(false), ['si']);
    expect(ok).toContain('id="lv-si">130<'); expect(ok).toContain('z-ok'); expect(ok).toContain('Ø 5 min');
    expect(liveKpis(D(true), ['si'])).toContain('unsicher (Störungen)');
    expect(liveKpis(null, ['si'], { first: { si: 300 } })).toContain('noch 300 s');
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
