// Vorgemerktes, Hinweis nach einem schweren Tag, Seite für den Arzttermin, Ersatz für fehlenden Nachtpuls. Alle Werte erfunden.
import { describe, it, expect } from 'vitest';
import { planEntry, planError, shownPlans, isOver, heavyDay, planCard, startOf, dayWord } from '../../docs/plan.js';
import { doctorData, doctorHtml } from '../../docs/arzt.js';
import { overviewDays } from '../../docs/overview.js';
import { actsOf, addDays } from '../../docs/survey.js';
import { buildRows } from '../../docs/history.js';
import { summariesCsv } from '../../docs/backup.js';
import { parseSummaries } from '../../docs/importer.js';
import { nightPulse } from '../../docs/garmin.js';

const T = '2027-03-20', at = (k, h = '12:00') => new Date(`${k}T${h}:00`).getTime(), now = at(T, '14:30');
const day = (k, o = {}) => ({ entry_id: 'day-' + k, kind: 'day', datetime: new Date(at(k)).toISOString(), q_crash: 0, q_dip: 0, q_wired: 0, ...o });
const daysOf = (e, t = T) => overviewDays(buildRows([], [], e), t);

describe('Vormerken', () => {
  const p = (k, h, n = 'Arzttermin') => planEntry(null, k, h, n);
  it('ohne Uhrzeit bleibt sie leer; zählt weder als Aktivität noch als Zeile im Verlauf', () => {
    const e = p(T, ''); expect(e).toMatchObject({ kind: 'plan', plan_time: null, act_name: 'Arzttermin' }); expect(actsOf([e])).toEqual([]); expect(buildRows([], [], [e])).toEqual([]);
  });
  it('übersteht das Backup', () => { const e = p(T, '10:30'), b = parseSummaries(new TextEncoder().encode(summariesCsv([e]))); expect(b).toHaveLength(1); expect(b[0]).toMatchObject({ entry_id: e.entry_id, kind: 'plan', plan_time: '10:30', act_name: 'Arzttermin' }); expect(shownPlans(b, now)).toHaveLength(1); });
  it('vorbei erst nach der Uhrzeit, ohne Uhrzeit erst am nächsten Tag; 3 Tage danach weg', () => {
    expect(isOver(p(T, '14:00'), now)).toBe(true); expect(isOver(p(T, '15:00'), now)).toBe(false); expect(isOver(p(T, ''), now)).toBe(false); expect(isOver(p(addDays(T, -1), ''), now)).toBe(true);
    const l = [p(addDays(T, -4), ''), p(addDays(T, 20), ''), p(addDays(T, -3), ''), p(T, '10:00')];
    expect(shownPlans(l, now).map((e) => e.entry_id)).toEqual([l[2], l[3], l[1]].map((e) => e.entry_id));
  });
  it('Karte: Worte für Tage, Fragen, maskierter Name', () => {
    const h = planCard([p(addDays(T, 1), '10:30', '<b>Amt</b>')], { now, heavy: addDays(T, -2) });
    expect(h).toContain('Morgen: &lt;b&gt;Amt&lt;/b&gt;'); expect(h).toContain('10:30 Uhr'); expect(h).toContain('Vorgestern war viel.'); expect(h).toContain('Folgen können noch kommen'); expect(h).not.toMatch(/ style=|%/);
    expect(planCard([p(T, '10:00')], { now })).toContain('Eintragen'); expect(planCard([], { now })).toBe(''); expect(dayWord(addDays(T, -3), T)).toBe('Vor 3 Tagen');
  });
  it('prüft Eingaben und schlägt keinen Beginn in der Zukunft vor', () => {
    expect(planError({ day: addDays(T, -1), name: 'x' }, T)).toContain('Vergangenheit'); expect(planError({ day: T }, T)).toContain('Aktivität'); expect(planError({ day: '', name: 'x' }, T)).toContain('Tag'); expect(planError({ day: T, time: '', name: 'x' }, T)).toBe('');
    expect(startOf(p(T, '18:00'), now)).toBe('13:00'); expect(startOf(p(T, '10:30'), now)).toBe('10:30'); expect(startOf(p(addDays(T, -1), ''), now)).toBe('12:00');
  });
});

