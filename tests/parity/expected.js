// Hilfen für die Paritätstests: Sollwerte laden. Vergleichslogik und Toleranzen liegen in docs/analysis/paritaet.js
// (dieselbe Implementierung nutzt die Referenz-Nachrechnung in der App).
import fs from 'node:fs';
import path from 'node:path';
export { parseTolerance, within, actualValues, toleranceFor, walkValues, walkToleranceFor, vergleiche } from '../../docs/analysis/paritaet.js';

export function loadExpected(dir) {
  const p = path.join(dir, 'expected_values.json');
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
}
