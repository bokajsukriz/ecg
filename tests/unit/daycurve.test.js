// Tageskurve: Raster, üblicher Bereich, Abschnitte, benannte Aktivitäten. Alle Werte erfunden.
import { describe, it, expect } from 'vitest';
import { slotsOf, usualOf, sections, awakeOf, measure, openSections, rankNames, diaryLevels, timeAt, ownUsual, viewSpan, fineStep, finePieces, SLOT, REF_MIN } from '../../docs/daycurve.js';
import { dayHtml, geom } from '../../docs/dayview.js';
import { addDays, actsOf } from '../../docs/survey.js';
import { mergeEntry } from '../../docs/merge.js';
import { summariesCsv, actsCsv } from '../../docs/backup.js';
import { parseSummaries } from '../../docs/importer.js';

const DAY = '2026-03-20';
const series = (day, f) => Array.from({ length: 720 }, (_, i) => [timeAt(day, i * 2), f(i * 2)]);
const base = (m) => 70 + ((m / 2) % 5);
const daysWith = (n, today) => new Map([[DAY, slotsOf(series(DAY, today), DAY)], ...Array.from({ length: n }, (_, i) => { const k = addDays(DAY, -1 - i); return [k, slotsOf(series(k, base), k)]; })]);
const act = (from, min, name, strength) => ({ entry_id: `act-${from}`, kind: 'act', datetime: new Date(timeAt(DAY, from)).toISOString(), act_name: name, act_min: min, act_strength: strength });

