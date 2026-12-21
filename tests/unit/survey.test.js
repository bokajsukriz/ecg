// Abendabfrage, Wochenvergleich, Trend, Wochenfragebogen und Belastungsereignisse – nur erfundene Werte.
import { describe, it, expect } from 'vitest';
import { addDays, mondayOf, weekLabel, qRow, qAnswered, weeksOf, eventsOf, W_ITEMS, W_FIELDS, wText, parseW } from '../../docs/survey.js';
import { weekStats, weekSeries, lastWeek, compareWeeks, trendWeeks, limitFor, surveyChanges, evalEvents, eventSummary, WEEK_TEXT } from '../../docs/weekly.js';
import { buildRows, meanDays, verlaufCsv, EXPORT_COLS } from '../../docs/history.js';
import { summariesCsv, summaryMarkdown, eventsCsv, weeksCsv } from '../../docs/backup.js';
import { parseSummaries } from '../../docs/importer.js';
import { weeklyHtml } from '../../docs/surveyview.js';

const M0 = '2027-01-04'; // Montag
const day = (i, v = {}) => ({ kind: 'day', id: 'd' + i, datum: addDays(M0, i), time: Date.parse(addDays(M0, i) + 'T12:00:00'), uhrzeit: '12:00', protocol: 'tag', rohdaten: 0, ...v });
/** Wochen mit festen Mitteln; jit verteilt die Tage symmetrisch um das Mittel */
const weeks = (vals, { jit = 0.5, days = 7, more = () => ({}) } = {}) => vals.flatMap((v, w) => (v == null ? [] : Array.from({ length: days }, (_, i) => day(w * 7 + i, { erschoepfung: v + jit * ((i % 3) - 1), denkprobleme: v + jit * ((i % 3) - 1), schritte: 4000, ...more(w, i) }))));
const mon = (w) => addDays(M0, 7 * w);
const cmp = (rows, w) => compareWeeks(weekSeries(rows, mon(w + 1)), mon(w));

describe('Kalender', () => {
  it('Montag, Wochenlabel und Verschieben über Monats-, Jahres- und Zeitumstellungsgrenzen', () => {
    expect(mondayOf('2027-01-10')).toBe('2027-01-04'); expect(mondayOf('2027-01-04')).toBe('2027-01-04');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01'); expect(addDays('2027-03-27', 2)).toBe('2027-03-29');
    expect(weekLabel('2026-12-28')).toBe('28.12.–03.01.');
  });
  it('eine Woche ist erst ab Montag abgeschlossen, am Sonntag nur mit ausgefüllter Abendabfrage', () => {
    expect(lastWeek([], '2027-01-13')).toBe('2027-01-04'); expect(lastWeek([], '2027-01-10')).toBe('2026-12-28');
    expect(lastWeek([day(6, { erschoepfung: 0 })], '2027-01-10')).toBe('2027-01-04');
  });
});

describe('Mittel „letzte 7 Tage“ und „7 Tage davor“', () => {
  const rows = Array.from({ length: 14 }, (_, i) => day(i, { schritte: i < 7 ? 2000 : 6000 }));
  it('überlappen nie (früher war „davor“ das Mittel aller 14 Tage)', () => {
    expect(meanDays(rows, 'schritte', addDays(M0, 13))).toEqual({ v: 6000, n: 7 });
    expect(meanDays(rows, 'schritte', addDays(M0, 6))).toEqual({ v: 2000, n: 7 });
    expect(meanDays(rows, 'schritte', addDays(M0, -1))).toEqual({ v: null, n: 0 });
  });
  it('steht mit der Zahl der Tage in der Zusammenfassung, auch vormittags vor 12 Uhr', () => {
    const md = summaryMarkdown(rows, [], Date.parse(addDays(M0, 13) + 'T09:00:00'));
    expect(md).toMatch(/\| Schritte \(Garmin\) \| 6\.?000 \(7\) \| 2\.?000 \(7\) \|/);
  });
  it('ein Wert je Tag, Tagebuch vor den Angaben zu einer Messung', () => {
    expect(meanDays([{ kind: 'rec', datum: M0, befinden: 9 }, day(0, { befinden: 3 }), { kind: 'rec', datum: M0, befinden: 9 }], 'befinden', M0)).toEqual({ v: 3, n: 1 });
  });
});

