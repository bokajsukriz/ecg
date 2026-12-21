// Geh-Bericht und Ergebniskarte aus einer synthetischen Geh-Aufnahme.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseRecordingZip } from '../../docs/analysis/parse.js';
import { analyseRecording } from '../../docs/analysis/auswertung.js';
import { buildReport, reportName } from '../../docs/report.js';
import { resultHtml } from '../../docs/views.js';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'synthetic');

describe('Gehen: Bericht und Ergebniskarte', async () => {
  const rec = await parseRecordingZip(new Uint8Array(fs.readFileSync(path.join(FIX, 'synth_06_gehen.zip'))));
  const a = { ...analyseRecording(rec, { timeZone: 'Europe/Berlin' }), id: 'w1' };
  const row = { ...a.row, id: 'w1', kind: 'rec', protocol: 'gehen', time: Date.parse(rec.meta.study_datetime), rohdaten: 1 };
  it('eigenständiger Geh-Bericht ohne Ruhekennzahlen', () => {
    const html = buildReport(a, [row], rec.meta);
    expect(html).toContain('<h1>Geh-Bericht</h1>');
    expect(html).toContain('Rogers et al. 2021');
    expect(html).toContain('Kein Medizinprodukt');
    expect(html).not.toContain('Stressindex');
    expect(html).not.toContain('PNS-Index');
    expect(html).toContain('nicht zum Ruhe-Verlauf');
    expect(html).not.toMatch(/<script|<link|src=|https?:\/\/(?!www\.w3\.org)/);
    expect(reportName(a)).toMatch(/^Geh-Bericht /);
  });
  it('Ergebniskarte mit den sechs Kacheln und zwei Grafiken', () => {
    const html = resultHtml({ a, meta: { started: rec.meta.study_datetime, protocol: 'gehen' }, rows: [row] });
    for (const k of ['Gehdauer', 'Puls Hauptabschnitt', 'Spitze', 'Über der Grenze', 'DFA α1 Median', 'Erholung 1 min']) expect(html).toContain(k);
    expect(html.match(/<svg/g).length).toBe(2);
  });
});

import { walkMessages, WALK_SAFE_PCT } from '../../docs/analysis/walk.js';
describe('Gehen: α1-Aussage zu VT1 (Rogers et al. 2021)', () => {
  const W = (o) => ({ walk_s: 600, hr_steady: 95, hr_peak10: 100, time_above_s: 0, hrr60: NaN, hrr120: NaN, rec60: null, hr_at_thr: NaN,
    alpha_median: 0.95, alpha_min: 0.7, alpha_below_share: 10, alpha_below_indep: 1, ...o });
  const txt = (o) => walkMessages(W(o), null, 0, 0).join(' ');
  it('sichere Fenster bis 3 % korrigiert', () => expect(WALK_SAFE_PCT).toBe(3));
  it('ein einzelner Abschnitt unter 0,75: keine VT1-Aussage', () => expect(txt({})).toMatch(/nur in einem 2-min-Abschnitt unter 0,75 .*zu unsicher/));
  it('zwei nicht überlappende Fenster: VT1 vermutlich erreicht', () => expect(txt({ alpha_below_indep: 2 })).toMatch(/erreichte vermutlich zeitweise VT1/));
  it('Median des gleichmäßigen Abschnitts unter 0,75: VT1 vermutlich erreicht', () => expect(txt({ alpha_median: 0.7 })).toMatch(/erreichte vermutlich zeitweise VT1/));
  it('nie unter 0,75: keine Entwarnung', () => { const t = txt({ alpha_min: 0.8, alpha_below_indep: 0 }); expect(t).toMatch(/blieb über 0,75 .*zeigt nicht, dass du die Belastung verträgst/); expect(t).not.toContain('locker'); });
  it('Anteil der sicheren Fenster wird genannt, wenn Fenster wegfallen', () => {
    expect(txt({ alpha_n_ok: 13, alpha_n_all: 45 })).toContain('α1 aus 13 von 45 2-min-Fenstern');
    expect(txt({ alpha_n_ok: 9, alpha_n_all: 9 })).not.toContain('2-min-Fenstern;');
  });
});

