import { describe, it, expect } from 'vitest';
import { plan, gapsOf, advance, readDays, planDiary, addDay, QUERIES, due, parseBackup, mergeState, learnLimit, dayLimit, BUDGET } from '../../docs/garmin.js';
import { garminHistoryHtml, withDiary } from '../../docs/garminview.js';
// Alle Werte erfunden.
const T = '2026-03-10';
const days = (a, b) => { const o = []; for (let d = a; d <= b; d = addDay(d, 1)) o.push(d); return o; };
/** Pläne so lange ausführen, bis nichts Älteres mehr offen ist; liefert die abgefragten Tage je Name */
function run(state, today, n = Infinity) {
  const got = {};
  for (const j of plan(state, today).slice(0, n)) { state = advance(state, j, today); (got[j.name] ??= []).push(...days(j.from, j.to)); }
  return { state, got };
}
describe('Abrufplan', () => {
  it('erster Abruf: lückenlos, ohne Doppelte, höchstens 28 Tage je Abfrage', () => {
    for (const j of plan({}, T)) { expect(j.from <= j.to && j.to <= T).toBe(true); expect(days(j.from, j.to).length).toBeLessThanOrEqual(28); }
    const { state, got } = run({}, T);
    for (const q of QUERIES) { expect(got[q.name].length).toBe(new Set(got[q.name]).size); }
    expect([...got.schlaf].sort()).toEqual(days(addDay(T, -364), T));
    expect([...got['hrv-nacht']].sort()).toEqual(days(addDay(T, -29), T));
    expect(got.pulszonen).toEqual([T]);
    // danach: Übersichten für die letzten 14 Tage noch einmal (eine Abfrage), Tagesverläufe nur gestern und heute
    expect(run(state, T).got.schlaf).toEqual(days(addDay(T, -14), T)); expect(plan(state, T).filter((j) => j.name === 'schlaf')).toHaveLength(1);
    expect(run(state, T).got['puls-tag']).toEqual([addDay(T, -1), T]);
    expect(run(state, T).got.pulszonen).toBeUndefined();
  });
  it('Älteres: Pulsverläufe zuerst, Neues bleibt davor', () => {
    const p = plan({}, T), old = p.filter((j) => j.old); expect(old.slice(0, 29).every((j) => j.name === 'puls-tag')).toBe(true); expect(old[29].name).not.toBe('puls-tag');
    expect(p.findIndex((j) => j.old)).toBe(p.length - old.length);
  });
  it('abgebrochen und nach 40 Tagen fortgesetzt: keine Lücke', () => {
    const a = run({}, T, 30), later = addDay(T, 40), b = run(a.state, later);
    const all = new Set([...(a.got.schlaf || []), ...b.got.schlaf]);
    for (const d of days(addDay(T, -364), later)) expect(all.has(d), d).toBe(true);
    const n = new Set([...(a.got['schlaf-nacht'] || []), ...b.got['schlaf-nacht']]);
    for (const d of days(addDay(T, -29), later)) expect(n.has(d), d).toBe(true);
  });
  it('Neues zuerst und sparsam: der tägliche Teil passt mehrfach in die Tagesgrenze', () => {
    const p = plan({}, T), i = p.findIndex((j) => j.old); expect(p.slice(i).every((j) => j.old && j.to < T)).toBe(true); expect(i).toBeLessThan(20);
    expect(plan(run({}, T).state, T).length).toBeLessThanOrEqual(11);
  });
  it('Uhr zu spät verbunden: leere und abgebrochene Tage der letzten Woche kommen noch einmal dran', () => {
    const { state } = run({}, T), at = (k, h) => new Date(`${k}T${h}:00`).getTime(), raw = new Map();
    for (let n = 0; n <= 7; n++) { const k = addDay(T, -n); raw.set(`puls-tag|${k}`, { heartRateValues: [[at(k, '08:00'), 60], [at(k, '23:30'), 61]] }); raw.set(`schlaf-nacht|${k}`, { dailySleepDTO: { sleepTimeSeconds: 25000 } }); raw.set(`hrv-nacht|${k}`, {}); }
    expect(gapsOf(raw, state, T)).toEqual([]);
    const a = addDay(T, -2), b = addDay(T, -4), c = addDay(T, -5);
    raw.set(`puls-tag|${a}`, { heartRateValues: [[at(a, '08:00'), 60], [at(a, '14:00'), 62], [at(a, '23:00'), null]] }); raw.delete(`hrv-nacht|${b}`); raw.set(`schlaf-nacht|${c}`, { dailySleepDTO: { sleepTimeSeconds: null } });
    const gaps = gapsOf(raw, state, T); expect(gaps).toEqual([{ name: 'puls-tag', day: a }, { name: 'hrv-nacht', day: b }, { name: 'schlaf-nacht', day: c }]);
    const p = plan(state, T, gaps); expect(p.filter((j) => j.old)).toEqual(gaps.map((g) => ({ name: g.name, from: g.day, to: g.day, old: true })));
  });
  it('selbsttätig nur alle 5 Stunden und nie mit abgelehntem Schlüssel', () => {
    const now = 1e12, h = 3600000;
    expect(due({}, now)).toBe(true); expect(due({ at: now - h, tried: now - h }, now)).toBe(false); expect(due({ at: now - 6 * h, tried: now - 6 * h }, now)).toBe(true);
    expect(due({ at: now - 9 * h, tried: now - 60000 }, now)).toBe(false); expect(due({ last: { code: 'schluessel' } }, now)).toBe(false);
  });
});
describe('Antworten lesen', () => {
  it('Tagesübersicht, Schlaf, HRV; -1 und Fehlendes entfallen', () => {
    expect(readDays('tage', { data: [{ calendarDate: T, movement: { steps: { value: 1234, goal: 5000 } }, stress: { avgLevel: -1 }, heartRate: { restingValue: 61 }, bodyBattery: { maxValue: 55 }, intensityMinutes: { moderate: 3, vigorous: 2 } }, { calendarDate: '2026-03-09' }] }))
      .toEqual([[T, { steps: 1234, steps_goal: 5000, rhr: 61, bb_max: 55, intensity_min: 7 }]]);
    expect(readDays('schlaf', [{ calendarDate: T, sleepTimeSeconds: 25200, avgHeartRate: 58, sleepScores: { overall: { value: 70 } }, sleepStartTimestampLocal: null }])).toEqual([[T, { sleep_s: 25200, sleep_score: 70, sleep_hr: 58 }]]);
    expect(readDays('hrv', { hrvSummaries: [{ calendarDate: T, lastNightAvg: 40, baseline: { balancedLow: 35, balancedUpper: 50 } }] })).toEqual([[T, { hrv: 40, hrv_low: 35, hrv_high: 50 }]]);
  });
  it('Aktivitäten je Tag, leere und unbekannte Antworten', () => {
    const r = readDays('aktivitaeten', [{ activityId: 2, startTimeLocal: `${T} 15:00:00`, activityType: { typeKey: 'walking' }, duration: 600, averageHR: 90 }, { activityId: 1, startTimeLocal: `${T} 09:30:00`, duration: 60 }]);
    expect(r[0][1].activities.map((a) => a.time)).toEqual(['09:30', '15:00']);
    for (const j of [null, [], {}, { data: [] }, [{}], [{ calendarDate: 5 }]]) for (const q of QUERIES) expect(readDays(q.name, j, T)).toEqual([]);
  });
});
describe('Übernahme ins Tagebuch', () => {
  const D = [{ date: '2026-03-08', steps: 4000, stress: 30, hrv: 41.6 }, { date: T, steps: 100, stress: 10, hrv: 38 }];
  const go = (by, trash = [], skip = null) => planDiary(D, by, new Set(trash), T, skip);
  it('neue Tage; heute nur die Nacht-HRV', () => {
    expect(go({}).write.map((w) => w.set)).toEqual([{ steps: 4000, garmin_stress: 30, garmin_night_hrv_ms: 42, garmin_auto: { steps: 4000, garmin_stress: 30, garmin_night_hrv_ms: 42 } }, { garmin_night_hrv_ms: 38, garmin_auto: { garmin_night_hrv_ms: 38 } }]);
  });
  it('von Hand Eingetragenes und Geleertes bleibt, eigene Werte werden erneuert, zweiter Lauf schreibt nichts', () => {
    const e = { steps: 3500, garmin_stress: null, garmin_night_hrv_ms: 40, garmin_auto: { garmin_stress: 28, garmin_night_hrv_ms: 40 } }, r = go({ '2026-03-08': e });
    expect(r.write[0].set).toEqual({ garmin_night_hrv_ms: 42, garmin_auto: { garmin_stress: 28, garmin_night_hrv_ms: 42 } });
    expect(r.differ).toEqual([{ date: '2026-03-08', field: 'steps', old: 3500, v: 4000 }]);
    const by = {}; for (const w of go({}).write) by[w.date] = w.set;
    expect(go(by).write).toEqual([]);
  });
  it('Tage im Papierkorb und der gerade offene Tag bleiben unberührt', () => { expect(go({}, ['2026-03-08'], T).write).toEqual([]); });
});

