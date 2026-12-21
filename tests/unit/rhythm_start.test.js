// Rhythmusprüfung und fester Start – nur erfundene Zahlen.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { rhythmCheck, RHYTHM_MSG, findRuns, findPauses } from '../../docs/analysis/rhythm.js';
import { parseRecordingZip } from '../../docs/analysis/parse.js';
import { analyseRecording, restPulseMsg } from '../../docs/analysis/auswertung.js';
import { buildReport } from '../../docs/report.js';
import { resultHtml } from '../../docs/views.js';
import { refUsable, recentValues, dayHintFor, verlaufCsv } from '../../docs/history.js';
import { hrvStart, setCompareFrom } from '../../docs/start.js';
import { compareStart, weekSeries } from '../../docs/weekly.js';
import { addDays } from '../../docs/survey.js';
import { normalize, FIELDS } from '../../docs/prefs.js';
import { walkTrendCharts, trendChart, setStartMark } from '../../docs/charts.js';
import { LiveCalc } from '../../docs/live.js';
import { dfaAlpha1, detrendRr } from '../../docs/analysis/hrv.js';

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
    expect(verlaufCsv([row]).split('\n')[0]).toMatch(/,rhythmus_unregelmaessig,pausen,laengste_pause_s,schnelle_serien$/);
    const meta = { id: 'x', started: '2027-01-20T07:00:00Z', protocol: 'ruhe', duration: 300 };
    const h = resultHtml({ a, meta, rows: [row] });
    expect(h.split('auffällig unregelmäßig. RMSSD')).toHaveLength(2); expect(h).toContain('nicht deutbar: Folge unregelmäßig'); expect(h).not.toContain('19 von 20');
    expect(buildReport(a, [row], meta)).toContain('Herzschlagfolge');
    expect(analyseRecording({ ...bad, meta: { ...bad.meta, protocol: 'uebung' } }, { timeZone: 'Europe/Berlin' }).row.rhythmus_unregelmaessig).toBeNull();
  });
});

