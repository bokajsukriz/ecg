// Überblick: Tage zusammenführen, Einbrüche, Belastung, üblicher Bereich – nur erfundene Werte.
import { describe, it, expect } from 'vitest';
import { overviewDays, overviewCalc, episodes, sum3, episodeCurve, loadBefore } from '../../docs/overview.js';
import { overviewHtml, spansFor, spanFor, defaultDay, timelineSvg } from '../../docs/overviewview.js';
import { addDays } from '../../docs/survey.js';

const D0 = '2027-03-20', at = (i) => addDays(D0, i);
const day = (i, v = {}) => ({ kind: 'day', id: 'day-' + at(i), datum: at(i), time: Date.parse(at(i) + 'T12:00:00'), protocol: 'tag', rohdaten: 0, sym_levels: {}, act_levels: {}, ...v });
const rec = (i, v = {}) => ({ kind: 'rec', id: 'r' + i + (v.uhrzeit || ''), datum: at(i), time: Date.parse(`${at(i)}T${v.uhrzeit || '07:00'}:00`), protocol: 'ruhe', modus: 'morgen', kontext: 'morgens', lage: 'liegend', rohdaten: 1, rmssd: 40, ln_rmssd: Math.log(40), puls: 60, ...v });
const days = (rows, n) => overviewDays(rows, at(n - 1));

describe('Tage', () => {
  it('lückenlos bis heute, auch über die Zeitumstellung; Fehlendes bleibt null und wird nie 0', () => {
    const d = days([day(0, { befinden: 5 }), day(12, { befinden: 0 })], 15);
    expect(d.map((x) => x.date)).toEqual(Array.from({ length: 15 }, (_, i) => at(i)));
    expect(d[1]).toMatchObject({ wb: null, q: null, lv: null, crash: null, load: null, night: null, rmssd: null, steps: null });
    expect(d[12].wb).toBe(0);
    expect(days([], 5)).toEqual([]); expect(days([day(9, { befinden: 5 })], 5)).toEqual([]); // Zukunft zählt nicht
  });
  it('Einbruch aus beiden Feldern; „nein“ nur, wenn gefragt war', () => {
    const [a, b, c, d, e, f] = days([day(0, { einbruch: 1 }), day(1, { einbruch: 0 }), day(2, { sym_levels: { 'Crash/PEM': 1, Schwindel: 2 } }), day(3, { sym_levels: { Schwindel: 2 } }), day(4, { sym_levels: { Herzrasen: 1 } }), day(5, { erschoepfung: 3 })], 6);
    expect([a, b, c, d, e, f].map((x) => x.crash)).toEqual([1, 0, 1, 0, null, null]);
  });
  it('frühere Stufen und 0–10 bleiben getrennt; Muskelschwäche war früher nicht gefragt', () => {
    const [a, b] = days([day(0, { sym_levels: { Erschöpfung: 3, Konzentration: 2 } }), day(1, { erschoepfung: 7, denkprobleme: 0 })], 2);
    expect(a).toMatchObject({ q: null, lv: [3, 2, 0, 0, 0, null] }); expect(b).toMatchObject({ lv: null, q: [7, 0, null, null, null, null] });
  });
  it('Belastung ohne Pausen; nur Pausen = 0, nichts eingetragen = unbekannt', () => {
    const d = days([day(0, { act_levels: { Arbeit: 3, 'Hinlegen/Pause': 2, Eigenes: 1 } }), day(1, { act_levels: { 'Hinlegen/Pause': 1 } }), day(2, { befinden: 4 })], 3);
    expect(d.map((x) => x.load)).toEqual([4, 0, null]);
    expect(sum3(d, 2)).toBeNull(); expect(sum3(d, 0)).toBeNull();
  });
  it('Morgens: erste Messung, häufigste Lage; ohne Demo, unsichere, Abend- und Tagesmessungen', () => {
    const d = days([rec(0), rec(0, { uhrzeit: '08:00', rmssd: 90 }), rec(1, { lage: 'sitzend', rmssd: 20 }), rec(2, { modus: 'ruhe', rmssd: 44 }), rec(3, { modus: 'ruhe', kontext: 'abends' }),
      rec(4, { demo: true }), rec(5, { qualitaet_unsicher: true }), rec(6)], 7);
    expect(d.map((x) => x.rmssd)).toEqual([40, null, 44, null, null, null, 40]);
  });
});

describe('Einbrüche und Belastung', () => {
  const c = (s) => [...s].map((x) => ({ crash: x === '1' ? 1 : x === '0' ? 0 : null }));
  it('bis zu 3 unbekannte Tage trennen einen Einbruch nicht, ein „nein“ schon', () => {
    expect(episodes(c('0110?1???10'))).toEqual([1, 5]); expect(episodes(c('1????1'))).toEqual([0, 5]); expect(episodes(c('101'))).toEqual([0, 2]);
  });
  it('Belastung vor dem Einbruch gegen frühere 3-Tage-Summen, erst ab 5 davon', () => {
    const mk = (n) => days(Array.from({ length: n + 4 }, (_, i) => day(i, { einbruch: i === n + 3 ? 1 : 0, act_levels: { Arbeit: i >= n ? 3 : 1 } })), n + 4);
    let d = mk(8); expect(loadBefore(d, d.length - 1, episodes(d))).toMatchObject({ v: 9 });
    d = mk(3); expect(loadBefore(d, d.length - 1, episodes(d))).toBeNull();
  });
  it('Häufigkeit nach belastenden Tagen: Tage mit unbekannten Folgetagen zählen nicht, die Grenze ist einstellbar', () => {
    const d = days([0, 1, 2, 3, 4, 5].map((i) => day(i, { einbruch: i === 2 ? 1 : 0, act_levels: { Arbeit: 3, Haushalt: i === 1 ? 3 : 1 } })), 6);
    expect(overviewCalc(d, { heavy: 6 }).rate).toEqual({ heavy: { n: 1, hit: 1 }, rest: { n: 1, hit: 1 } }); // Tag 3–5: Folgetage fehlen
    expect(overviewCalc(d, { heavy: 4 }).rate.heavy).toEqual({ n: 2, hit: 2 });
  });
  it('Mittel rund um Einbrüche nur ab 5 bekannten Werten', () => {
    const rows = Array.from({ length: 50 }, (_, i) => day(i, { einbruch: i % 10 === 5 ? 1 : 0, befinden: i % 10 === 5 ? 2 : i === 6 ? null : 6 })), d = days(rows, 50), ep = episodes(d);
    expect(ep).toHaveLength(5); expect(episodeCurve(d, ep, 'wb', [-1, 0, 1])).toEqual([6, 2, null]);
  });
});