describe('Tageskurve', () => {
  it('Raster: Lücken bleiben leer, fremde Tage und unmögliche Werte zählen nicht', () => {
    const s = slotsOf([[timeAt(DAY, 600), 80], [timeAt(DAY, 602), 90], [timeAt(DAY, 604), null], [timeAt(DAY, 620), 0], [timeAt(addDays(DAY, 1), 600), 99]], DAY);
    expect(s.v[60]).toBe(85); expect(s.v.filter((x) => x !== null)).toHaveLength(1); expect(s.last).toBe(timeAt(DAY, 602));
    expect(slotsOf(null, DAY).last).toBeNull();
  });
  it('findet den Abschnitt über dem Üblichen und schweigt bei zu wenig Vergleichstagen', () => {
    const today = (m) => base(m) + (m >= 640 && m < 680 ? 25 : 0), d = daysWith(10, today), v = d.get(DAY).v, u = usualOf(d, DAY);
    const [s, ...rest] = sections(v, u);
    expect(rest).toHaveLength(0); expect([s.from, s.to]).toEqual([640, 680]); expect(s.v - s.med).toBeCloseTo(25, 0);
    const few = daysWith(REF_MIN - 1, today); expect(sections(v, usualOf(few, DAY))).toEqual([]);
    expect(usualOf(d, DAY, (k) => k >= addDays(DAY, -5)).n).toBe(5);
    expect(sections(v, u, { from: 700, to: 1440 })).toEqual([]);
  });
  it('kurze Spitzen zählen nicht, eine Lücke von 10 min trennt nicht, eine längere schon', () => {
    const at = (list) => { const t = (m) => base(m) + (list.some(([a, b]) => m >= a && m < b) ? 25 : 0), d = daysWith(8, t); return sections(d.get(DAY).v, usualOf(d, DAY)).map((s) => [s.from, s.to]).sort((a, b) => a[0] - b[0]); };
    expect(at([[600, 610]])).toEqual([]); expect(at([[600, 620], [630, 650]])).toEqual([[600, 650]]); expect(at([[600, 620], [650, 670]])).toEqual([[600, 620], [650, 670]]);
  });
  it('wach nach den Schlafzeiten der Uhr, sonst ab 6 Uhr', () => {
    expect(awakeOf(DAY, { sleep_end: Date.UTC(2026, 2, 20, 7, 30) }, { sleep_start: Date.UTC(2026, 2, 20, 22, 0) })).toEqual({ from: 450, to: 1320 });
    expect(awakeOf(DAY, undefined, { sleep_start: Date.UTC(2026, 2, 21, 0, 20) })).toEqual({ from: 360, to: 1440 });
  });
  it('Mittel eines Abschnitts ohne Werte ist null, nicht 0', () => {
    const u = usualOf(new Map(), DAY); expect(measure(Array(1440 / SLOT).fill(null), u, 600, 30)).toEqual({ v: null, med: null });
  });
  it('beantwortete Abschnitte werden nicht noch einmal gefragt, auch nach „weiß nicht“', () => {
    const list = [{ from: 900, to: 940, score: 50 }, { from: 600, to: 640, score: 40 }];
    expect(openSections(list, []).map((s) => s.from)).toEqual([600, 900]);
    expect(openSections(list, [act(900, 40, null, null)]).map((s) => s.from)).toEqual([600]);
    expect(openSections(list, [act(600, 10, 'Haushalt', 1)])).toHaveLength(2);
  });
  it('Auswahl nach Häufigkeit', () => {
    expect(rankNames(['A', 'B', 'C'], [act(1, 10, 'C', 1)], [{ act_levels: { B: 2 } }])).toEqual(['C', 'B', 'A']);
  });
  it('Stufen im Tagebuch: höchste Stufe, eigene Angabe bleibt, Löschen nimmt zurück', () => {
    const a = act(600, 30, 'Haushalt', 2), b = act(700, 30, 'Haushalt', 3);
    expect(diaryLevels({}, [], [a])).toEqual({ Haushalt: 2 }); expect(diaryLevels({ Haushalt: 2, Sport: 1 }, [a], [a, b])).toEqual({ Haushalt: 3, Sport: 1 });
    expect(diaryLevels({ Haushalt: 1 }, [], [b])).toEqual({ Haushalt: 1 }); expect(diaryLevels({ Haushalt: 3 }, [a, b], [a])).toEqual({ Haushalt: 2 }); expect(diaryLevels({ Haushalt: 2 }, [a], [])).toEqual({});
  });
});
describe('Zu wenig Vergleichstage und ungleiche Schlafzeiten', () => {
  it('vorläufig gegen die übrige Wachzeit desselben Tages, erst ab 4 Stunden', () => {
    const v = slotsOf(series(DAY, (m) => (m < 480 ? 50 : base(m) + (m >= 640 && m < 680 ? 20 : 0))), DAY).v, awake = { from: 480, to: 1380 }, u = ownUsual(v, awake, 2), s = sections(v, u, awake);
    expect(u).toMatchObject({ own: true, n: 2 }); expect(u.at[10]).toBeNull(); expect(s.map((x) => [x.from, x.to])).toEqual([[640, 680]]); expect(s[0].med).toBeCloseTo(72, 0);
    expect(ownUsual(v, { from: 480, to: 700 }).at.some(Boolean)).toBe(false);
  });
  it('länger wach als sonst ist nicht auffällig: Schlaf der anderen Tage zählt nicht als üblich', () => {
    const late = (m) => base(m), early = (m) => (m >= 1320 ? 52 : base(m)), d = new Map([[DAY, slotsOf(series(DAY, late), DAY)]]);
    for (let i = 1; i <= 10; i++) { const k = addDays(DAY, -i); d.set(k, slotsOf(series(k, early), k)); }
    const v = d.get(DAY).v; expect(sections(v, usualOf(d, DAY))).toHaveLength(1);
    expect(sections(v, usualOf(d, DAY, () => false, () => ({ from: 420, to: 1320 })))).toEqual([]);
  });
});
describe('Benannte Aktivitäten speichern', () => {
  it('gelöschte und unvollständige zählen nicht', () => {
    const a = act(600, 30, 'Haushalt', 2); expect(actsOf([act(700, 10, 'X', 1), a, { ...a, deleted_at: '2026-03-21' }, { ...a, act_min: null }, { ...a, kind: 'day' }]).map((e) => e.act_name)).toEqual(['Haushalt', 'X']);
  });
  it('Sicherung und Wiederherstellung ergeben denselben Eintrag, Konflikt nennt die Felder', () => {
    const a = act(600, 30, 'Besuch, lang', 3), [back] = parseSummaries(new TextEncoder().encode(summariesCsv([a])));
    for (const k of Object.keys(a)) expect(back[k], k).toEqual(a[k]);
    expect(mergeEntry(a, back).changes).toEqual([]);
    const { changes } = mergeEntry(a, { ...back, act_strength: 1, act_min: 40, datetime: act(610, 30).datetime });
    expect(changes).toContainEqual({ label: 'Stufe', from: 'schwer', to: 'leicht' }); expect(changes).toHaveLength(3);
    expect(actsCsv([a, act(700, 20, null, null)]).trim().split('\n')).toHaveLength(2);
  });
});

