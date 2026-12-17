// Audit: EDR-Suchbereich und Kohärenz bei wenigen Welch-Segmenten (synthetisch). Aufruf: node tools/audit/edr_coh.mjs
import { ecgAnalysis } from '../../docs/analysis/ecg.js';
import { makeEcg } from './synth.mjs';
console.log('--- EDR-Atemfrequenz (Soll → Ist), 300 s, Atmung an RR und R-Amplitude gekoppelt');
for (const b of [4, 5, 5.5, 6, 7, 9, 12, 15, 20, 28, 35]) {
  const { x, fs } = makeEcg({ dur: 300, breathBpm: b, seed: 3 });
  const r = ecgAnalysis(x, fs);
  console.log(`Soll ${String(b).padStart(4)}/min → Ist ${r.breath_raw_min.toFixed(2).padStart(6)} (gültig: ${Number.isNaN(r.breath_min) ? 'nein' : 'ja'}), Prominenz ${r.breath_prom.toFixed(1)}, Kohärenz ${r.breath_coh.toFixed(2)}`);
}
console.log('--- Kohärenz bei NICHT gekoppeltem RR (nur R-Amplitude folgt der Atmung), Dauer variiert');
for (const dur of [61, 70, 90, 120, 180, 300, 600]) {
  const vals = [];
  for (let s = 1; s <= 6; s++) {
    const { x, fs } = makeEcg({ dur, breathBpm: 12, coupled: false, seed: s });
    vals.push(ecgAnalysis(x, fs).breath_coh);
  }
  console.log(`${String(dur).padStart(4)} s: Kohärenz (6 Läufe) ${vals.map((v) => v.toFixed(2)).join(' ')}`);
}