describe('Üblicher Bereich', () => {
  it('nachts ab 14 Nächten aus den letzten 30 Tagen, ohne heute', () => {
    const mk = (n) => overviewCalc(days(Array.from({ length: n + 1 }, (_, i) => day(i, { garmin_nacht_hrv: i === n ? 200 : i < n - 30 ? 100 : 49 + 2 * (i % 2) })), n + 1)).night;
    expect(mk(13)).toEqual({ n: 13 }); expect(mk(40).n).toBe(30); expect((mk(40).lo + mk(40).hi) / 2).toBeCloseTo(50, 5);
  });
  it('morgens ohne Einbruchstage, die 3 Tage danach und Tage mit unbekanntem Stand; RMSSD auf dem Logarithmus', () => {
    const rows = Array.from({ length: 21 }, (_, i) => [rec(i, i >= 5 && i <= 8 ? { rmssd: 10, ln_rmssd: Math.log(10) } : i % 2 ? { rmssd: 80, ln_rmssd: Math.log(80) } : { rmssd: 20, ln_rmssd: Math.log(20) }), ...(i === 12 ? [] : [day(i, { einbruch: i === 5 ? 1 : 0 })])]).flat();
    const r = overviewCalc(days(rows, 21)).rmssd;
    expect(r.n).toBe(15); expect(r.all).toBe(20); expect(Math.sqrt(r.lo * r.hi)).toBeGreaterThan(35); expect(Math.sqrt(r.lo * r.hi)).toBeLessThan(45);
  });
});

describe('Darstellung', () => {
  const html = (rows, n, o) => { const d = days(rows, n); return overviewHtml(d, overviewCalc(d), { sel: defaultDay(d), ...o }); };
  it('leer, ein einziger Tag und nur Uhrwerte ohne Fehler; kein NaN, kein style-Attribut (CSP)', () => {
    expect(html([], 3)).toContain('Noch nichts für den Überblick');
    for (const h of [html([day(0, { befinden: 5 })], 1), html([day(0, { garmin_nacht_hrv: 50 }), day(4, { garmin_nacht_hrv: 52 })], 5), html([rec(0)], 3), html(Array.from({ length: 120 }, (_, i) => day(i, { einbruch: i % 12 === 3 ? 1 : 0, act_levels: { Arbeit: 1 + (i % 3) } })), 120, { span: 91 })]) {
      expect(h).not.toMatch(/NaN|undefined|Infinity|\sstyle=/);
    }
  });
  it('Überschrift behauptet nichts über unbekannte Tage', () => {
    const f = (rows, n) => html(rows, n).match(/id="ov-finding">([^<]*)/)[1], E = (i, v) => day(i, { einbruch: v });
    expect(f([E(0, 0), E(1, 1), E(2, 1)], 4)).toBe('Gestern: zweiter Tag mit Einbruch'); expect(f([E(1, 1)], 2)).toBe('Heute: Einbruch');
    expect(f([E(0, 1), E(1, 1)], 2)).toBe('Heute: mindestens zweiter Tag mit Einbruch'); expect(f([E(0, 0)], 2)).toBe('Gestern: kein Einbruch'); expect(f([day(0, { befinden: 5 })], 1)).toBe('Überblick');
  });
  it('Notizen und eigene Namen werden maskiert', () => {
    const h = html([day(0, { einbruch: 0, notiz: '<img src=x>', act_levels: { '<b>x</b>': 1 }, sym_levels: { '<i>y</i>': 1 } })], 1);
    expect(h).not.toMatch(/<img|<b>x|<i>y/); expect(h).toContain('&lt;img');
  });
  it('Zeiträume richten sich nach der Zahl der Tage', () => {
    expect(spansFor(9).map((x) => x[1])).toEqual(['14 Tage']); expect(spansFor(33).map((x) => x[1])).toEqual(['14 Tage', '4 Wochen', 'Alles']); expect(spansFor(200).at(-1)[1]).toBe('3 Monate');
    const d = Array.from({ length: 20 }, () => ({})); expect(spanFor(d, 91)).toEqual({ key: 28, n: 20 }); expect(spanFor(d, 14)).toEqual({ key: 14, n: 14 });
  });
  it('Muskelschwäche ist bei alten Einträgen schraffiert, nicht „keine“', () => {
    const d = days([day(0, { sym_levels: { Schwindel: 1 } })], 1), s = timelineSvg(d, overviewCalc(d), { width: 330, span: 1, sel: 0 }).inner;
    expect(s.split('Muskelschwäche')[1].split('</text>')[1]).toContain('ov-hatch');
  });
});