describe('Pulskurve wächst mit dem Tag', () => {
  const wake = { from: 430, to: 1440 };
  it('reicht bis eine Stunde nach jetzt, vergangene Tage bis Mitternacht', () => {
    expect(viewSpan(wake, [], 14 * 60)).toEqual({ from: 420, to: 15 * 60 }); expect(viewSpan(wake, [], 14 * 60 + 3)).toEqual({ from: 420, to: 15 * 60 + 10 });
    expect(viewSpan(wake, [])).toEqual({ from: 420, to: 1440 }); expect(viewSpan(wake, [], 1430).to).toBe(1440);
  });
  it('früh mindestens 3 Stunden, nachts ab Mitternacht, Einträge bleiben ganz sichtbar', () => {
    expect(viewSpan(wake, [], 435)).toEqual({ from: 420, to: 600 }); expect(viewSpan(wake, [], 30)).toEqual({ from: 0, to: 180 });
    expect(viewSpan(wake, [act(840, 120, 'Haushalt', 1)], 840).to).toBe(960); expect(viewSpan(wake, [act(300, 30, 'Haushalt', 1)], 840).from).toBe(300);
  });
  it('feinere Linie, solange Platz ist; kurze Lücken trennen nicht, lange schon', () => {
    expect([1, 0.5, 0.2].map(fineStep)).toEqual([2, 5, SLOT]);
    const raw = [[600, 70], [602, 80], [606, 90], [615, 100], [660, 60], [662, null]].map(([m, v]) => [timeAt(DAY, m), v]);
    expect(finePieces(raw, DAY, 5)).toEqual([[[602.5, 75], [607.5, 90], [617.5, 100]], [[662.5, 60]]]); expect(finePieces(null, DAY, 5)).toEqual([]);
  });
  const html = (now, until) => {
    const raw = series(DAY, base).filter(([t]) => t < timeAt(DAY, until)), s = slotsOf(raw, DAY), usual = { n: 0, own: true, at: s.v.map(() => null) };
    return dayHtml({ day: DAY, today: now === null ? addDays(DAY, 1) : DAY, now, raw, v: s.v, last: s.last, usual, sections: [], asks: [], acts: [], awake: wake, load: null, mind: null, measure: () => ({ v: null, med: null }) }, { width: 330 });
  };
  const points = (h) => h.match(/vd-now dc-line" d="([^"]*)"/)[1].split(/[ML]/).filter(Boolean).map((p) => p.split(' ').map(Number));
  it('Zeichnung: um 14 Uhr bis 15 Uhr und mit mehr Punkten, gestern wie bisher', () => {
    const now = html(840, 840), old = html(null, 1440);
    expect(now).toContain('data-from="420" data-to="900"'); expect(old).toContain('data-from="420" data-to="1440"');
    expect(points(now)).toHaveLength(84); expect(points(old)).toHaveLength(102);
    expect(points(now).at(-1)[0]).toBeCloseTo(geom(330, 420, 900).x(837.5), 0); expect(now).toMatch(/>14<\/text>/); expect(now).not.toMatch(/>18<\/text>/);
  });
  it('ohne Werte im Ausschnitt entsteht keine kaputte Zeichnung', () => { expect(html(425, 300)).not.toMatch(/NaN|Infinity/); });
});