describe('Woche gegen Vorwoche', () => {
  it('anfangs erst ab 2 Punkten; 0 ist ein Wert, fehlend nicht', () => {
    expect(cmp(weeks([5, 3.5]), 1).code).toBe('gleich');
    const c = cmp(weeks([5, 3]), 1);
    expect(c).toMatchObject({ code: 'besser', load: 'gleich', text: WEEK_TEXT.besser.gleich });
    expect(cmp(weeks([3, 5]), 1).code).toBe('schlechter');
    expect(weekStats([day(0, { erschoepfung: 0 }), day(1, { erschoepfung: null })], M0).q.erschoepfung).toMatchObject({ n: 1, mean: 0 });
  });
  it('unter 5 Tagen kein Urteil', () => {
    expect(cmp(weeks([5, 2], { days: 4 }), 1)).toMatchObject({ code: 'wenig', text: WEEK_TEXT.wenig });
    expect(cmp(weeks([5, null, 2]), 2).code).toBe('wenig'); // Lücke: nicht mit der vorletzten Woche vergleichen
  });
  it('Belastung ändert den Text: weniger Schritte, mehr Schritte, unbekannt', () => {
    const st = (n) => ({ more: (w) => ({ schritte: w ? n : 4000 }) });
    expect(cmp(weeks([5, 3], st(2500)), 1).text).toBe(WEEK_TEXT.besser.weniger);
    expect(cmp(weeks([5, 3], st(6000)), 1).text).toBe(WEEK_TEXT.besser.mehr);
    expect(cmp(weeks([5, 3], st(null)), 1).text).toBe(WEEK_TEXT.besser.null);
    expect(cmp(weeks([3, 5], st(6000)), 1).text).toBe(WEEK_TEXT.schlechter.mehr);
  });
  it('nach 4 Wochen gilt die eigene Schwankung, nie unter 1 Punkt', () => {
    const s = weekSeries(weeks([5, 5, 5, 5, 5], { jit: 0.1 }), mon(5));
    expect(limitFor('erschoepfung', 7, 7, s.slice(0, 3))).toEqual({ limit: 2, own: false });
    expect(limitFor('erschoepfung', 7, 7, s.slice(0, 4))).toEqual({ limit: 1, own: true });
    const w = weekSeries(weeks([5, 5, 5, 5], { jit: 2 }), mon(4)), sd = Math.sqrt(5 * 4 / 6 - 4 / 42); // −2,0,2,−2,0,2,−2
    expect(limitFor('erschoepfung', 7, 7, w).limit).toBeCloseTo(2 * sd * Math.sqrt(2 / 7) * 1.4, 1);
  });
  it('mehr schlechte Tage mit nur einer Antwort: „Denkprobleme“ zählt nicht als besser', () => {
    const rows = weeks([5, 5], { more: (w, i) => (w === 1 ? (i < 2 ? { schlechter_tag: 1, denkprobleme: null } : { denkprobleme: 1 }) : {}) });
    const c = cmp(rows, 1);
    expect(c.code).toBe('gleich'); expect(c.notes).toContain(WEEK_TEXT.kurz);
  });
  it('gegenläufige Hauptwerte und Infekt werden benannt', () => {
    const c = cmp(weeks([5, 3], { more: (w, i) => (w ? { denkprobleme: 8, infekt: i === 0 ? 1 : 0 } : {}) }), 1);
    expect(c.code).toBe('gemischt'); expect(c.notes).toContain(WEEK_TEXT.infekt);
  });
});

describe('Trend über 6 Wochen', () => {
  const tr = (rows, w) => trendWeeks(weekSeries(rows, mon(w + 1)), mon(w));
  it('erst ab 5 gültigen Wochen, dann nur bei klarer Änderung ab 1 Punkt', () => {
    expect(tr(weeks([6, 5, 4, 3]), 3).code).toBe('wenig');
    const t = tr(weeks([6, 5.6, 5.3, 4.8, 4.4, 4]), 5);
    expect(t.code).toBe('besser'); expect(t.text).toContain('Erschöpfung −2,0 Punkte'); expect(t.text).toContain('1 von 20');
    expect(tr(weeks([5, 5.1, 4.9, 4.8, 4.9, 4.7]), 5).code).toBe('gleich');
    expect(tr(weeks([6, 3, 6, 3, 6, 3]), 5).code).toBe('gleich'); // große Schwankung ist kein Trend
    expect(tr(weeks([4, 4.4, 4.8, 5.3, 5.6, 6]), 5).code).toBe('schlechter');
  });
  it('weniger Schritte im selben Zeitraum: keine Aussage über Verträglichkeit; eine fehlende Woche ist erlaubt', () => {
    const t = tr(weeks([6, 5.6, null, 4.8, 4.4, 4], { more: (w) => ({ schritte: 6000 - 700 * w }) }), 5);
    expect(t.code).toBe('besser'); expect(t.text).toContain('auch weniger gemacht');
  });
});

