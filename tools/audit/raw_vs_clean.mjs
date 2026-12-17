// Audit: standTest()/hrTrend() rechnen mit Roh-RR. Synthetisch: ein verpasster Schlag und ein Doppelschlag im Messfenster.
import { standTest, artifactCheck, hrTrend } from '../../docs/analysis/hrv.js';
import { rng, gauss } from './synth.mjs';
const r = rng(5);
const rr = []; let t = 0;
while (t < 900) { const standS = 600; const hr = 60 + (t > standS ? 20 * Math.min(1, (t - standS) / 20) : 0); const v = 60000 / hr + 25 * Math.sin(t * 0.9) + 8 * gauss(r) / 3; rr.push(v); t += v / 1000; }
const mk = (arr) => { let s = 0; return { t_ms: arr.map((v) => (s += v)), rr_ms: arr }; };
const tAt = (arr, sec) => { let s = 0; for (let i = 0; i < arr.length; i++) { s += arr[i] / 1000; if (s >= sec) return i; } };
const dirty = rr.slice();
const i3 = tAt(rr, 600 + 180);   // Minute 3 nach dem Aufstehen
dirty.splice(i3, 2, rr[i3] + rr[i3 + 1]);                  // verpasster Schlag: zwei Intervalle zu einem verschmolzen
const j = tAt(dirty, 600 + 180 + 8); dirty.splice(j, 1, dirty[j] * 0.45, dirty[j] * 0.55);  // zusätzlich erkannter Schlag (Teilung)
const clean = artifactCheck(dirty).rrClean;
const f = (o) => `Puls liegend ${o.puls_liegend.toFixed(1)}  Anstieg 1/3/5/10 min: ${[1, 3, 5, 10].map((m) => o[`anstieg_${m}min`].toFixed(1)).join(' / ')}`;
console.log('ohne Artefakte (Referenz):', f(standTest(mk(rr), 600)));
console.log('mit 2 Artefakten, Roh-RR (App):', f(standTest(mk(dirty), 600)));
console.log('mit 2 Artefakten, bereinigt   :', f(standTest(mk(Array.from(clean)), 600)));
const base = hrTrend(mk(rr).t_ms.slice(0, 400), rr.slice(0, 400));
const d2 = dirty.slice(0, 400); d2[200] *= 2; d2[201] *= 0.3;
console.log(`Pulstrend /min je min: sauber ${base.toFixed(2)}, ein Fehlschlagpaar (2×, 0,3×) roh ${hrTrend(mk(d2).t_ms, d2).toFixed(2)}, bereinigt ${hrTrend(mk(Array.from(artifactCheck(d2).rrClean)).t_ms, Array.from(artifactCheck(d2).rrClean)).toFixed(2)}`);
