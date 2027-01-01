// Datei für die KI-Auswertung: nichts Persönliches ohne Wahl, Kennzahlen stimmen, Größe passt in einen Chat. Alle Werte erfunden.
import { it, expect } from 'vitest';
import fs from 'node:fs';
import { kiExport, spearman, detrend, KI_MAX } from '../../docs/kiexport.js';
import { buildRows } from '../../docs/history.js';
import { timeAt } from '../../docs/daycurve.js';
import { addDays, mondayOf } from '../../docs/survey.js';

const T = '2026-06-30', N = 200;
/** Erfundenes halbes Jahr. Eingebaut: 2 Tage nach viel Kopfarbeit ein Einbruch, in der Nacht davor niedrigere Nacht-HRV */
function make() {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, g = (m, d) => m + d * (rnd() + rnd() + rnd() - 1.5) * 1.4;
  const entries = [], watch = [], pulse = new Map(), segs = [], metas = [], analyses = [], phone = [];
  const crash = new Set(), heavy = new Set(); for (let i = 12; i < N - 6; i += 19) { heavy.add(i); for (let k = 2; k < 5; k++) crash.add(i + k); }
  for (let i = 0; i < N; i++) {
    const k = addDays(T, i - N + 1), at = (m) => new Date(timeAt(k, m)).toISOString(), c = crash.has(i), pre = heavy.has(i - 1), hv = heavy.has(i), fat = Math.round(Math.min(10, Math.max(0, g(c ? 8 : 4, 1))));
    entries.push({ entry_id: 'day-' + k, kind: 'day', datetime: at(1200), wellbeing_0_10: Math.round(Math.min(10, Math.max(0, g(c ? 2 : 6, 1)))), q_fatigue: fat, q_cognition: Math.max(0, fat - 1), q_dizziness: 2, q_headache: i % 4, q_crash: Number(c), q_dip: 0, q_wired: 0, q_infection: 0, q_load: hv ? 'mehr' : 'ueblich',
      activities: hv ? 'Arbeit:3; GEHEIM Anna:3' : c ? 'Hinlegen/Pause:1' : 'Haushalt:1; GEHEIM Anna:1', symptoms: i % 5 ? '' : 'Herzstolpern:1; GEHEIM Sym:2', steps: Math.round(g(c ? 1500 : 4000, 800)), garmin_night_hrv_ms: Math.round(g(c ? 30 : pre || crash.has(i + 1) ? 33 : 42, 3)), garmin_stress: Math.round(g(c ? 45 : 32, 5)), note: i % 9 ? '' : 'GEHEIM Notiz,\nmit "Zeichen"' });
    entries.push({ entry_id: 'act-' + i, kind: 'act', datetime: at(600), act_name: hv ? 'Arbeit' : 'GEHEIM Anna', act_min: hv ? 240 : 30, act_strength: hv ? 3 : 1, note: 'GEHEIM' });
    watch.push({ date: k, sleep_s: 3600 * g(c ? 8.5 : 7.5, 0.7), deep_s: 4000, rem_s: 5000, awake_s: 1200, sleep_hr: g(c ? 64 : 57, 2), rhr: g(c ? 62 : 56, 1.5), bb_max: g(c ? 40 : 70, 8), bb_min: 12, sleep_resp: 14.2, sleep_score: 70, spo2: 95, intensity_min: 5, sleep_start: Date.parse(addDays(k, -1) + 'T22:40:00Z'), sleep_end: Date.parse(k + 'T07:10:00Z'), activities: [{ id: 4711, type: 'GEHEIM', time: '15:12' }] });
    pulse.set(k, Array.from({ length: 720 }, (_, j) => [timeAt(k, j * 2), Math.round(j > 215 && j < 675 ? 74 + 6 * Math.sin(j / 40 + i) : 57)]));
    if (i > N - 60) { segs.push({ date: k, at: timeAt(addDays(k, 1), 300), seg: [[36000, Math.round(g(4000, 900)), 'com.geheim.app'], [79200, 1800, 'org.karte']] }); phone.push({ date: k, n: 2, on: 74, ref: 72, diff: g(2, 1) }); }
    if (i % 3 === 0) { metas.push({ id: 'GEHEIM-id-' + i, started: at(450), protocol: 'ruhe', mode: 'morgen', device: 'Polar GEHEIM', duration: 300, patch: { note: 'GEHEIM' } }); analyses.push({ id: 'GEHEIM-id-' + i, row: { lage: 'liegend', kontext: 'morgens', protokoll: 'ruhe', modus: 'morgen', dauer_s: 300, puls: g(60, 3), rmssd: g(c ? 24 : 34, 4), ln_rmssd: 3.5, strecke: 'GEHEIM Weg', notiz: 'GEHEIM' } }); }
    if (mondayOf(k) === k) entries.push({ entry_id: 'week-' + k, kind: 'week', week_start: k, w_talk: 2, w_focus: 1, w_walk: 'na' });
  }
  entries.push({ entry_id: 'ev', kind: 'event', datetime: new Date(timeAt(addDays(T, -20), 600)).toISOString(), ev_duration_min: 60, ev_types: 'geistig; GEHEIM', ev_strength: 3, ev_worse: 'ja', ev_worse_at: new Date(timeAt(addDays(T, -19), 600)).toISOString(), note: 'GEHEIM' });
  return { rows: buildRows(metas, analyses, entries), entries, watch, pulse, screen: { days: segs, apps: { 'com.geheim.app': 'Geheim, App' }, skip: {} }, phone };
}
const data = make(), run = (o) => kiExport(data, { today: T, ...o }), { text, days, tooBig } = run({});
if (process.env.KI_OUT) fs.writeFileSync(process.env.KI_OUT, run({ notes: false }).text);
/** Abschnitt → Zeilen als Objekte (ohne Anführungszeichen in den Daten) */
const table = (t, name) => { const [head, ...l] = t.split(`\n## ${name}`)[1].split('```csv\n')[1].split('\n```')[0].split('\n'), c = head.split(','); return l.map((x) => Object.fromEntries(x.split(',').map((v, i) => [c[i], v]))); };

