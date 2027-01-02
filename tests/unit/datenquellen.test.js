// Neue Datenquellen: Computerzeit, Messenger-Anrufe, geistige Bereiche, Kopf am Morgen, Tage vor einem Einbruch. Alle Werte erfunden.
import { describe, it, expect, beforeEach } from 'vitest';
import { parseActivityWatch, joinDay, complete, totalOf, withComputer, parseBackup, BACKUP_FORMAT } from '../../docs/computertime.js';
import { planTalks, planCalls, isCall, isTalk, isOpen } from '../../docs/calls.js';
import { areaOf, areaPoints, areaWeek, setAreas, withAreas } from '../../docs/areas.js';
import { setActCats } from '../../docs/history.js';
import { preCrash, withTalk } from '../../docs/precrash.js';
import { preCrashHtml, areasHtml } from '../../docs/precrashview.js';
import { addDays, headAsk, HEAD_F, qAnswered, qRow, withoutEst } from '../../docs/survey.js';
import { summariesCsv } from '../../docs/backup.js';
import { parseSummaries, fillSettings } from '../../docs/importer.js';

const T = (s) => new Date(s).getTime(), ev = (from, min, data = {}) => ({ id: 1, timestamp: new Date(T(from)).toISOString(), duration: min * 60, data });
const now = T('2026-03-10T12:00');
const aw = (afk, win = [], more = {}) => JSON.stringify({ buckets: { ...(afk ? { 'aw-watcher-afk_pc': { type: 'afkstatus', hostname: 'GEHEIM', events: afk } } : {}), 'aw-watcher-window_pc': { type: 'currentwindow', events: win }, ...more } });
const on = { status: 'not-afk' }, off = { status: 'afk' };

describe('ActivityWatch', () => {
  it('zählt aktive Zeit, teilt an Mitternacht, erster Tag und Tag der Datei sind unvollständig, Titel fallen weg', () => {
    const d = parseActivityWatch(aw([ev('2026-03-04T10:30', 30, off), ev('2026-03-04T10:00', 30, on), ev('2026-03-05T23:30', 60, on), ev('2026-03-07T09:00', 15, on)], [ev('2026-03-05T12:00', 200, { app: 'GEHEIM', title: 'GEHEIM' })]), now);
    expect(d.map((x) => [x.date, totalOf(x) / 60, complete(x)])).toEqual([['2026-03-04', 30, false], ['2026-03-05', 30, true], ['2026-03-06', 30, true], ['2026-03-07', 15, false]]);
    expect(JSON.stringify(d)).not.toContain('GEHEIM');
  });
  it('ohne Abwesenheitsmessung zählt das offene Fenster; Überschneidungen zweier Computer zählen einmal', () => {
    expect(parseActivityWatch(aw(null, [ev('2026-03-05T10:00', 10), ev('2026-03-05T10:05', 10)]), now)[0].seg).toEqual([[36000, 900]]);
    const two = parseActivityWatch(aw([ev('2026-03-05T10:00', 60, on)], [], { b: { type: 'afkstatus', events: [ev('2026-03-05T10:30', 60, on)] } }), now);
    expect(totalOf(two[0])).toBe(5400);
  });
  it('einzelner Bereich geht auch, Fremdes und Leeres meldet sich', () => {
    expect(parseActivityWatch(JSON.stringify({ type: 'afkstatus', events: [ev('2026-03-05T10:00', 5, on)] }), now)).toHaveLength(1);
    for (const x of ['{', '[]', 'null', '{"buckets":{}}', aw([])]) expect(() => parseActivityWatch(x, now)).toThrow();
  });
  it('Unsinniges fällt weg', () => expect(parseActivityWatch(aw([ev('2026-03-05T10:00', 5, on), { timestamp: 'x', duration: 5 }, ev('2027-01-01T10:00', 5, on), ev('2026-03-05T11:00', -5, on), ev('2026-03-05T11:00', 1e6, on), null]), now).map(totalOf)).toEqual([300]));
  it('dieselbe Datei noch einmal ändert nichts, eine neuere vervollständigt', () => {
    const a = { date: '2026-03-05', at: T('2026-03-05T12:00'), part: false, seg: [[36000, 600]] }, b = { ...a, at: T('2026-03-06T00:00'), seg: [[36000, 600], [50000, 60]] };
    expect(joinDay(a, a)).toEqual(a); expect(joinDay(a, b)).toEqual(b); expect(joinDay(b, a)).toEqual(b); expect(joinDay({ ...a, part: true }, a).part).toBe(false);
    expect(withComputer([{ date: '2026-03-05' }, { date: '2026-03-06' }], [b]).map((d) => d.pc)).toEqual([11, null]);
  });
  it('Backup: nur Bekanntes kommt durch', () => {
    const d = { date: '2026-03-05', at: 1e12, part: false, seg: [[1, 2]] };
    expect(parseBackup(JSON.stringify({ format: BACKUP_FORMAT, format_version: 1, days: [{ ...d, app: 'x' }, { ...d, date: '<b>' }, { ...d, seg: [[1, 2], [-1, 2], 'x'] }] }))).toEqual([d, d]);
    expect(() => parseBackup('{"format":"x"}')).toThrow();
  });
});

