// Paritätstests: JS-Auswertung gegen die Sollwerte des Python-Referenzskripts.
// Zusätzlich lokal auf echten Daten, wenn HRV_PRIVATE_DIR gesetzt ist (nie committen).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseRecordingZip } from '../../docs/analysis/parse.js';
import { analyseRecording } from '../../docs/analysis/auswertung.js';
import { loadExpected, vergleiche } from './expected.js';

const dirs = [path.resolve('tests/fixtures/synthetic')];
if (process.env.HRV_EXTRA_DIR) dirs.push(path.resolve(process.env.HRV_EXTRA_DIR));   // synthetische Härtefälle (CI)
if (process.env.HRV_PRIVATE_DIR) dirs.push(path.resolve(process.env.HRV_PRIVATE_DIR)); // echte Daten, nur lokal

for (const dir of dirs) {
  const exp = loadExpected(dir);
  if (!exp) { it.skip(`${dir}: keine expected_values.json`, () => {}); continue; }
  const tol = exp._info.toleranz;
  describe(`Parität ${path.basename(dir)}`, () => {
    for (const [file, want] of Object.entries(exp.fixtures)) {
      it(file, async () => {
        const rec = await parseRecordingZip(fs.readFileSync(path.join(dir, file)));
        const res = analyseRecording(rec, { timeZone: 'Europe/Berlin' });
        if (want.protokoll === 'gehen') expect(res.kind).toBe('walk');
        // Vergleichslogik und Sonderregeln (Gehen, Stehtest, RR↔EKG-Zuordnung) liegen in docs/analysis/paritaet.js
        expect(vergleiche(res, want, tol).map((f) => f.text)).toEqual([]);
      }, 60000);
    }
  });
}