it('ohne Wahl kein Datum, kein Freitext, keine selbst vergebenen Namen, Geräte, Kennungen oder Apps', () => {
  expect(text).not.toMatch(/geheim|Anna|4711|karte|20\d\d-|\d{9,}|undefined|null|\[object/i); expect(text).not.toContain('NaN');
  expect(text).toContain('Eigene Aktivität 1'); expect(text).toContain('Eigenes Symptom 1:2'); expect(text).toContain('Strecke 1'); expect(text).not.toMatch(/## T[78]/);
});
it('jede Wahl bringt nur das Genannte mit', () => {
  const n = run({ notes: true }).text, m = run({ names: true }).text, a = run({ apps: true }).text, d = run({ dates: true }).text;
  expect(n).toContain('"GEHEIM Notiz, / mit ""Zeichen"""'); expect(n).not.toMatch(/Anna|Geheim, App|20\d\d-/);
  expect(m).toContain('GEHEIM Anna:3'); expect(m).not.toMatch(/Notiz,|Geheim, App|20\d\d-/);
  expect(a).toContain('"Geheim, App"'); expect(a).not.toMatch(/Anna|GEHEIM|20\d\d-/);
  expect(d).toContain('2026-06-30,Di'); expect(d).not.toMatch(/geheim|Anna/i);
});
it('Tage, Wochentage und Lücken: heute ohne Tagessummen, alle Zeilen gleich lang', () => {
  const t = table(text, 'T1'); expect(t).toHaveLength(182); expect(days).toBe(182); expect(t.at(-1)).toMatchObject({ tag: '0', wochentag: 'Di', schritte: '', aktiv_punkte: '', stress: '' }); expect(t.at(-2)).toMatchObject({ tag: '-1', wochentag: 'Mo', eingeschlafen: '22:40', aufgewacht: '07:10' });
  for (const b of text.split('```csv\n').slice(1)) { const l = b.split('\n```')[0].split('\n').filter((x) => !x.includes('"')), n = l[0].split(',').length; for (const x of l) expect(x.split(',').length, x).toBe(n); }
});
it('Kennzahlen: von Hand nachgerechnet, der eingebaute Zusammenhang steht darin', () => {
  const t = table(text, 'T1').slice(0, -1), k1 = table(text, 'K1').find((x) => x.wert === 'schritte'), v = t.map((x) => +x.schritte);
  expect(+k1.mittel).toBeCloseTo(v.reduce((a, b) => a + b) / v.length, 0); expect(+k1.n).toBe(181);
  const k3 = table(text, 'K3').find((x) => x.wert === 'aktiv_punkte'), starts = t.map((x, i) => i).filter((i) => t[i].zustand === 'einbruch' && t[i - 1]?.zustand === 'normal');
  expect(k3.vor_2).toBe(`6 (${starts.length})`); expect(parseFloat(k3.vergleich)).toBeLessThan(2.5);
  const hrv = table(text, 'K3').find((x) => x.wert === 'nacht_hrv'); expect(parseFloat(hrv.vor_1)).toBeLessThan(parseFloat(hrv.vergleich) - 5);
  expect(parseFloat(hrv.vor_1)).toBeCloseTo(starts.reduce((a, i) => a + +t[i - 1].nacht_hrv, 0) / starts.length, 0);
});
it('Folgen: nach jedem Tag mit viel Kopfarbeit begann ein Einbruch, sonst selten; Unverändertes steht nur in K1', () => {
  const rowOf = (x) => text.split('\n').find((l) => l.startsWith(x)).match(/(\d+),(\d+),(\d+),(\d+)$/).slice(1).map(Number), a = rowOf('"Arbeit, schwer"');
  expect(a[0]).toBe(a[1]); expect(a[0]).toBeGreaterThan(7); expect(a[3]).toBe(2 * a[1]); // die beiden anderen Tage vor jedem Einbruch
  expect(text.split('## K1')[1].split('## K2')[0]).toMatch(/\nspo2,181,95,0/); expect(text.split('## K2')[1]).not.toContain('spo2');
});
it('Tage nur mit Uhr oder Bildschirmzeit sind dabei, auch ohne Tagebuch', () => {
  const e = kiExport({ rows: [], watch: data.watch.slice(-20), screen: data.screen }, { today: T, days: 30 }), t = table(e.text, 'T1'); expect(t).toHaveLength(30); expect(e.days).toBe(30); expect(t[3].zustand).toBe(''); expect(e.text).not.toMatch(/## K[237]/);
});
it('Hintergrund und Krankheitsbeginn: oben in der Datei, als Tagesnummer, mit Vergleich vorher und seitdem', () => {
  const o = { about: '# Erfundener Text,\n\nzweite Zeile', since: addDays(T, -100) }, a = run(o).text, k8 = table(a, 'K8'), t = table(a, 'T1').slice(0, -1), avg = (l) => l.reduce((s, x) => s + +x.schritte, 0) / l.length;
  expect(a.indexOf('Erfundener Text')).toBeLessThan(a.indexOf('## Auftrag')); expect(a).toContain('\nErfundener Text,\nzweite Zeile\n'); expect(a).toContain('Krank seit: Tag -100. Heute (Tag 0) ist Krankheitstag 101.'); expect(a).not.toMatch(/20\d\d-/);
  const s = k8.find((x) => x.wert === 'schritte'); expect(s.vorher).toMatch(/\(81\)$/); expect(s.seitdem).toMatch(/\(100\)$/); expect(parseFloat(s.seitdem)).toBeCloseTo(avg(t.filter((x) => +x.tag >= -100)), 0); expect(table(a, 'K6').reduce((n, x) => n + +x.tage, 0)).toBe(100);
  expect(run({ ...o, dates: true }).text).toContain('Krank seit: 2026-03-22.'); expect(run({ since: addDays(T, 3) }).text).not.toContain('Krank seit'); expect(text).not.toMatch(/Worum geht es|## K8|Zum Hintergrund/);
  expect(run({ since: addDays(T, -400) }).text).not.toContain('## K8');
});
it('Rangkorrelation und Trendbereinigung', () => {
  expect(spearman([[1, 2], [2, 4], [3, 9], [4, 11]])).toBeCloseTo(1); expect(spearman([[1, 3], [2, 2], [3, 1]])).toBeCloseTo(-1); expect(spearman([[1, 1], [1, 2]])).toBeNull();
  expect(spearman([[1, 1], [2, 3], [2, 2], [4, 4]])).toBeCloseTo(0.9487, 3); // Gleichstand: mittlere Ränge
  const d = detrend(Array.from({ length: 60 }, (_, i) => i)); expect(d[30]).toBeCloseTo(0); expect(detrend([1, null, 2])).toEqual([null, null, null]);
});
it('wenig oder keine Daten: gültige Datei ohne leere Tabellen; ein halbes Jahr passt in einen Chat', () => {
  const e = kiExport({ rows: [] }, { today: T }); expect(e.days).toBe(0); expect(e.text).not.toMatch(/```|NaN|undefined/);
  const few = run({ days: 5 }); expect(few.days).toBe(5); expect(few.text).not.toMatch(/## K[346]|NaN|undefined/);
  expect(tooBig).toBe(false); expect(text.length).toBeLessThan(KI_MAX / 1.5);
});