describe('Hinweis nach einem schweren Tag', () => {
  const ago = (n, o) => day(addDays(T, -n), o), run = (e, ev = []) => heavyDay(daysOf(e), ev, T);
  it('nur „schwer“, höchstens 3 Tage lang, auch aus Belastungsereignissen', () => {
    expect(run([ago(1, { activities: 'Haushalt:3' })])).toBe(addDays(T, -1)); expect(run([ago(3, { activities: 'Haushalt:3' })])).toBe(addDays(T, -3)); expect(run([ago(4, { activities: 'Haushalt:3' })])).toBeNull();
    expect(run([ago(1, { activities: 'Haushalt:2' })])).toBeNull(); expect(run([])).toBeNull();
    expect(run([ago(2)], [{ kind: 'event', ev_strength: 3, datetime: new Date(at(addDays(T, -2))).toISOString() }])).toBe(addDays(T, -2));
  });
  it('schweigt, wenn der Einbruch schon eingetragen ist', () => { expect(run([ago(2, { activities: 'Haushalt:3' }), ago(1, { q_crash: 1 })])).toBeNull(); expect(run([ago(1, { activities: 'Haushalt:3' }), day(T, { q_crash: 1 })])).toBeNull(); });
});

describe('Seite für den Arzttermin', () => {
  const entries = [...Array(20).keys()].map((n) => day(addDays(T, -n), { q_fatigue: n === 5 ? 9 : 5, ...(n === 5 || n === 4 ? { q_crash: 1 } : {}), ...(n === 7 ? { activities: 'Haushalt:3; Lesen:1' } : {}) }));
  const rows = [...buildRows([], [], entries), { kind: 'rec', protocol: 'stehtest', datum: addDays(T, -2), uhrzeit: '08:00', time: at(addDays(T, -2), '08:00'), puls_liegend: 60, anstieg_stehtest: 24, anstieg_nach_min: 10, blutdruck: '', stehtest_beschwerden: 'Schwindel' },
    { kind: 'rec', protocol: 'stehtest', demo: true, datum: T, uhrzeit: '09:00', time: at(T, '09:00'), puls_liegend: 1, anstieg_stehtest: 99 }];
  const watch = [...Array(10).keys()].map((n) => ({ date: addDays(T, -1 - n), rhr: 58, sleep_hr: n < 3 ? 60 : null, sleep_s: 27000, steps: 3000 }));
  const d = doctorData({ rows, entries, watch }, { today: T, since: '2026-12-26', symptoms: 'müde <b>', questions: 'Eins?\n\nZwei?\nDrei?\nVier?' }), h = doctorHtml(d);
  it('zählt fehlende Tage und nennt Einbruch mit der Anstrengung davor', () => {
    expect(d).toMatchObject({ answered: 20, crashDays: 2, questions: ['Eins?', 'Zwei?', 'Drei?'] }); expect(h).toContain('An 8 von 28 Tagen fehlt die Angabe.');
    expect(d.crashes).toHaveLength(1); expect(d.crashes[0]).toMatchObject({ from: addDays(T, -5), to: addDays(T, -4), n: 2, open: false }); expect(h).toContain('Haushalt (schwer)'); expect(h).not.toContain('Lesen');
    expect(d.items[0]).toMatchObject({ n: 20, mean: 5.2, min: 5, max: 9 });
  });
  it('Stehtest ohne Demo, nicht Gemessenes benannt; zu wenige Nächte ergeben kein Mittel', () => {
    expect(d.stand).toHaveLength(1); expect(h).toContain('+24/min nach 10 min'); expect(h).toContain('nicht gemessen'); expect(h).toContain('Schwindel'); expect(h).toContain('Ruhepuls 58/min'); expect(h).toContain('7:30 h'); expect(h).not.toContain('Puls im Schlaf');
  });
  it('maskiert Eigenes, sagt „keine Diagnose“, lädt nichts nach', () => { expect(h).toContain('müde &lt;b&gt;'); expect(h).toContain('keine Diagnose'); expect(h).not.toMatch(/undefined|NaN|null|\[object|<script|https?:/); expect(h).toContain('vor 12 Wochen'); });
  it('ohne Daten leer, Zukunft ist kein Beginn', () => { const e = doctorData({ rows: [] }, { today: T, since: '2027-05-01' }); expect(e).toMatchObject({ empty: true, since: null, answered: 0 }); expect(doctorHtml(e)).not.toMatch(/undefined|NaN/); });
});

describe('Nachtpuls aus der Pulsreihe', () => {
  const a = at(T, '00:00'), v = (n, hr) => [...Array(n).keys()].map((i) => [a + i * 120000, hr]), d = { sleep_start: Date.parse(T + 'T00:00:00Z'), sleep_end: Date.parse(T + 'T06:00:00Z') };
  it('Mittel zwischen Einschlafen und Aufwachen', () => { expect(nightPulse(d, [...v(181, 58), [a + 7 * 3600000, 150]])).toBe(58); });
  it('zu lückenhaft, ohne Schlafzeiten oder ohne Reihe: unbekannt', () => { expect(nightPulse(d, v(90, 58))).toBeNull(); expect(nightPulse({}, v(181, 58))).toBeNull(); expect(nightPulse(d, null)).toBeNull(); expect(nightPulse(d, v(181, null))).toBeNull(); });
});
