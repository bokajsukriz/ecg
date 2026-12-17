// Paritätstests: JS-Auswertung gegen die Sollwerte des Python-Referenzskripts.
// Zusätzlich lokal auf echten Daten, wenn HRV_PRIVATE_DIR gesetzt ist (nie committen).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseRecordingZip } from '../../docs/analysis/parse.js';
import { analyseRecording } from '../../docs/analysis/auswertung.js';
import { loadExpected, actualValues, toleranceFor, walkToleranceFor, within, parseTolerance } from './expected.js';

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
        if (want.protokoll === 'gehen') {
          expect(res.kind).toBe('walk');
          for (const [k, v] of Object.entries(want)) {
            if (k === 'study_datetime') continue;
            if (k === 'study_id') { if (got.study_id !== v) fails.push('study_id'); continue; }
            if (k === 'puls_je_minute') {
              const tp = parseTolerance(tol.gehen_puls);
              if (got[k].length !== v.length) fails.push(`${k}: ${got[k].length} statt ${v.length} Minuten`);
              v.forEach((x, i) => { if (!within(got[k][i], x, tp)) fails.push(`${k}[${i}]: ${got[k][i]} statt ${x}`); });
              continue;
            }
            if (k === 'fenster') {
              const ta = parseTolerance(tol.gehen_fenster.replace(/^.*alpha\s*/, ''));
              if (got[k].length !== v.length) { fails.push(`fenster: ${got[k].length} statt ${v.length}`); continue; }
              v.forEach((w, i) => {
                const g = got[k][i];
                if (g.t_mitte_s !== w.t_mitte_s) fails.push(`fenster[${i}].t_mitte_s`);
                if (!within(g.alpha, w.alpha, ta)) fails.push(`fenster[${i}].alpha: ${g.alpha} statt ${w.alpha}`);
                if (!within(g.puls, w.puls, parseTolerance(tol.gehen_puls))) fails.push(`fenster[${i}].puls`);
                if (!within(g.korrigiert_prozent, w.korrigiert_prozent, { kind: 'abs', v: 0.01 })) fails.push(`fenster[${i}].korrigiert_prozent: ${g.korrigiert_prozent} statt ${w.korrigiert_prozent}`);
              });
              continue;
            }
            const t = walkToleranceFor(k, tol);
            if (!t) { fails.push(`${k}: keine Toleranz`); continue; }
            if (!within(got[k], v, t)) fails.push(`${k}: ${JSON.stringify(got[k])} statt ${JSON.stringify(v)}`);
          }
          expect(fails).toEqual([]);
          return;
        }
        for (const [k, v] of Object.entries(want)) {
          if (k === 'study_datetime') continue;
          if (k === 'stehtest') {
            if (v === null) { if (got.stehtest) fails.push('stehtest: erwartet null'); continue; }
            const t = parseTolerance(tol.stehtest);
            for (const [kk, vv] of Object.entries(v)) if (!within(got.stehtest?.[kk], vv, t)) fails.push(`stehtest.${kk}: ${got.stehtest?.[kk]} statt ${vv}`);
            continue;
          }
          if (k === 'study_id') { if (got.study_id !== v) fails.push('study_id'); continue; }
          // Einordnung Vorhof/Kammer: nur vergleichbar, wenn die App die RR-/EKG-Zuordnung der Referenz (1:1) nutzt
          if (k === 'extraschlag_form' && (res.rr_ecg_map.scale !== 1 || res.rr_ecg_map.lag !== 0)) continue;
          const t = toleranceFor(k, tol);
          if (!t) continue;
          if (!within(got[k], v, t)) fails.push(`${k}: ${JSON.stringify(got[k])} statt ${JSON.stringify(v)}`);
        }
        expect(fails).toEqual([]);
      }, 60000);
    }
  });
}
