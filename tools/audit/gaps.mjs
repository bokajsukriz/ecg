// Audit: Paketlücken im EKG. Die Aufnahme speichert Lücken als Sprung in time_s (parse.js liest time_s ein),
// die Analyse (ecgAnalysis) bekommt aber nur ecg_uV ohne Zeitachse. Synthetisch. Aufruf: node tools/audit/gaps.mjs
import { ecgAnalysis, ecgClean, ecgPeaks } from '../../docs/analysis/ecg.js';
import { parseEcg } from '../../docs/analysis/parse.js';
import { makeEcg } from './synth.mjs';
const { x, beats, fs } = makeEcg({ dur: 300, breathBpm: 12, seed: 7 });
const cut = (g0, g1) => { const a = Math.round(g0 * fs), b = Math.round(g1 * fs); const y = new Float64Array(x.length - (b - a)); y.set(x.subarray(0, a)); y.set(x.subarray(b), a); return y; };
const truth = beats.filter((t) => t < 299.5).length;
console.log(`wahre Schläge ${truth}`);
for (const [g0, g1, label] of [[100, 100.5, '0,5 s'], [100, 103, '3 s'], [100, 108, '8 s'], [100, 130, '30 s']]) {
  const y = cut(g0, g1);
  const cl = ecgClean(y, fs), rp = ecgPeaks(cl, fs);
  const t = rp.map((p) => p / fs);
  // Zeitversatz der erkannten Peaks nach der Lücke gegenüber wahrer Zeit
  const after = t.filter((v) => v > g0 + 3), tr = beats.map((b) => b);
  let off = []; for (const v of after) { const tt = v + (g1 - g0); const d = Math.min(...tr.map((b) => Math.abs(b - tt))); if (d < 0.1) off.push(d); }
  const rrj = []; for (let i = 1; i < t.length; i++) rrj.push(t[i] - t[i - 1]);
  const bad = rrj.filter((d) => d < 0.3 || d > 1.6).length;
  const spur = rp.filter((p) => Math.abs(p / fs - g0) < 1.0).length;
  console.log(`Lücke ${label.padStart(5)}: Peaks ${rp.length} (soll ${beats.filter((b) => b < 300 - (g1 - g0) + 0).length - 0} Schläge in vorhandenen Daten ≈ ${beats.filter((b) => b < g0 || b > g1).length}), `
    + `unplausible RR (<0,3 s/>1,6 s) ${bad}, Peaks im ±1-s-Fenster um die Naht ${spur}, Zeitachsenfehler nach Naht ${(g1 - g0).toFixed(1)} s (ohne time_s-Korrektur)`);
}
// time_s in der Datei: Lücke bleibt erhalten, parseEcg liefert time_s, ecgAnalysis bekommt nur ecg_uV
const lines = ['time_s\tecg_uV']; const y = cut(100, 108); for (let i = 0; i < y.length; i++) lines.push(`${((i < 100 * fs ? i : i + 8 * fs) / 130).toFixed(6)}\t${y[i]}`);
const e = parseEcg(lines.join('\n') + '\n');
let maxJump = 0; for (let i = 1; i < e.time_s.length; i++) maxJump = Math.max(maxJump, e.time_s[i] - e.time_s[i - 1]);
console.log(`parseEcg: größter Sprung in time_s = ${maxJump.toFixed(2)} s (Lücke ist in der Datei sichtbar); analyse nutzt time_s nirgends:`);
// Folge für die RR↔EKG-Zuordnung (estimateRrEcgMap sucht EINEN Versatz): RR-Achse läuft durch, EKG-Array ohne Lücke
{
  const { estimateRrEcgMap } = await import('../../docs/analysis/ecg.js');
  for (const gap of [0, 3, 8, 30]) {
    const y = gap ? cut(100, 100 + gap) : x;
    // Plätze auf dem Abtastraster wie ecgSlots() aus time_s: nach der Lücke um die fehlenden Samples verschoben
    const g0 = Math.round(100 * fs), gn = gap ? Math.round(gap * fs) : 0;
    const pos = Float64Array.from({ length: y.length }, (_, i) => (i < g0 ? i : i + gn));
    const res = ecgAnalysis(y, fs, pos); res.offset_s = 0;
    const t_ms = beats.filter((b) => b < 299).map((b) => b * 1000);
    const m = estimateRrEcgMap({ t_ms }, res, fs);
    const rt = res.rpeaks.map((p) => p / fs);
    const hit = (lag) => t_ms.filter((tm) => rt.some((r) => Math.abs(r - (tm / 1000 + lag)) < 0.03)).length;
    console.log(`Lücke ${String(gap).padStart(2)} s: gefundener Versatz ${m.lag.toFixed(2)} s, Schläge mit R-Zacke ±30 ms: ${hit(m.lag)} von ${t_ms.length}`);
  }
}
