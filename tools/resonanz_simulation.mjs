// Prüft die Entscheidungsregel des Resonanztests (docs/resonance.js) an erfundenen Messreihen: node tools/resonanz_simulation.mjs [Läufe]
// Annahmen: wahres Maximum gleichverteilt 5–6,5/min, 0,2/min Schwankung von Tag zu Tag, 15 % Niveau-Unterschied je Block,
// Streuung je Tempo 15 % (ruhig) oder 25 % (unruhig). „deutlich“: am Gipfel bis zum 2-Fachen, „schwach“: bis zum 1,4-Fachen des Grundwerts.
import { resonancePlan, verdict, seeded, RES } from '../docs/resonance.js';

const N = Number(process.argv[2]) || 300, rnd = seeded('simulation');
const norm = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const bell = (h) => (f, f0) => Math.log(1 + h * Math.exp(-(((f - f0) / 0.8) ** 2) / 2));
const CURVES = { deutlich: bell(1), schwach: bell(0.4), flach: () => 0, 'steigt zum langsamen Rand': (f) => -0.25 * (f - 4.5) };
for (const [name, fn] of Object.entries(CURVES)) for (const sd of [0.15, 0.25]) {
  const n = { clear: 0, range: 0, none: 0 }; let hit = 0, early = 0;
  for (let i = 0; i < N; i++) {
    const f0 = 5 + 1.5 * rnd(), day = Array.from({ length: RES.maxDays }, () => f0 + 0.2 * norm());
    const blocks = resonancePlan(`lauf-${i}`).map((ps, b) => { const l = 0.15 * norm(); return ps.map((f) => ({ per_min: f, swing: 10 * Math.exp(l + fn(f, day[b >> 1]) + sd * norm()) })); });
    let v = verdict(blocks.slice(0, 2 * RES.days), { runs: 299 });
    if (v.kind === 'clear') early++; else v = verdict(blocks, { runs: 299 });
    n[v.kind]++; if (v.kind === 'clear' && Math.abs(v.pace - f0) <= 0.5) hit++;
  }
  const pc = (x) => `${Math.round(100 * x / N)} %`;
  console.log(`${name}, Streuung ${sd * 100} %: eindeutig ${pc(n.clear)} (auf ±0,5 richtig: ${n.clear ? Math.round(100 * hit / n.clear) : '–'} %, davon nach 4 Tagen ${early}/${n.clear}), Bereich ${pc(n.range)}, kein Favorit ${pc(n.none)}`);
}