describe('Wochenfragebogen', () => {
  const wk = (w, v) => ({ kind: 'week', entry_id: 'week-' + mon(w), week_start: mon(w), datetime: mon(w) + 'T12:00:00Z', ...Object.fromEntries(W_FIELDS.map((f) => [f, 2])), ...v });
  it('Änderung erst, wenn sie zwei Wochen hintereinander besteht; „nicht vorgekommen“ ist nicht 0', () => {
    expect(surveyChanges([wk(0), wk(1, { w_talk: 3 })])).toEqual([]);
    expect(surveyChanges([wk(0), wk(1, { w_talk: 3 }), wk(2, { w_talk: 4 })])).toEqual([{ f: 'w_talk', label: 'Gespräch am Stück', dir: 'mehr', from: '10–20 min', to: 'über 40 min' }]);
    expect(surveyChanges([wk(0), wk(1, { w_talk: 3 }), wk(2)])).toEqual([]);
    expect(surveyChanges([wk(0), wk(1, { w_talk: 'na' }), wk(2, { w_talk: 0 })])).toEqual([]);
    expect(surveyChanges([wk(0), wk(2, { w_talk: 4 }), wk(3, { w_talk: 4 })])).toEqual([]); // Woche fehlt
    expect(wText(W_ITEMS[0], 'na')).toBe('nicht vorgekommen'); expect(parseW('na')).toBe('na'); expect(parseW('')).toBeNull(); expect(parseW('0')).toBe(0);
  });
  it('reicht von „kurze Gespräche gehen nicht“ bis „voller Arbeitstag“', () => {
    expect(W_ITEMS[0].levels[0]).toBe('unter 5 min'); expect(W_ITEMS.find((w) => w.f === 'w_work').levels.at(-1)).toBe('voller Arbeitstag');
  });
});

describe('Belastungsereignisse', () => {
  const ev = (i, v = {}) => ({ kind: 'event', entry_id: 'e' + i, datetime: `${addDays(M0, i)}T10:00:00Z`, ev_duration_min: 60, ev_types: 'geistig', ev_strength: 2, ev_worse: 'nein', ...v });
  const after = (i, h) => new Date(Date.parse(`${addDays(M0, i)}T11:00:00Z`) + h * 3600000).toISOString();
  it('Beginn ab Ende der Belastung und Dauer bis „wieder wie vorher“', () => {
    const e = [ev(0, { ev_worse: 'ja', ev_worse_at: after(0, -0.5), ev_recovered_at: after(0, 5.5) }), ev(5, { ev_worse: 'ja', ev_worse_at: after(5, 6) }), ev(10, { ev_worse: 'ja', ev_worse_at: after(10, 24) }), ev(15), ev(20, { ev_worse: 'offen' })];
    const r = evalEvents(e, []);
    expect(r.map((x) => x.onset)).toEqual(['sofort', 'spaeter', 'verzoegert', 'keine', null]);
    expect(r[0].recovery_h).toBe(6); expect(r.map((x) => x.usable)).toEqual([true, true, true, true, false]);
  });
  it('Überlappung innerhalb von 3 Tagen und Infekt schließen aus; leichte Belastungen stören nicht', () => {
    expect(evalEvents([ev(0), ev(2)], []).map((x) => x.usable)).toEqual([false, false]);
    expect(evalEvents([ev(0), ev(3)], []).map((x) => x.usable)).toEqual([true, true]);
    expect(evalEvents([ev(0), ev(2, { ev_strength: 1 })], []).map((x) => x.usable)).toEqual([true, false]);
    expect(evalEvents([ev(0)], [day(3, { infekt: 1 })])[0].why).toMatch(/Infekt/);
  });
  it('unter 8 keine Aussage und nie eine Aufforderung; ab 8 vorläufig', () => {
    const few = eventSummary(evalEvents([ev(0), ev(5)], []));
    expect(few.text).toContain('noch nicht beurteilbar'); expect(few.text).toContain('mach dafür nichts extra');
    const many = eventSummary(evalEvents(Array.from({ length: 8 }, (_, i) => ev(5 * i, { ev_worse: 'ja', ev_worse_at: after(5 * i, 0.5), ev_recovered_at: after(5 * i, 10.5) })), []));
    expect(many.text).toMatch(/^Vorläufig: 8 .*8-mal währenddessen/); expect(many.text).toContain('10 Stunden');
  });
});