it('Messenger-Anrufe: ab 5 Minuten, nie doppelt zur Anrufliste oder zu Eigenem, Gelöschtes bleibt weg', () => {
  const t = T('2026-03-05T10:00'), m = 60000, r = planTalks([[t, t + 4 * m], [t + 60 * m, t + 72 * m]], [], [], now);
  expect(r.map((e) => [e.act_name, e.act_min, e.act_strength])).toEqual([['Telefonat', 12, null]]); expect([isCall(r[0]), isTalk(r[0]), isOpen(r[0])]).toEqual([true, true, true]);
  expect(planTalks([[t + 60 * m, t + 72 * m]], r, [], now)).toEqual([]); expect(planTalks([[t + 60 * m, t + 72 * m]], [], [r[0].entry_id], now)).toEqual([]);
  expect(planTalks([[t, t + 10 * m]], planCalls([[t + m, 540]], [], [], now), [], now)).toEqual([]);
});

describe('geistige Bereiche', () => {
  beforeEach(() => { setActCats({ Telefonat: 'k', Lesen: 'k', Garten: 'p', Aufregung: 'k' }); setAreas({}); });
  it('verteilt nur Geistiges, ohne Wahl zum Denken; eigene Wahl geht vor', () => {
    expect(['Arbeit', 'Lesen', 'Telefonat', 'Besuch/Treffen', 'Aufregung', 'Garten', 'Hinlegen/Pause', 'unbekannt', 'constructor'].map(areaOf)).toEqual(['denken', 'denken', 'menschen', 'menschen', 'aufregung', null, null, null, null]);
    setAreas({ Lesen: 'aufregung', Arbeit: 'quatsch', Garten: 'denken' }); expect(['Lesen', 'Arbeit', 'Garten'].map(areaOf)).toEqual(['aufregung', 'denken', null]);
  });
  it('Punkte; kein Eintrag bleibt unbekannt, Geschätztes zählt nicht', () => {
    expect(areaPoints({ Arbeit: 2, Telefonat: 1, Einkaufen: 3, Spaziergang: 1 })).toEqual({ denken: 5, menschen: 1, aufregung: 0, koerper: 4 });
    expect(areaPoints({})).toBeNull(); expect(withAreas([{ acts: { Arbeit: 2 }, est: new Set(['act_levels']) }])[0].denken).toBeNull();
  });
  it('Woche gegen die vier davor, heute fehlt', () => {
    const d = Array.from({ length: 36 }, (_, i) => ({ acts: i === 35 ? { Arbeit: 3 } : i >= 28 ? { Arbeit: 2 } : { Arbeit: 1, Telefonat: 1 } })), w = areaWeek(d);
    expect(w.rows.map((r) => [r.now, r.before])).toEqual([[2, 1], [0, 1], [0, 0]]); expect(areaWeek(d.slice(0, 3))).toBeNull(); expect(areasHtml(w)).toContain('Kontakt mit Menschen');
  });
});

