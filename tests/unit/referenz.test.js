import { it, expect, describe } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseRecordingZip } from '../../docs/analysis/parse.js';
import { analyseRecording, ANALYSIS_VERSION } from '../../docs/analysis/auswertung.js';
import {
  vergleiche, toleranceText, parseTolerance, laufFuer, neuerLauf, WERKZEUG, nurApp, zuPruefen, offene, ergebnisZeile, zusammenfassung, kurz, berichtMarkdown,
} from '../../docs/analysis/paritaet.js';

const read = (p) => fs.readFileSync(p);
const FIX = 'tests/fixtures/synthetic';

describe('Kopien für die Auslieferung (GitHub Pages liefert nur docs/)', () => {
  it('docs/reference/kardio_report.py ist byteweise gleich reference/kardio_report.py', () => {
    expect(Buffer.compare(read('docs/reference/kardio_report.py'), read('reference/kardio_report.py'))).toBe(0);
  });
  it('tools/make_expected.py nutzt docs/reference/expected_values.py (eine Implementierung der Sollwerte)', () => {
    const src = read('tools/make_expected.py').toString('utf8');
    expect(src).toMatch(/import expected_values as ev/);
    expect(src).toMatch(/ev\.fixture_values\(k, fn\)/);
    expect(src).toMatch(/ev\.info\(k\)/);
    expect(src).not.toMatch(/k\.stand_test|k\.walk_analysis/);   // die Berechnung steht nur noch in expected_values.py
  });
  it('Toleranztabelle der Sollwert-Datei = TOLERANZ in expected_values.py', () => {
    const py = read('docs/reference/expected_values.py').toString('utf8');
    const exp = JSON.parse(read(`${FIX}/expected_values.json`));
    for (const [k, v] of Object.entries(exp._info.toleranz)) expect(py).toContain(`"${k}": "${v}"`);
  });
});

describe('vergleiche (Paritätslogik)', () => {
  const exp = JSON.parse(read(`${FIX}/expected_values.json`));
  const tol = exp._info.toleranz;
  const lade = async (f) => analyseRecording(await parseRecordingZip(read(path.join(FIX, f))), { timeZone: 'Europe/Berlin' });
  it('erkennt keine Abweichung bei den Sollwerten selbst', async () => {
    const res = await lade('synth_01_ruhe_normal.zip');
    expect(vergleiche(res, exp.fixtures['synth_01_ruhe_normal.zip'], tol)).toEqual([]);
  });
  it('meldet Abweichung mit Schlüssel, Werten und Toleranz', async () => {
    const res = await lade('synth_01_ruhe_normal.zip');
    const want = { ...exp.fixtures['synth_01_ruhe_normal.zip'] };
    want.puls += 1; want.rmssd *= 1.05; want.anzahl_rr += 1;
    const d = vergleiche(res, want, tol);
    expect(d.map((x) => x.key).sort()).toEqual(['anzahl_rr', 'puls', 'rmssd']);
    expect(d.find((x) => x.key === 'puls')).toMatchObject({ tol: '±0.2', py: want.puls });
    expect(d.find((x) => x.key === 'rmssd').tol).toBe('±1 %');
    expect(d.find((x) => x.key === 'anzahl_rr').tol).toBe('exakt');
  });
  it('Gehen: Fenster und Minuten werden einzeln verglichen, Protokollwechsel wird gemeldet', async () => {
    const res = await lade('synth_06_gehen.zip');
    const want = JSON.parse(JSON.stringify(exp.fixtures['synth_06_gehen.zip']));
    expect(vergleiche(res, want, tol)).toEqual([]);
    want.fenster[0].alpha += 0.5; want.puls_je_minute[1] += 3;
    expect(vergleiche(res, want, tol).map((x) => x.key).sort()).toEqual(['fenster[0].alpha', 'puls_je_minute[1]']);
    const ruhe = exp.fixtures['synth_01_ruhe_normal.zip'];
    expect(vergleiche(res, ruhe, tol).map((x) => x.key)).toEqual(['protokoll']);
  });
  it('Toleranztexte', () => {
    expect(toleranceText(parseTolerance('±0.2 /min'))).toBe('±0.2');
    expect(toleranceText(parseTolerance('±10 %'))).toBe('±10 %');
    expect(toleranceText(parseTolerance('exakt'))).toBe('exakt');
  });
});