describe('Vollbackup', () => {
  const base = { format: 'garmin-daten', format_version: 1, days: [], raw: [], state: {}, info: {} };
  it('nur Bekanntes in der erwarteten Form kommt durch', () => {
    const o = parseBackup(JSON.stringify({ ...base, key: 'geheim', days: [{ date: T, steps: 5, x: '<b>', activities: [{ time: '09:30', type: 'walking', name: 'Ort', id: 1 }, { time: {} }] }, { date: 'x' }, null],
      raw: [{ key: `hrv|${T}`, from: T, to: T, at: 5, json: { a: 1 } }, { key: `fremd|${T}`, from: T, to: T }, { key: 'hrv|x', from: T, to: T }], state: { hrv: { a: T, b: T, goal: T, z: 1 }, schlaf: { a: T, b: '2026-01-01', goal: T }, fremd: { a: T, b: T, goal: T } }, info: { at: 9e15, used: { day: T, n: 12 } } }));
    expect(o).toEqual({ days: [{ date: T, steps: 5, activities: [{ time: '09:30', type: 'walking', id: 1 }] }], raw: [{ key: `hrv|${T}`, from: T, to: T, at: 5, json: { a: 1 } }], state: { hrv: { a: T, b: T, goal: T } }, info: { at: 0, tried: 0, used: { day: T, n: 12 } } });
    expect(() => parseBackup('{}')).toThrow(); expect(() => parseBackup(JSON.stringify({ ...base, format_version: 2 }))).toThrow();
  });
  it('Abrufstand: Überlappung verbindet, eine Lücke gilt nie als vorhanden', () => {
    const s = (a, b, goal = a) => ({ hrv: { a, b, goal } });
    expect(mergeState({}, s('2026-01-01', '2026-02-01'))).toEqual(s('2026-01-01', '2026-02-01'));
    expect(mergeState(s('2026-01-20', '2026-03-01', '2025-06-01'), s('2026-01-01', '2026-02-01'))).toEqual(s('2026-01-01', '2026-03-01', '2025-06-01'));
    expect(mergeState(s('2026-02-02', '2026-03-01'), s('2026-01-01', '2026-02-01'))).toEqual(s('2026-02-02', '2026-03-01')); // 1. Februar war beim Sichern noch nicht zu Ende
    expect(mergeState(s('2026-01-01', '2026-02-01'), s('2026-02-10', '2026-03-01'))).toEqual(s('2026-02-10', '2026-03-01'));
  });
});

