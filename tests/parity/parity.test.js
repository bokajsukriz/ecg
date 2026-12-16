// Paritätstests: JS-Auswertung gegen die Sollwerte des Python-Referenzskripts.
// Zusätzlich lokal auf echten Daten, wenn HRV_PRIVATE_DIR gesetzt ist (nie committen).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseRecordingZip } from '../../ekg-logger/analysis/parse.js';
import { analyseRecording } from '../../ekg-logger/analysis/analyse.js';
import { loadExpected, actualValues, toleranceFor, within, parseTolerance } from './expected.js';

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
        const got = actualValues(res);
        const fails = [];
        for (const [k, v] of Object.entries(want)) {
          if (k === 'study_datetime') continue;
          if (k === 'stehtest') {
            if (v === null) { if (got.stehtest) fails.push('stehtest: erwartet null'); continue; }
            const t = parseTolerance(tol.stehtest);
            for (const [kk, vv] of Object.entries(v)) if (!within(got.stehtest?.[kk], vv, t)) fails.push(`stehtest.${kk}: ${got.stehtest?.[kk]} statt ${vv}`);
            continue;
          }
          if (k === 'study_id') { if (got.study_id !== v) fails.push('study_id'); continue; }
          const t = toleranceFor(k, tol);
          if (!t) continue;
          if (!within(got[k], v, t)) fails.push(`${k}: ${JSON.stringify(got[k])} statt ${JSON.stringify(v)}`);
        }
        expect(fails).toEqual([]);
      }, 60000);
    }
  });
}
