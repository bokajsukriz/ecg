// Überblick: Tage zusammenführen, Einbrüche, Belastung, üblicher Bereich – nur erfundene Werte.
import { describe, it, expect } from 'vitest';
import { overviewDays, overviewCalc, episodes, sum3, episodeCurve, loadBefore, wellbeing, breathDays, compareStates, withWatch, withScores } from '../../docs/overview.js';
import { overviewHtml, spansFor, spanFor, defaultDay, timelineSvg, homeTrend, homeTrendDay, homeTrendSvg, homeTrendKey, msScale, statesHtml } from '../../docs/overviewview.js';
import { addDays } from '../../docs/survey.js';
import { normalRange } from '../../docs/history.js';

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
  it('nachts ab 14 normalen Nächten aus den letzten 90 Tagen, ohne heute; ohne Angabe zählt keine', () => {
    const mk = (n, v = { einbruch: 0 }) => overviewCalc(days(Array.from({ length: n + 1 }, (_, i) => day(i, { garmin_nacht_hrv: i === n ? 200 : 50 + (i % 2), ...v })), n + 1)).night;
    expect(mk(6)).toMatchObject({ n: 6, v: null }); expect(mk(6).lo).toBeUndefined(); expect(mk(13).prelim).toBe(true); expect(mk(14).prelim).toBe(false); expect(mk(120).n).toBe(90); expect(mk(40).hi).toBeLessThan(52); expect(mk(40, {}).n).toBe(0);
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

describe('Startseite: Gesamtbefinden und Belastung', () => {
  it('Mittel aus Befinden und umgedrehter Erschöpfung; fehlt eines, zählt das andere; sonst null', () => {
    const d = days([day(0, { befinden: 6, erschoepfung: 7 }), day(1, { befinden: 0 }), day(2, { erschoepfung: 10 }), day(3, { denkprobleme: 5 }), day(4, { sym_levels: { Erschöpfung: 3 } })], 6);
    expect(d.map(wellbeing)).toEqual([4.5, 0, 0, null, null, null]);
  });
  const wb = (rows, n) => homeTrend('befinden', days(rows, n), rows, at(n - 1)), hrv = (rows, n) => homeTrend('hrv', days(rows, n), rows, at(n - 1));
  const br = (i, v = {}) => rec(i, { modus: 'atemuebung', atemuebung: '4-6', kontext: '', uhrzeit: '09:00', rmssd: 80, ...v });
  it('erst ab zwei Tagen mit Werten, höchstens 28 Tage, gewählt ist der letzte Tag mit Wert', () => {
    expect(wb([day(0, { befinden: 6 })], 5).A).toEqual([]); expect(wb([], 5).A).toEqual([]);
    const last = day(38, { act_levels: { Arbeit: 3 } });
    expect(wb([day(0, { befinden: 6 }), day(5, { befinden: 6 }), last], 40).A).toEqual([]); // nur ein Tag davon liegt in den letzten 4 Wochen
    const t = wb([day(0, { befinden: 6 }), day(20, { befinden: 6 }), last], 40);
    expect(t.A[0].date).toBe(at(20)); expect(t.A).toHaveLength(20); expect(homeTrendDay(t)).toBe(18);
  });
  it('Einbrüche markiert, mehr als 10 Punkte bleiben im Bild, Punkte unverändert in der Legende', () => {
    const acts = { Arbeit: 3, Einkaufen: 3, Haushalt: 3, Sport: 3, Autofahren: 2 };
    const t = wb([day(0, { befinden: 6, act_levels: acts }), day(1, { befinden: 2, erschoepfung: 9, einbruch: 1 })], 2), svg = homeTrendSvg(t, { width: 328, sel: 0 });
    expect(svg.match(/class="ov-crash"/g)).toHaveLength(1); expect(svg).not.toMatch(/NaN|undefined/);
    expect(Math.min(...[...svg.matchAll(/cy="([\d.-]+)"/g)].map((m) => Number(m[1])))).toBe(8);
    expect(homeTrendKey(t, 0)).toContain('<b>14</b>'); expect(homeTrendKey(t, 0)).toContain('<b>–</b>'); expect(homeTrendKey(t, 1)).toContain('<b>ja</b>'); expect(homeTrendKey(t, 1)).toContain('<b>1,5</b>');
  });
  it('Atemübung: je Tag die erste, ohne Demo und unsichere; auch ganz ohne Tagebuch und Morgenmessung', () => {
    const rows = [br(0), br(0, { uhrzeit: '10:00', rmssd: 99 }), br(1, { atemuebung: 'seufzen', rmssd: 50 }), br(2, { demo: true }), br(3, { qualitaet_unsicher: true }), br(4, { atemuebung: 'seufzen', rmssd: 60 })];
    expect([...breathDays(rows)]).toEqual([[at(0), { rmssd: 80, pattern: '4-6' }], [at(1), { rmssd: 50, pattern: 'seufzen' }], [at(4), { rmssd: 60, pattern: 'seufzen' }]]);
    const t = hrv(rows, 6); expect(t.A.map((d) => d.breath)).toEqual([80, 50, null, null, 60, null]);
    expect(homeTrendSvg(t, { width: 328, sel: 4 }).match(/<path d="M[^"]*M[^"L]*L[^"]*" class="c-morn dash line"/g)).toHaveLength(1); // keine Linie zwischen den Mustern
  });
  it('HRV: beide Linien auf einer Skala in ms, auch wenn eine fehlt', () => {
    const t = hrv([rec(0, { rmssd: 21 }), br(0), rec(2, { rmssd: 30 }), br(3, { rmssd: 110 })], 4), svg = homeTrendSvg(t, { width: 328, sel: 0 });
    expect(t.A.map((d) => [d.rmssd, d.breath])).toEqual([[21, 80], [null, null], [30, null], [null, 110]]);
    expect(svg).not.toMatch(/NaN|undefined/); expect(svg.match(/ pt"/g)).toHaveLength(4); expect(homeTrendKey(t, 0)).toContain('<b>80</b>');
    const m = hrv([rec(0), rec(1)], 2); expect(homeTrendSvg(m, { width: 328, sel: 1 })).not.toMatch(/NaN|undefined/);
    expect(msScale([21, 110])).toMatchObject({ lo: 20, hi: 120 }); expect(msScale([40, 40])).toMatchObject({ lo: 30, hi: 60 });
  });
});

describe('Nacht-HRV und Einbrüche', () => {
  const night = (i, v, s) => day(i, { garmin_nacht_hrv: v, ...(s ? { einbruch: Number(s === 'crash'), tired_wired: Number(s === 'wired'), dip: Number(s === 'dip') } : {}) });
  const many = (n, from, v, s) => Array.from({ length: n }, (_, i) => night(from + i, typeof v === 'function' ? v(i) : v, s));
  it('trennt die Tage; Dip, 3 Tage nach dem Einbruch, Unbekanntes und heute fehlen in Baseline und Korridor', () => {
    const d = days([...many(14, 0, (i) => (i % 2 ? 45 : 55), 'none'), night(14, 20, 'dip'), ...many(3, 15, 30, 'crash'), night(18, 40, 'wired'), night(19, 90, 'none'), night(20, 90, 'none'), night(21, 95), night(22, 99, 'none')], 23);
    const r = compareStates(d), m = Math.sqrt(45 * 55);
    expect(r).toMatchObject({ calm: { n: 14 }, dip: { n: 1, v: null }, crash: { n: 3, ep: 1 }, wired: { n: 1 }, unknown: 1, base: { n: 14 } });
    expect(r.base.v).toBeCloseTo(m); expect(r.base.lo).toBeLessThan(46); expect(r.base.hi).toBeGreaterThan(54); expect(r.crash.v).toBeCloseTo(30); expect(overviewCalc(d).night).toEqual(r.base);
    const h = statesHtml(d); expect(h).toContain('<b>50</b><small>14 Tage</small></td><td>45 bis 55</td>'); expect(h).toContain('darüber'); expect(h).toContain('20 ms unter dem Wert an normalen Tagen');
  });
  it('Baseline ab 7 Nächten, bleibt in einem langen Einbruch stehen, 90 Tage zurück', () => {
    expect(compareStates(days(many(6, 0, 40, 'none'), 7)).base).toMatchObject({ n: 6, v: null });
    const calm = many(10, 0, 40, 'none'); let b = compareStates(days([...calm, ...many(60, 10, 25, 'crash')], 71)).base;
    expect(b.n).toBe(10); expect(b.v).toBeCloseTo(40); expect(b.prelim).toBe(true);
    b = compareStates(days([...calm, ...many(100, 10, 25, 'crash')], 111)).base; expect(b).toMatchObject({ n: 0, v: null });
  });
  it('vorläufiger Korridor aus 8 Tagen: breiter als ± 1 SD und gekennzeichnet, ab 14 Tagen ± 1 SD', () => {
    const mk = (n) => days(Array.from({ length: n + 1 }, (_, i) => day(i, { einbruch: 0, garmin_stress: i % 2 ? 40 : 20 })), n + 1), half = (n) => { const b = compareStates(mk(n), 'stress').base; return (b.hi - b.lo) / 2; };
    expect(half(8) / (10 * Math.sqrt(8 / 7))).toBeCloseTo(1.136, 3); expect(half(14)).toBeCloseTo(10 * Math.sqrt(14 / 13));
    expect(statesHtml(mk(8))).toContain('<small>vorläufig</small>'); expect(statesHtml(mk(14))).not.toContain('orläufig');
  });
  it('ohne Nachtwerte keine Karte, ohne Einbruch kein Vergleich', () => {
    expect(statesHtml(days([day(0, { befinden: 5 })], 2))).toBe(''); expect(compareStates([])).toMatchObject({ calm: { n: 0, v: null }, base: { v: null } });
    const h = statesHtml(days(many(2, 0, 50, 'none'), 3)); expect(h).toContain('2 von 7 Tagen'); expect(h).not.toContain('An Einbruchstagen');
  });
  it('Uhrwerte und Stress: linear gemittelt, heute ohne Stress und Body Battery; ohne Uhr keine Zeile', () => {
    const rows = Array.from({ length: 21 }, (_, i) => day(i, { einbruch: i === 19 ? 1 : 0, garmin_stress: i === 20 ? 99 : 30 })), base = days(rows, 21);
    const d = withWatch(base, base.map((x, i) => ({ date: x.date, rhr: i === 19 ? 70 : i % 2 ? 58 : 62, bb_max: i === 20 ? 5 : 60, sleep_resp: 14.4 })));
    expect(d[20]).toMatchObject({ rhr: 62, bb_max: null, stress: null, resp: 14.4 });
    const r = compareStates(d, 'rhr'); expect(r.base).toMatchObject({ n: 19 }); expect(r.base.v).toBeCloseTo((10 * 62 + 9 * 58) / 19); expect(r.crash).toMatchObject({ n: 1, v: null });
    const h = statesHtml(d); for (const x of ['Ruhepuls (Uhr)', 'Body Battery', 'Stress', '14,4']) expect(h).toContain(x);
    expect(statesHtml(withWatch(base))).not.toContain('Ruhepuls');
  });
  it('Nachtpuls höher und Ruhepuls tiefer bei Einbruch: beides steht da, auch rund um den Einbruch; ohne Uhr nichts davon', () => {
    const base = days(Array.from({ length: 21 }, (_, i) => day(i, { einbruch: Number(i >= 12 && i < 16) })), 21), d = withWatch(base, base.map((x) => ({ date: x.date, sleep_hr: x.crash ? 66 : 58, rhr: x.crash ? 52 : 55 })));
    expect(compareStates(d, 'sleep_hr')).toMatchObject({ calm: { v: 58 }, crash: { v: 66, n: 4, ep: 1 } });
    expect(statesHtml(d)).toContain('Nachtpuls 8/min über dem Wert, Ruhepuls 3/min unter dem Wert an normalen Tagen');
    const h = (x) => overviewHtml(x, overviewCalc(x)); for (const t of ['<th scope="row">Nachtpuls</th>', '<th scope="row">Ruhepuls</th>', 'Puls 58']) { expect(h(d)).toContain(t); expect(h(base)).not.toContain(t); }
    expect(h(d)).not.toMatch(/NaN|undefined/);
  });
  it('Ergebniskarte: üblicher Bereich ohne Dip, Einbruch, 3 Tage danach und tired & wired; ohne Angabe zählt mit', () => {
    const bad = { 10: { einbruch: 1 }, 14: { tired_wired: 1, einbruch: 0 }, 16: { dip: 1, einbruch: 0 } };
    const rows = [...Array.from({ length: 20 }, (_, i) => rec(i, { rmssd: i in bad || (i > 10 && i < 14) ? 10 : 40, ln_rmssd: Math.log(i in bad || (i > 10 && i < 14) ? 10 : 40) })), ...Object.entries(bad).map(([i, v]) => day(Number(i), v))];
    const r = normalRange(rows, rec(20)); expect(r.n).toBe(14); expect(r.lo).toBeCloseTo(40); expect(r.label).toContain('ohne Dips und Einbrüche');
    expect(normalRange(rows.filter((x) => x.kind !== 'day'), rec(20)).n).toBe(20);
  });
});

describe('Belastung als Zahl von 0 bis 100', () => {
  const rows = Array.from({ length: 12 }, (_, i) => day(i, { befinden: 5, act_levels: { Einkaufen: 3 }, einbruch: Number(i === 9) })), sc = (n, part = false) => new Map(Array.from({ length: n }, (_, i) => [at(11 - i), { score: 40 + i * 4, part: part && !i }]));
  it('löst die Punkte ab 7 Tagen überall ab, ohne sie zu mischen; 3 Tage als Mittel, heute zählt dort noch nicht', () => {
    const d = days(rows, 12); expect(withScores(d, sc(6))).toBe(d); expect(withScores(d, null)).toBe(d);
    const s = withScores(d, sc(8, true)); expect(s.map((x) => x.load)).toEqual([null, null, null, null, 68, 64, 60, 56, 52, 48, 44, 40]);
    expect(sum3(s, 10)).toBe(48); expect(sum3(s, 11)).toBeNull(); expect(overviewCalc(s, { heavy: 7 })).toMatchObject({ heavy: 60, scored: true }); expect(overviewCalc(d, { heavy: 9 })).toMatchObject({ heavy: 9, scored: false });
  });
  it('Anzeige: von 100, heute „bisher“, nirgends Punkte', () => {
    const s = withScores(days(rows, 12), sc(8, true)), h = overviewHtml(s, overviewCalc(s), { span: 14 }), t = homeTrend('befinden', s, rows, at(11));
    expect(h).toContain('Belastung ab 60 von 100'); expect(h).not.toMatch(/Punkt|NaN|undefined/);
    expect(homeTrendKey(t, 11)).toContain('von 100, bisher'); expect(homeTrendKey(t, 9)).toContain('<b>48</b><small>von 100</small>'); expect(homeTrendSvg(t, { width: 328, sel: 11 })).not.toMatch(/NaN|undefined/);
  });
});