describe('Gehen: Puls nach dem Stehenbleiben mit Richtung', () => {
  const W = (o) => ({ walk_s: 600, hr_steady: 95, hr_peak10: 100, time_above_s: 0, rec60: null, hr_at_thr: NaN, alpha_median: NaN, ...o });
  const txt = (o) => walkMessages(W(o), null, 0, 0).join(' ');
  it('Abfall', () => expect(txt({ hrr60: 19, hrr120: 21 })).toContain('Puls nach 1 Minute um 19 gefallen, nach 2 Minuten um 21 gefallen.'));
  it('Anstieg statt „fiel um −12“, mit Hinweis auf Störung (nur bei korrigierten Schlägen am Ende des Gehens)', () => {
    expect(txt({ hrr60: -12.4, hrr120: NaN })).not.toMatch(/Messstörung/);
    const t = txt({ hrr60: -12.4, hrr120: NaN, rec_disturbed: true });
    expect(t).toContain('nach 1 Minute um 12 gestiegen.');
    expect(t).toMatch(/ungewöhnlich; oft verfälscht eine Messstörung/);
    expect(t).not.toMatch(/um -|um −/);
  });
  it('fast unverändert', () => expect(txt({ hrr60: 0.3, hrr120: 4 })).toMatch(/nach 1 Minute kaum verändert, nach 2 Minuten um 4 gefallen\.$|nach 1 Minute kaum verändert, nach 2 Minuten um 4 gefallen\. /));
  it('Hauptabschnitt statt gleichmäßiger Abschnitt', () => expect(txt({ hrr60: NaN, hrr120: NaN })).toContain('Puls im Hauptabschnitt 95'));
});

describe('Bericht: Verlauf wie in der App (U-15)', async () => {
  const rec = await parseRecordingZip(new Uint8Array(fs.readFileSync(path.join(FIX, 'synth_01_ruhe_normal.zip'))));
  const a = { ...analyseRecording(rec, { timeZone: 'Europe/Berlin' }), id: 'r0' };
  const t0 = Date.parse(rec.meta.study_datetime);
  const mk = (id, d, o) => ({ ...a.row, id, kind: 'rec', rohdaten: 1, protocol: 'ruhe', modus: 'ruhe', time: t0 - d * 864e5, datum: `2026-12-${String(30 - d).padStart(2, '0')}`, ...o });
  const rows = [mk('r2', 2), mk('f1', 3, { protocol: 'frei' }), mk('m1', 4, { modus: 'morgen' }), mk('u1', 5, { protocol: 'uebung', modus: 'atemuebung' }),
    mk('s1', 6, { lage: 'sitzend' }), { ...mk('r0', 0), datum: a.row.datum }].sort((p, q) => p.time - q.time);
  it('nur Ruhe und Stehtest gleicher Lage und gleichen Modus', () => {
    const html = buildReport(a, rows, rec.meta);
    expect(html).toContain('2026-12-28');
    for (const d of ['2026-12-27', '2026-12-26', '2026-12-25', '2026-12-24']) expect(html).not.toContain(d);
  });
});

import { historyTabHtml, ECTO_NOTE } from '../../docs/views.js';
describe('Extraschläge: Einordnung an der Stelle der Meldung (T-05)', async () => {
  const load = async (f) => {
    const rec = await parseRecordingZip(new Uint8Array(fs.readFileSync(path.join(FIX, f))));
    const a = { ...analyseRecording(rec, { timeZone: 'Europe/Berlin' }), id: f };
    return { rec, a, row: { ...a.row, id: f, kind: 'rec', protocol: 'ruhe', modus: 'ruhe', time: Date.parse(rec.meta.study_datetime), rohdaten: 1 } };
  };
  it('mit Extraschlägen in Karte und Bericht, ohne nicht', async () => {
    const x = await load('synth_03_extraschlaege.zip'), o = await load('synth_01_ruhe_normal.zip');
    expect(x.a.row.extraschlaege).toBeGreaterThan(0);
    expect(o.a.row.extraschlaege).toBe(0);
    const card = (d) => resultHtml({ a: d.a, meta: { started: d.rec.meta.study_datetime, protocol: 'ruhe' }, rows: [d.row] });
    expect(card(x)).toContain('auch bei Gesunden häufig');
    expect(card(o)).not.toContain('auch bei Gesunden häufig');
    expect(buildReport(x.a, [x.row], x.rec.meta)).toContain(ECTO_NOTE);
    expect(buildReport(o.a, [o.row], o.rec.meta)).not.toContain(ECTO_NOTE);
  });
});