describe('Reiter „Garmin“', () => {
  const none = new Set(), D = (date, o) => ({ date, night: null, stress: null, steps: null, state: 'none', est: none, ...o });
  const watch = [{ date: '2026-03-07', hrv: 44, rhr: 60 }, { date: '2026-03-08', rhr: 61 }, { date: '2026-03-09', hrv: 41, rhr: 62 }];
  it('Lücken füllt das Tagebuch, Garmins Wert gilt vor', () => {
    const r = withDiary(watch, [D('2026-03-05', { night: 50 }), D('2026-03-07', { night: 99 }), D('2026-03-08', { night: 39 })]);
    expect(r.map((d) => [d.date, d.hrv])).toEqual([['2026-03-05', 50], ['2026-03-07', 44], ['2026-03-08', 39], ['2026-03-09', 41]]);
    expect(watch[1].hrv).toBeUndefined();
  });
  it('Einbruch, Dip und „tired & wired“ in jeder Kurve, Geschätztes gestreift; ohne solche Tage nichts davon', () => {
    const diary = [D('2026-03-05', { night: 50, state: 'dip' }), D('2026-03-07', { state: 'crash' }), D('2026-03-08', { state: 'wired', est: new Set(['einbruch']) })];
    const { body } = garminHistoryHtml(watch, { today: T, diary }), n = (c) => body.split(`<rect class="${c}"`).length - 1;
    expect(['tc-crash', 'ov-crash', 'ov-wired', 'ov-dip', 'ov-est'].map(n)).toEqual([2, 2, 2, 2, 2]); // Nacht-HRV und Ruhepuls
    expect(body).toContain('05.03.2026: 50 (Tagebuch), Dip'); expect(body).toContain('Einbruch an 1 Tag.'); expect(body).toContain('nachgetragen, geschätzt');
    expect(garminHistoryHtml(watch, { today: T, diary: [D('2026-03-08', {})] }).body).not.toMatch(/tc-crash|ov-key/);
  });
});
describe('Gemerktes Tageslimit', () => {
  it('ohne Sperre 150, danach 2 % unter der gemerkten Zahl, nie darüber', () => {
    expect(dayLimit({})).toBe(BUDGET); expect(dayLimit(learnLimit({}, 100, T))).toBe(98); expect(dayLimit(learnLimit({}, 47, T))).toBe(46); expect(dayLimit({ cap: { n: 400, day: T } })).toBe(BUDGET);
    const i = learnLimit({ best: 90 }, 120, T); expect(i.cap).toEqual({ n: 120, day: T }); expect(dayLimit({ best: 90, ...learnLimit({ best: 90, ...i }, 110, addDay(T, 1)) })).toBe(107);
  });
  it('viel früher gesperrt als an einem guten Tag: erst beim zweiten Mal binnen 14 Tagen merken', () => {
    const a = learnLimit({ best: 140 }, 60, T); expect(a).toEqual({ cap: null, odd: { n: 60, day: T } }); expect(dayLimit({ best: 140, ...a })).toBe(BUDGET);
    expect(learnLimit({ best: 140, ...a }, 70, addDay(T, 3))).toEqual({ cap: { n: 70, day: addDay(T, 3) }, best: 70, odd: null });
    expect(learnLimit({ best: 140, ...a }, 70, addDay(T, 20)).cap).toBeNull(); expect(learnLimit({ best: 140, ...a }, 65, T).cap).toBeNull();
  });
  it('gleich zu Beginn abgewiesen ist kein Tageslimit; ein schon gemerktes bleibt', () => {
    expect(learnLimit({}, 0, T).cap).toBeNull(); expect(learnLimit({ cap: { n: 100, day: T } }, 3, addDay(T, 1)).cap.n).toBe(100);
  });
});