describe('Fortsetzen und Bericht', () => {
  const metas = [
    { id: 'b', started: '2026-02-02T08:00:00Z', mode: 'ruhe' }, { id: 'a', started: '2026-01-01T08:00:00Z', protocol: 'gehen' },
    { id: 'c', started: '2026-03-03T08:00:00Z', deleted_at: '2026-03-04T00:00:00Z' }, { id: 'd', started: '2026-04-04T08:00:00Z', status: 'recording' },
  ];
  it('prüft nur gültige Aufnahmen, älteste zuerst; offen = ohne Ergebnis', () => {
    expect(zuPruefen(metas).map((m) => m.id)).toEqual(['a', 'b']);
    const lauf = neuerLauf('3.3.0'); lauf.ergebnisse.a = ergebnisZeile(metas[1], {});
    expect(offene(metas, lauf).map((m) => m.id)).toEqual(['b']);
  });
  it('neue Auswertungsversion beginnt neu, gleiche setzt fort', () => {
    const alt = neuerLauf('3.3.0'); alt.ergebnisse.a = { status: 'ok' };
    expect(laufFuer(alt, '3.3.0')).toBe(alt);
    expect(laufFuer(alt, '3.4.0')).toEqual(neuerLauf('3.4.0'));
    expect(laufFuer(null, '3.3.0')).toEqual(neuerLauf('3.3.0'));
    expect(laufFuer({ analysis_version: '3.3.0' }, '3.3.0')).toEqual(neuerLauf('3.3.0'));
  });
  it('Lauf einer älteren Nachrechnung: Fehler werden erneut geprüft, Übereinstimmungen bleiben', () => {
    const alt = { analysis_version: '3.3.0', gestartet: 'x', ergebnisse: { a: { status: 'ok' }, b: { status: 'fehler', jsFehler: 'kaputt' } } };
    const neu = laufFuer(alt, '3.3.0');
    expect(neu.werkzeug).toBe(WERKZEUG);
    expect(Object.keys(neu.ergebnisse)).toEqual(['a']);
    expect(neu.gestartet).toBe('x');
  });
  it('Aktivitäten nur in der App; von beiden abgelehnt zählt nicht als Fehler', () => {
    expect(nurApp({ protocol: 'aktivitaet' })).toBe(true);
    expect(nurApp({ protocol: 'gehen' })).toBe(false);
    const lauf = neuerLauf('3.3.0');
    lauf.ergebnisse.a = ergebnisZeile({ started: 's', protocol: 'aktivitaet' }, { nurApp: true });
    lauf.ergebnisse.b = ergebnisZeile({ started: 's', mode: 'ruhe' }, { abgelehnt: 'App: zu wenige · Python: zu wenige' });
    expect(zusammenfassung(lauf)).toEqual({ geprueft: 2, ok: 0, abweichung: 0, pyFehler: 0, jsFehler: 0, abgelehnt: 1, nurApp: 1 });
    const md = berichtMarkdown(lauf, { appVersion: '2.5.0', analysisVersion: '3.3.0', pyodide: '314.0.8' });
    expect(md).toContain('von beiden abgelehnt (z. B. zu kurz): 1');
    expect(md).toContain('nur in der App): 1');
  });
  it('Zähler und Markdown-Bericht ohne Rohdaten', () => {
    const lauf = neuerLauf(ANALYSIS_VERSION);
    lauf.ergebnisse.a = ergebnisZeile(metas[1], {});
    lauf.ergebnisse.b = ergebnisZeile(metas[0], { diffs: [{ key: 'puls', js: '60', py: '61', tol: '±0.2' }] });
    lauf.ergebnisse.x = ergebnisZeile({ started: '2026-05-05T08:00:00Z', mode: 'morgen' }, { pyFehler: 'ValueError: zu kurz' });
    lauf.ergebnisse.y = ergebnisZeile({ started: '2026-06-06T08:00:00Z' }, { jsFehler: 'kaputt' });
    expect(zusammenfassung(lauf)).toEqual({ geprueft: 4, ok: 1, abweichung: 1, pyFehler: 1, jsFehler: 1, abgelehnt: 0, nurApp: 0 });
    const md = berichtMarkdown(lauf, { appVersion: '2.5.0', analysisVersion: ANALYSIS_VERSION, pyodide: '314.0.8 (Python 3.14.0)', pakete: { numpy: '2.4.6' } });
    expect(md).toContain('geprüft: 4');
    expect(md).toContain('| 2026-02-02 08:00 | ruhe | puls | 60 | 61 | ±0.2 |');
    expect(md).toContain('numpy 2.4.6');
    expect(md).toContain('requirements-reference.txt');
    expect(md).toMatch(/Python \| ValueError/);
  });
  it('kurz kürzt lange Werte', () => {
    expect(kurz([1, 2, 3])).toBe('[1,2,3]');
    expect(kurz(0.1 + 0.2)).toBe('0.3');
    expect(kurz(null)).toBe('–');
    expect(kurz('x'.repeat(100), 10)).toHaveLength(10);
  });
});