describe('Stehtest im Verlauf je Zeitpunkt getrennt', () => {
  const t0 = Date.UTC(2026, 10, 2, 6);
  const mk = (i, nach) => ({ id: 's' + i, kind: 'rec', modus: 'morgen', protocol: 'stehtest', lage: 'liegend', rohdaten: 1, time: t0 + i * 864e5,
    datum: new Date(t0 + i * 864e5).toISOString().slice(0, 10), uhrzeit: '07:00', puls: 60, rmssd: 40, ln_rmssd: Math.log(40), anstieg_stehtest: 15 + i, anstieg_nach_min: nach });
  const body = (rows) => historyTabHtml('morgen', rows, { range: '', now: t0 + 20 * 864e5 }).body;
  it('eine Dauer: ein Diagramm mit Dauer in der Einheit', () => {
    const h = body([0, 1, 2, 3].map((i) => mk(i, 10)));
    expect(h).toContain('Anstieg im Stehtest');
    expect(h).toContain('nach 10 min Stehen');
    expect(h).not.toContain('Anstieg nach 10 min Stehen');
  });
  it('verschiedene Dauern: je Dauer ein Diagramm, unbekannte Dauer extra', () => {
    const h = body([mk(0, 10), mk(1, 3), mk(2, 10), mk(3, 3), mk(4, null)]);
    expect(h).toContain('Anstieg nach 10 min Stehen');
    expect(h).toContain('Anstieg nach 3 min Stehen');
    expect(h).toContain('Dauer unbekannt');
    expect(h.indexOf('Anstieg nach 10 min')).toBeLessThan(h.indexOf('Anstieg nach 3 min'));
  });
});

import { standRiseMin } from '../../docs/history.js';
describe('Zeitpunkt des Stehtest-Anstiegs', () => {
  it('längster vorhandener Zeitpunkt, sonst null', () => {
    expect(standRiseMin({ anstieg_1min: 9, anstieg_3min: 12, anstieg_5min: null, anstieg_10min: 20 })).toBe(10);
    expect(standRiseMin({ anstieg_1min: 9, anstieg_3min: 12 })).toBe(3);
    expect(standRiseMin({})).toBeNull();
  });
});

import { movingEctopic, oddMsg } from '../../docs/analysis/walk.js';
describe('Gehen: Extraschläge neben Erkennungsfehlern zählen nicht (E-04)', () => {
  it('±3 Schläge Abstand zu einem Erkennungsfehler', () => {
    expect(movingEctopic({ ectopic: [10, 50, 100, 104], missed: [53], extra: [107] })).toEqual([10, 100]);
  });
  it('Satz zu den nicht gezählten', () => {
    expect(oddMsg(0)).toBe('');
    expect(oddMsg(1)).toMatch(/^1 weiterer auffälliger Abstand .* nicht als Extraschlag gezählt\.$/);
    expect(oddMsg(5)).toMatch(/^5 weitere auffällige Abstände .* nicht als Extraschläge gezählt\.$/);
  });
});

describe('Bericht Atemübung: keine Ruhe-Normwerte zur Atmung (E-07)', () => {
  it('Normalbereich und Gleichmäßigkeit nur außerhalb der Atemübung', async () => {
    const rec = await parseRecordingZip(new Uint8Array(fs.readFileSync(path.join(FIX, 'synth_02_langsame_atmung.zip'))));
    const a = analyseRecording(rec, { timeZone: 'Europe/Berlin' });
    expect(a.ecg).toBeTruthy();
    const base = { ...a.row, id: 'x', kind: 'rec', rohdaten: 1, time: Date.parse(rec.meta.study_datetime) };
    const ruhe = buildReport(a, [{ ...base, modus: 'ruhe' }], rec.meta);
    const ueb = buildReport({ ...a, row: { ...a.row, modus: 'atemuebung' } }, [{ ...base, modus: 'atemuebung' }], rec.meta);
    expect(ruhe).toContain('Ruhe-Normalbereich');
    expect(ruhe).toContain('Gleichmäßigkeit');
    expect(ueb).not.toContain('Ruhe-Normalbereich');
    expect(ueb).not.toContain('Gleichmäßigkeit');
  });
});