describe('Kopf am Morgen', () => {
  const e = { entry_id: 'day-2026-03-05', kind: 'day', datetime: '2026-03-05T11:00:00.000Z', [HEAD_F]: 3 };
  it('zählt nicht als Abendabfrage, steht in Verlauf und Backup, bleibt beim Entfernen von Geschätztem', () => {
    expect(qAnswered(e)).toBe(false); expect(qRow(e).kopf_morgen).toBe(3); expect(qRow({}).kopf_morgen).toBeNull();
    expect(parseSummaries(new TextEncoder().encode(summariesCsv([e])))[0][HEAD_F]).toBe(3); expect(withoutEst({ ...e, quality: 'nachgetragen, geschätzt' })[HEAD_F]).toBe(3);
    expect([3, 4, 12, 13].map((h) => headAsk(null, h))).toEqual([false, true, true, false]); expect(headAsk(e, 8)).toBe(false);
  });
  it('eigene Bereiche werden beim Import ergänzt', () => expect(fillSettings({ actArea: { a: 'denken' } }, { actArea: { a: 'menschen', b: 'aufregung' } })).toEqual({ actArea: { a: 'denken', b: 'aufregung' } }));
});

describe('zwei Tage vor einem Einbruch', () => {
  const D0 = '2026-01-05'; // Montag
  const make = (n, crash, f = () => ({})) => Array.from({ length: n }, (_, i) => ({ date: addDays(D0, i), crash: crash.includes(i) ? 1 : 0, state: crash.includes(i) ? 'crash' : 'none', infection: false, scr: 60, ...f(i) }));
  it('vergleicht mit normalen Tagen desselben Wochentags, nie mit Tagen vor oder nach einem Einbruch', () => {
    const r = preCrash(make(40, [20], (i) => ({ scr: i === 18 || i === 19 ? 180 : [4, 5, 11, 12, 25, 26, 32, 33].includes(i) ? 50 : 999 })));
    expect(r.eps[0].vals.scr).toEqual({ pre: 180, ref: 50, n: 4 }); expect(r.sum).toHaveLength(1); expect(r.sum[0]).toMatchObject({ n: 1, up: 1, lo: null });
  });
  it('Infekt, Einbruch am Anfang und fehlende Werte', () => {
    expect(preCrash(make(40, [20], (i) => ({ infection: i === 19 })))).toMatchObject({ eps: [], ill: 1 });
    expect(preCrash(make(40, [1])).eps).toEqual([]);
    expect(preCrash(make(40, [20], (i) => ({ scr: i === 19 ? 100 : i === 18 ? null : 60 }))).eps[0].vals.scr.pre).toBe(100);
    expect(preCrash(make(40, [20], () => ({ scr: null }))).eps[0].vals).toEqual({}); expect(preCrash([])).toEqual({ eps: [], ill: 0, sum: [] });
  });
  it('wenige Einbrüche einzeln, ab 10 vorläufig, ab 20 mit Aussage', () => {
    const many = (k) => { const c = Array.from({ length: k }, (_, j) => 20 + j * 21); return preCrash(make(40 + k * 21, c, (i) => ({ scr: c.some((x) => x - i === 1 || x - i === 2) ? 120 + (i % 5) : 60, steps: 3000 + ((i * 7919) % 400) }))); };
    const a = preCrashHtml(many(3)), b = preCrashHtml(many(12)), c = preCrashHtml(many(22));
    expect(a).toContain('Bisher 3 Einbrüche'); expect(a).not.toContain('Unterschied'); expect(b).toContain('Vorläufig'); expect(c).toContain('Davor höher als sonst: Handyzeit.');
    for (const h of [a, b, c]) { expect(h).toContain('keine Ursache'); expect(h).not.toMatch(/NaN|undefined|style=/); }
  });
  it('ohne echten Unterschied selten „klar“', () => {
    let s = 1, hit = 0; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647); const c = Array.from({ length: 22 }, (_, j) => 20 + j * 21);
    for (let k = 0; k < 200; k++) hit += preCrash(make(500, c, () => ({ scr: 60 + 60 * rnd() }))).sum[0].sure;
    expect(hit).toBeLessThan(22);
  });
  it('Telefonate: vor dem ersten unbekannt, danach 0', () => expect(withTalk(make(4, []), [{ date: addDays(D0, 1), min: 5 }, { date: addDays(D0, 1), min: 7 }]).map((d) => d.talk)).toEqual([null, 12, 0, 0]));
});
