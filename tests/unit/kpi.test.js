import { describe, it, expect } from 'vitest';
import { compare, usualRange, sparkline, kpiTile, standRise, restKpis, riseZones, liveVals, rmssdVals, metricCls, livePast, pastText } from '../../docs/kpi.js';
import { pastValues } from '../../docs/history.js';

const DAY = 86400000;
const T0 = Date.parse('2027-03-20T07:00:00Z');
const rec = (i, extra = {}) => ({ kind: 'rec', id: 'r' + i, rohdaten: 1, time: T0 - i * DAY, modus: 'morgen', protocol: 'ruhe_5', lage: 'liegend', kontext: 'morgens', rmssd: 40 + i, puls: 60, ...extra });

describe('Ergebnis-Kacheln (kpi.js)', () => {
  it('compare: nur „im Rahmen“, „höher“ oder „niedriger“ gegen die eigene Schwankung, nie eine Wertung', () => {
    const prior = [40, 42, 44, 41, 43]; // Mittel 42, SD 1,58 → 42 ± 2,776 · 1,58 · √1,2 = 37,2 bis 46,8
    const [lo, hi] = usualRange(prior);
    expect(lo).toBeCloseTo(37.19, 1); expect(hi).toBeCloseTo(46.81, 1);
    expect(compare(prior, 50)).toMatchObject({ mean: 42, n: 5, delta: 8, word: 'höher' });
    expect(compare(prior, 46).word).toBe('im Rahmen'); expect(compare(prior, 36).word).toBe('niedriger');
    expect(Object.keys(compare(prior, 50))).toEqual(['mean', 'n', 'delta', 'range', 'word']);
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
    expect(t).toContain('kpi big'); expect(t).toContain('>+49<'); expect(t).toMatch(/Ø 41 \(5×\) · Schwankung 3\d bis \d\d/); expect(t).toContain('kpi-band');
    expect(t + svg).not.toMatch(/[↑↓→]|good|bad|günstig/);
    expect(kpiTile({ label: 'Puls', v: 62, text: '62', prior: [60, 61] })).toContain('Schwankung ab 5 Werten');
    const none = kpiTile({ label: 'Puls', v: 62, text: '62', prior: [] });
    expect(none).toContain('noch kein Vergleich'); expect(none).not.toContain('kpi-spark');
    expect(kpiTile({ label: 'Puls', v: 63, text: '63', prior: [60, 60], series: [62, 64] })).toContain('>+3<');
  });

  it('restKpis: oben Puls, RMSSD, Baevsky mit Zonen und PNS, der Rest eingeklappt; Pulsabfall im Stehen gilt nicht als gut', () => {
    const cur = rec(0, { atmung_min: 12 }), rows = [cur, ...[1, 2, 3, 4, 5].map((i) => rec(i, { anstieg_10min: 20 + i, stressindex: 100 + i }))];
    const K = restKpis({ a: { td: { rmssd: 40, puls: 60 }, row: cur, bv: { si: 300 }, pns: -3, dfa: 1, stand: { anstieg_10min: -5 } }, rows, cur });
    expect(K.main.join('').match(/kpi-k">[^<]+/g)).toEqual(['kpi-k">Puls', 'kpi-k">RMSSD', 'kpi-k">Baevsky-Index', 'kpi-k">PNS-Index']);
    for (const z of ['z-lo', 'z-ok', 'z-hi']) expect(K.main[2]).toContain(z);
    expect(K.main.slice(0, 2).join('')).not.toContain('kpi-zone');
    expect(K.more.join('')).not.toMatch(/Baevsky|PNS/);
    expect(K.stand).toContain('>−28<'); expect(K.stand).not.toContain('z-ok'); expect(JSON.stringify(K)).not.toMatch(/good|bad|[↑↓→]/);
  });

  it('liveVals: Wert, Hinweis zum Zustand und Vergleich mit früheren Messungen', () => {
    const D = (unsure, moved = false, flag = unsure ? 1 : 0) => ({ T: 320, moved: () => moved, s: { si: [[300, 120], [310, 125], [320, 130, flag]], alpha: [[300, 0.7], [320, null]], rmssd: [], hr: [] }, isUnsure: () => unsure });
    expect(liveVals(D(false), ['si']).si).toEqual({ text: '130', note: '', past: '', stale: false });
    // Ø und Plus/Minus aus früheren Messungen, nicht aus den letzten 5 min
    expect(liveVals(D(false), ['si'], { past: { si: [100, 110] } }).si.past).toBe('Ø 105 (2×) · +25');
    expect(liveVals(D(true), ['si']).si).toMatchObject({ note: 'unsicher (Störungen)', stale: true });
    expect(liveVals(D(false, true), ['si']).si).toMatchObject({ text: '130', note: 'unsicher (Bewegung)', stale: true });
    expect(liveVals(D(false, false, 2), ['si']).si).toMatchObject({ note: 'unsicher (Bewegung)', stale: true });
    // ungültiges Fenster: der letzte gültige Wert bleibt stehen, aber gekennzeichnet
    expect(liveVals(D(false), ['alpha']).alpha).toMatchObject({ text: '0,70', note: 'unsicher (Störungen)', stale: true });
    expect(liveVals(null, ['si', 'hr'], { first: { si: 300 }, lastHr: 61 })).toMatchObject({ si: { text: '–', note: 'noch 300 s' }, hr: { text: '61', note: '' } });
  });

  it('rmssdVals: Sitzung groß, letzte 60 s klein, jeder Wert für sich grau', () => {
    const w = (value, valid = true) => ({ value, valid }), e = (a, b) => ({ type: 'rmssd', session: a, last60: b });
    expect(rmssdVals(null)).toMatchObject({ text: '–', note: 'sammelt …', sub: '' });
    expect(rmssdVals({ type: 'collect', left: 12 })).toMatchObject({ text: '–', note: 'sammelt … noch 12 s', stale: false });
    expect(rmssdVals(e(w(41.2), w(37.8)), { past: [40, 40] })).toMatchObject({ text: '41', note: 'Sitzung', sub: 'letzte 60 s: 38 ms', stale: false, subStale: false, past: 'Ø 40 (2×) · +1' });
    expect(rmssdVals(e(w(41), w(60, false)))).toMatchObject({ stale: false, subStale: true, note: 'Sitzung' });
    expect(rmssdVals(e(w(41, false), w(40)))).toMatchObject({ stale: true, subStale: false, note: 'Sitzung · unsicher (Störungen)' });
    expect(rmssdVals(e(w(41), w(40)), { moved: true })).toMatchObject({ stale: true, subStale: true, note: 'Sitzung · unsicher (Bewegung)' });
  });

  it('metricCls: jeder Messwert hat überall dieselbe Farbklasse, gleich wie er beschriftet ist', () => {
    const c = (...l) => [...new Set(l.map(metricCls))];
    expect(c('Puls', 'Puls Hauptabschnitt', 'Spitze', 'Anstieg im Stehtest', 'Erholung 1 min', 'Erholung in 1 min, stehend')).toEqual(['m-hr']);
    expect(c('Puls-Hub', 'Puls-Hub im Takt')).toEqual(['m-hub']);
    expect(c('RMSSD')).toEqual(['m-rmssd']); expect(c('DFA α1', 'DFA α1, Median', 'α1')).toEqual(['m-alpha']);
    expect(c('Baevsky-Index', 'Stressindex (Baevsky)')).toEqual(['m-si']);
    expect(c('Atmung', 'Schritte', 'Stress (Garmin)', 'PNS-Index')).toEqual(['']);
  });

  it('standRise: erster vorhandener Anstieg (10, 5, 3, 1 min)', () => {
    expect(standRise({ anstieg_10min: NaN, anstieg_5min: 22, anstieg_3min: 18 })).toEqual([5, 22]);
    expect(standRise(null)).toBeNull();
  });

  it('pastValues: alle früheren Messungen derselben Art, ohne die Messung selbst, spätere, Demo und unsichere', () => {
    const cur = rec(0);
    const rows = [cur, rec(1), rec(2), rec(3, { demo: true }), rec(4, { qualitaet_unsicher: 1 }), rec(5, { lage: 'sitzend' }), rec(400), rec(6, { modus: 'ruhe' }), rec(-1), rec(7, { rohdaten: 0 })];
    expect(pastValues(rows, cur, 'rmssd')).toEqual([440, 45, 42, 41]);
  });
  it('pastValues: Gehen, übrige Aktivitäten und Atemübungen getrennt, alle Tempi gemeinsam, Resonanztest für sich; livePast nutzt die Geh-Spalten', () => {
    const act = (i, extra) => rec(i, { modus: 'aktivitaet', lage: 'aktiv', protocol: 'aktivitaet', aktivitaet: 'haushalt', ...extra });
    const walk = (i, extra) => act(i, { protocol: 'gehen', lage: 'gehend', aktivitaet: 'spaziergang', puls: 1, gehen_puls_gleichmaessig: 90 + i, gehen_dfa_a1_median: 0.9, ...extra });
    const br = (i, m) => rec(i, { modus: 'atemuebung', protocol: 'uebung', atemuebung: m, puls: 50 + i });
    const rows = [act(1, { puls: 80 }), act(2, { puls: 90, aktivitaet: 'arztbesuch' }), walk(3), walk(4), br(5, 'a'), br(6, 'b'), br(7, 'resonanz')];
    expect(pastValues(rows, act(0), 'puls')).toEqual([90, 80]);
    expect(pastValues(rows, br(0, 'a'), 'puls')).toEqual([56, 55]);
    expect(pastValues(rows, br(0, 'resonanz'), 'puls')).toEqual([57]);
    expect(livePast(rows, { id: 'x', modus: 'aktivitaet', protocol: 'gehen', time: Infinity })).toMatchObject({ hr: [94, 93], alpha: [0.9, 0.9] });
  });
  it('pastValues: Ruhe im Stehen getrennt von Ruhe im Liegen und Sitzen', () => {
    const r = (i, lage) => rec(i, { modus: 'ruhe', lage, puls: 60 + i }), rows = [r(1, 'liegend'), r(2, 'stehend'), r(3, 'sitzend'), r(4, '')];
    expect(pastValues(rows, r(0, 'liegend'), 'puls')).toEqual([64, 63, 61]); expect(pastValues(rows, r(0, 'stehend'), 'puls')).toEqual([62]);
    expect(livePast(rows, { modus: 'ruhe', lage: 'liegend', time: Infinity }).hr).toEqual([64, 63, 61]);
  });
  it('pastText: Ø, Anzahl und Abstand; Differenz passt zu den gerundeten Werten', () => {
    expect(pastText([90, 95], 98)).toBe('Ø 92 (2×) · +6'); expect(pastText([600, 660], 600, { dur: true })).toBe('Ø 10:30 (2×) · −0:30');
    expect(pastText([], 98)).toBe('noch kein Vergleich');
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
