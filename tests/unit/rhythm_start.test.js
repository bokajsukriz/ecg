// Rhythmusprüfung und fester Start – nur erfundene Zahlen.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { rhythmCheck, RHYTHM_MSG } from '../../docs/analysis/rhythm.js';
import { parseRecordingZip } from '../../docs/analysis/parse.js';
import { analyseRecording } from '../../docs/analysis/auswertung.js';
import { buildReport } from '../../docs/report.js';
import { resultHtml } from '../../docs/views.js';
import { refUsable, recentValues, dayHintFor, verlaufCsv } from '../../docs/history.js';
import { hrvStart, setCompareFrom } from '../../docs/start.js';
import { compareStart, weekSeries } from '../../docs/weekly.js';
import { addDays } from '../../docs/survey.js';
import { normalize, FIELDS } from '../../docs/prefs.js';

let s = 5; const u = () => (s = (s * 48271) % 2147483647) / 2147483647;
const chaos = (n) => Array.from({ length: n }, () => 500 + 700 * u());

describe('Rhythmusprüfung', () => {
  it('ungeordnete Folge und jeder zweite Schlag ein Extraschlag: auffällig', () => {
    expect(rhythmCheck(chaos(400)).irregular).toBe(true);
    expect(rhythmCheck(Array.from({ length: 300 }, (_, i) => (i % 2 ? 600 : 1200))).irregular).toBe(true);
  });
  it('gleichmäßig, starke ruhige Atemschwankung, einzelne Extraschläge, zu kurz: nicht auffällig', () => {
    expect(rhythmCheck(Array.from({ length: 300 }, () => 900 + 20 * u())).irregular).toBe(false);
    const rsa = Array.from({ length: 300 }, (_, i) => 1000 + 220 * Math.sin((2 * Math.PI * i) / 7));
    const r = rhythmCheck(rsa); expect(r.jumps).toBeGreaterThan(0.45); expect(r.irregular).toBe(false);
    expect(rhythmCheck(Array.from({ length: 300 }, (_, i) => (i % 15 === 0 ? 600 : i % 15 === 1 ? 1200 : 900))).irregular).toBe(false);
    expect(rhythmCheck(chaos(99))).toBeNull();
  });
  it('in der Auswertung: Hinweis zuerst, kein Vergleich, zählt nirgends; Atemübung ausgenommen', async () => {
    const rec = await parseRecordingZip(fs.readFileSync('tests/fixtures/synthetic/synth_01_ruhe_normal.zip'));
    expect(analyseRecording(rec, { timeZone: 'Europe/Berlin' }).row.rhythmus_unregelmaessig).toBe(0);
    const n = rec.rr.rr_ms.length; let t = 0;
    const rr = Float64Array.from(chaos(n)), tm = Float64Array.from(rr, (v) => (t += v));
    const bad = { ...rec, rr: { ...rec.rr, rr_ms: rr, t_ms: tm } };
    const a = { ...analyseRecording(bad, { timeZone: 'Europe/Berlin' }), id: 'x' };
    expect(a.row.rhythmus_unregelmaessig).toBe(1); expect(a.msgs[0]).toBe(RHYTHM_MSG); expect(a.msgs.join(' ')).not.toMatch(/gesunder Erwachsener/);
    const row = { ...a.row, id: 'x', kind: 'rec', protocol: 'ruhe', time: Date.parse('2027-01-20T07:00:00Z'), qualitaet_unsicher: 0 };
    expect(refUsable(row)).toBe(false); expect(dayHintFor([row], row)).toMatchObject({ unsure: true });
    expect(recentValues([row], { ...row, id: 'y', time: row.time + 1e8 }, 'rmssd')).toEqual([]);
    expect(verlaufCsv([row]).split('\n')[0]).toMatch(/,rhythmus_unregelmaessig$/);
    const meta = { id: 'x', started: '2027-01-20T07:00:00Z', protocol: 'ruhe', duration: 300 };
    const h = resultHtml({ a, meta, rows: [row] });
    expect(h.split('auffällig unregelmäßig. RMSSD')).toHaveLength(2); expect(h).toContain('nicht deutbar: Folge unregelmäßig'); expect(h).not.toContain('19 von 20');
    expect(buildReport(a, [row], meta)).toContain('Herzschlagfolge');
    expect(analyseRecording({ ...bad, meta: { ...bad.meta, protocol: 'uebung' } }, { timeZone: 'Europe/Berlin' }).row.rhythmus_unregelmaessig).toBeNull();
  });
});

const M0 = '2027-01-04';
const rest = (i, ln, puls, x = {}) => ({ id: 'r' + i, kind: 'rec', rohdaten: 1, protocol: 'ruhe', modus: 'morgen', lage: 'liegend', kontext: 'morgens', datum: addDays(M0, i), time: Date.parse(addDays(M0, i) + 'T07:00:00Z'), ln_rmssd: ln, rmssd: Math.exp(ln), puls, ...x });
const wob = (i) => (i % 3) - 1;

