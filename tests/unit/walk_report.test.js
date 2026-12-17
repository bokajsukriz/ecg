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
    expect(html).toContain('112');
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