describe('Speichern, Backup und Export', () => {
  const entries = [
    { entry_id: 'day-1', kind: 'day', datetime: '2027-01-04T11:00:00.000Z', q_fatigue: 0, q_cognition: 7, q_crash: 0, q_infection: 1, q_load: 'mehr', q_short: null, q_time: '2027-01-04T18:02:00.000Z', steps: 4000 },
    { entry_id: 'event-1', kind: 'event', datetime: '2027-01-04T09:00:00.000Z', ev_duration_min: 25, ev_types: 'geistig; emotional', ev_strength: 3, ev_worse: 'ja', ev_worse_at: '2027-01-04T10:00:00.000Z', ev_recovered_at: null, note: 'Termin, lang' },
    { entry_id: 'week-2027-01-04', kind: 'week', datetime: '2027-01-04T11:00:00.000Z', week_start: '2027-01-04', answered_at: '2027-01-10T18:00:00.000Z', w_talk: 0, w_focus: 'na', w_work: 6 },
  ];
  it('Rundreise über summaries.csv erhält 0, „nicht vorgekommen“, leer und die Art des Eintrags', () => {
    const back = parseSummaries(new TextEncoder().encode(summariesCsv(entries)));
    expect(back.map((e) => e.kind)).toEqual(['day', 'event', 'week']);
    entries.forEach((e, i) => expect(back[i]).toMatchObject(e));
    expect(back[0].q_dizziness).toBeNull(); expect(back[2].w_house).toBeNull();
  });
  it('Ereignisse und Fragebogen sind keine Verlaufszeilen; Abendabfrage steht in verlauf.csv', () => {
    const rows = buildRows([], [], entries);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ erschoepfung: 0, denkprobleme: 7, schwindel: null, infekt: 1, belastung_gefuehl: 'mehr' });
    const [head, line] = verlaufCsv(rows).trim().split('\n').map((l) => l.split(','));
    expect(head).toEqual(EXPORT_COLS); expect(line[head.indexOf('erschoepfung')]).toBe('0'); expect(line[head.indexOf('schwindel')]).toBe('');
    expect(eventsOf(entries)).toHaveLength(1); expect(weeksOf(entries)).toHaveLength(1);
    expect(eventsCsv(entries)).toContain('"Termin, lang"'); expect(weeksCsv(entries)).toContain('2027-01-04,2027-01-10T18:00:00.000Z,0,na');
  });
  it('qAnswered: nur „schlechter Tag“ ohne Antwort zählt nicht', () => {
    expect(qAnswered({ q_short: 1 })).toBe(false); expect(qAnswered({ q_fatigue: 0 })).toBe(true); expect(qAnswered(null)).toBe(false);
    expect(qRow({}).erschoepfung).toBeNull();
  });
  it('Zusammenfassung und Verlauf zeigen Woche, Fragebogen und Belastungen; Notizen werden maskiert', () => {
    const rows = [...weeks([5, 3])], md = summaryMarkdown(rows, [], Date.parse(mon(2) + 'T09:00:00'), entries);
    expect(md).toContain('## Woche für Woche'); expect(md).toContain('| 11.01.–17.01. | 2,9 (7)'); expect(md).toContain('voller Arbeitstag'); expect(md).toContain('## Belastungsereignisse');
    const h = weeklyHtml(rows, weeksOf(entries), eventsOf([{ ...entries[1], note: '<b>x</b>' }]), mon(2));
    expect(h).toContain('Weniger Beschwerden als in der Vorwoche'); expect(h).not.toContain('<b>x</b>'); expect(h).not.toMatch(/style=/);
    expect(weeklyHtml([], [], [], mon(2))).toBe('');
  });
});