describe('Fester Start: Puls und RMSSD', () => {
  const rows = (d, dp, n = 80) => Array.from({ length: n }, (_, i) => rest(i, 3.5 + 0.1 * wob(i) + (i >= 40 ? d : 0), 62 + 2 * wob(i) + (i >= 40 ? dp : 0)));
  const last = (r) => r[r.length - 1];
  it('erst nach 10 Tagen im Start und 4 weiteren Wochen; die Zeiträume überlappen nie', () => {
    const r = rows(0, 0);
    expect(hrvStart(r.slice(0, 6), r[5]).text).toContain('bisher 6');
    expect(hrvStart(r.slice(0, 50), r[49])).toMatchObject({ code: 'offen' });
    const ok = hrvStart(r.slice(0, 56), r[55]);
    expect(ok.code).toBe('gleich'); expect(ok.start.at(-1).datum < ok.recent[0].datum).toBe(true); expect(ok.start).toHaveLength(28);
  });
  it('meldet neutral „höher“ oder „niedriger“, erst ab 20 % bzw. 3/min', () => {
    const a = rows(0.4, -6), h = hrvStart(a, last(a));
    expect(h.code).toBe('anders'); expect(h.text).toContain('Puls niedriger und RMSSD höher'); expect(h.note).toContain('beweist weder Erholung noch Verschlechterung');
    const b = rows(0.15, -2); expect(hrvStart(b, last(b)).code).toBe('gleich');
  });
  it('langsame Verschlechterung verschwindet nicht; der Start bleibt stehen', () => {
    const r = Array.from({ length: 200 }, (_, i) => rest(i, 3.7 - 0.003 * i + 0.1 * wob(i), 60 + 0.04 * i + wob(i))), h = hrvStart(r, last(r));
    expect(h.start[0].datum).toBe(M0); expect(h.rmssd.state).toBe('niedriger'); expect(h.puls.state).toBe('höher');
  });
  it('nur gleiche Lage und deutbare Messungen; „Neuer Start ab“ verschiebt den Start', () => {
    const r = [...rows(0, 0), ...Array.from({ length: 30 }, (_, i) => rest(i, 2, 90, { id: 's' + i, lage: 'sitzend' })), rest(3, 6, 60, { id: 'z', time: 1, rhythmus_unregelmaessig: 1 })];
    expect(hrvStart(r, rows(0, 0)[79]).puls.from).toBeCloseTo(62, 0);
    setCompareFrom(addDays(M0, 20)); const h = hrvStart(rows(0, 0), last(rows(0, 0))); setCompareFrom(null);
    expect(h.start[0].datum).toBe(addDays(M0, 20));
  });
  it('Einstellung nimmt nur ein gültiges Datum', () => {
    const f = FIELDS.find((x) => x.path === 'compare.start_date');
    expect(normalize(f, '2027-02-03')).toBe('2027-02-03'); expect(normalize(f, '3.2.2027')).toBeNull(); expect(normalize(f, '2027-13-40')).toBeNull(); expect(normalize(f, '')).toBeNull();
  });
});

describe('Fester Start: Beschwerden', () => {
  const diary = (vals, x = () => ({})) => vals.flatMap((v, w) => (v == null ? [] : Array.from({ length: 7 }, (_, i) => ({ kind: 'day', datum: addDays(M0, 7 * w + i), erschoepfung: v + 0.5 * wob(i), denkprobleme: v + 0.5 * wob(i), schritte: 4000, ...x(w) }))));
  const run = (vals, x, from) => compareStart(weekSeries(diary(vals, x), addDays(M0, 7 * vals.length), Infinity), addDays(M0, 7 * (vals.length - 1)), from);
  it('braucht 4 Startwochen und danach 3 ausgefüllte', () => {
    expect(run([6, 6, 6]).text).toContain('bisher 3'); expect(run([6, 6, 6, 6, 4]).text).toContain('Dein Start steht fest (04.01.–31.01.)'); expect(run([6, 6, 6, 6, 4, 4]).code).toBe('offen');
    expect(run([6, 6, 6, 6, 4, 4, 4]).code).toBe('besser');
  });
  it('kleine Änderung ist keine; Richtung und Belastung werden benannt', () => {
    expect(run([6, 5.8, 6.1, 6, 5.5, 5.4, 5.6, 5.5]).code).toBe('gleich');
    expect(run([4, 4.2, 4, 4, 6, 6, 6.2, 6]).text).toContain('Mehr Beschwerden als am Start');
    expect(run([6, 6, 6, 6, 4, 4, 4, 4], (w) => ({ schritte: w < 4 ? 6000 : 2000 })).text).toContain('auch weniger gemacht');
  });
  it('eine alte Besserung bleibt sichtbar, auch nach über 60 Wochen; neuer Start zählt ab dem Datum', () => {
    const long = Array.from({ length: 70 }, (_, w) => (w < 4 ? 7 : 3)), r = run(long);
    expect(r.code).toBe('besser'); expect(r.items[0].from).toBeCloseTo(7, 0);
    expect(run(long, undefined, addDays(M0, 70)).code).toBe('gleich');
  });
});