describe('Serien und Pausen', () => {
  const base = (n, v = 900) => Array.from({ length: n }, () => v + 20 * (u() - 0.5));
  it('plötzliche Folge schneller Schläge wird gefunden; Aufstehen, Extraschlag und doppelt erkannte Schläge nicht', () => {
    expect(findRuns([...base(40), ...base(8, 400), 1200, ...base(40)])).toMatchObject([{ i: 40, n: 8 }]);
    expect(findRuns([...base(40), ...Array.from({ length: 12 }, (_, k) => 900 - 30 * k), ...base(30, 560), ...base(20)])).toEqual([]);
    expect(findRuns([...base(40), 600, 1200, ...base(40)])).toEqual([]);
    expect(findRuns([...base(40), 320, 580, 330, 570, 320, 580, ...base(40)])).toEqual([]);
  });
  const fs130 = 130;
  /** EKG mit einem Zacken je Schlag; miss: Schläge, die nur im EKG stehen */
  const ecg = (beats, end) => { const x = new Float64Array(Math.round(end * fs130)); for (let i = 0; i < x.length; i++) x[i] = 20 * (u() - 0.5) + 60 * Math.sin(i / 200); for (const b of beats) { const k = Math.round(b * fs130); [-2, -1, 0, 1, 2].forEach((d, j) => { if (k + d >= 0 && k + d < x.length) x[k + d] += [200, 600, 1000, 500, -200][j]; }); } return { x, pos: Float64Array.from(x, (_, i) => i / fs130) }; };
  const rrOf = (b) => ({ t_ms: b.slice(1).map((v) => v * 1000), rr_ms: b.slice(1).map((v, i) => (v - b[i]) * 1000) });
  it('Pause nur, wenn im EKG kein Schlag dazwischen liegt; Lücke oder fehlendes EKG bleibt offen', () => {
    const real = [...Array.from({ length: 20 }, (_, i) => 1 + i * 0.9), ...Array.from({ length: 20 }, (_, i) => 20.5 + i * 0.9)], S = ecg(real, 40);
    expect(findPauses(rrOf(real), S.x, S.pos, fs130)).toMatchObject([{ i: 19, state: 'pause' }]);
    const all = Array.from({ length: 40 }, (_, i) => 1 + i * 1.05), F2 = ecg(all, 45), strap = all.filter((_, i) => i !== 15);
    expect(findPauses(rrOf(strap), F2.x, F2.pos, fs130)).toMatchObject([{ state: 'uebersehen' }]);
    const cut = [...S.x.keys()].filter((i) => S.pos[i] < 18.8 || S.pos[i] > 19.6);
    expect(findPauses(rrOf(real), cut.map((i) => S.x[i]), cut.map((i) => S.pos[i]), fs130)).toMatchObject([{ state: 'offen' }]);
    expect(findPauses(rrOf(real), [], [], fs130)).toMatchObject([{ state: 'offen' }]);
    expect(findPauses(rrOf(Array.from({ length: 30 }, (_, i) => i * 2.1)), [], [], fs130)).toEqual([]); // langsamer Puls ist keine Pause
  });
  it('in der Auswertung: Zeitpunkt und Dauer, kein Erkennungsfehler, Hinweis auf 3 s; Ruhepuls auffällig', async () => {
    const rec = await parseRecordingZip(fs.readFileSync('tests/fixtures/synthetic/synth_01_ruhe_normal.zip')), i = 200, add = 2.3;
    const at = rec.rr.t_ms[i] / 1000 - 0.35, k = rec.ecg.time_s.findIndex((t) => t >= at), n = Math.round(add * 130), v0 = rec.ecg.ecg_uV[k];
    const ins = Array.from({ length: n }, () => v0 + 10 * (u() - 0.5)), time = rec.ecg.time_s;
    const e2 = { ...rec.ecg, ecg_uV: Float64Array.from([...rec.ecg.ecg_uV.slice(0, k), ...ins, ...rec.ecg.ecg_uV.slice(k)]), time_s: Float64Array.from({ length: time.length + n }, (_, j) => time[0] + j / 130) };
    const rr = { ...rec.rr, rr_ms: Float64Array.from(rec.rr.rr_ms, (v, j) => (j === i ? v + add * 1000 : v)), t_ms: Float64Array.from(rec.rr.t_ms, (v, j) => (j >= i ? v + add * 1000 : v)), arrival_ms: rec.rr.arrival_ms && Float64Array.from(rec.rr.arrival_ms, (v, j) => (j >= i ? v + add * 1000 : v)) };
    const a = analyseRecording({ ...rec, rr, ecg: e2 }, { timeZone: 'Europe/Berlin' });
    expect(a.row.pausen).toBe(1); expect(a.row.laengste_pause_s).toBeGreaterThan(3); expect(a.row.messfehler).toBe(0);
    expect(a.msgs[0]).toMatch(/^Eine Pause im Herzschlag, 3,\d s bei \d:\d\d\..*ab 3 s bitte ärztlich/); expect(a.msgs.join(' ')).not.toContain('Lücke im Pulssignal');
    const a0 = analyseRecording(rec, { timeZone: 'Europe/Berlin' }); expect(a0.row).toMatchObject({ pausen: 0, laengste_pause_s: null, schnelle_serien: 0 });
    expect(restPulseMsg(104, 'liegend', 'ruhe')).toContain('ungewöhnlich hoch'); expect(restPulseMsg(41, 'sitzend', 'ruhe')).toContain('Betablockern');
    for (const x of [[100, 'liegend', 'ruhe'], [45, 'liegend', 'ruhe'], [110, 'stehend', 'ruhe'], [110, 'sitzend', 'uebung']]) expect(restPulseMsg(...x)).toBeNull();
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

describe('Weitere mittlere Befunde', () => {
  it('α1 live: dieselbe trendbereinigte Rechnung wie im Bericht', () => {
    const rr = Array.from({ length: 220 }, (_, i) => 700 - 0.6 * i + 12 * Math.sin(i / 3) + 10 * (u() - 0.5)), c = new LiveCalc({ rmssd: false, alpha: true });
    const ev = c.feed(rr).filter((e) => e.type === 'alpha')[0], w = []; let t = 0; for (const v of rr) { t += v / 1000; if (t <= 120) w.push(v); }
    expect(ev.value).toBeCloseTo(dfaAlpha1(detrendRr(w)), 6); expect(ev.value).toBeLessThan(dfaAlpha1(Float64Array.from(w)));
  });
  it('Spaziergänge: Gehdauer als Verlauf, Erholung nur aus derselben Haltung', () => {
    const w = (i, h, e) => ({ id: 'w' + i, time: i * 864e5, datum: '2027-01-0' + i, uhrzeit: '10:00', rohdaten: 1, gehen_dauer_s: 600 + 60 * i, gehen_puls_gleichmaessig: 100, erholung_60s: e, erholung_haltung: h });
    const h = walkTrendCharts([w(1, 'sitzend', 33), w(2, null, 21), w(3, 'stehend', 22)]);
    expect(h).toContain('Gehdauer'); expect(h).toContain('Erholung in 1 min, stehend'); expect(h).toContain('10:00: 21'); expect(h).not.toContain('10:00: 33');
  });
  it('„Neuer Start“ steht als Linie in der Grafik, nur im gezeigten Zeitraum', () => {
    const c = () => trendChart({ title: 'x', points: [1, 5, 9].map((d) => ({ time: Date.parse(addDays(M0, d)), v: d })), t0: Date.parse(M0), t1: Date.parse(addDays(M0, 10)) });
    setStartMark(addDays(M0, 4)); expect(c()).toContain('neuer Start'); setStartMark(addDays(M0, 40)); expect(c()).not.toContain('neuer Start'); setStartMark(null); expect(c()).not.toContain('neuer Start');
  });
});
