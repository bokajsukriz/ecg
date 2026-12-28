// Atemübungen: Muster, Taktgeber und Klangschale (per Web Audio erzeugt, keine Audiodateien).
// Kein Medizinprodukt: Die Übungen sind Entspannungshilfen; die Messung läuft nebenher wie eine Ruhemessung.

import { RES, paceSplit } from './resonance.js';

/** Muster: Folge von Phasen { kind: 'in'|'top'|'out', s } */
export const BREATH = {
  '4-6': { label: '4/6', title: 'Resonanzatmung 4 s ein, 6 s aus', phases: [{ kind: 'in', s: 4 }, { kind: 'out', s: 6 }] },
  '4-8': { label: '4/8', title: '4 s ein, 8 s aus', phases: [{ kind: 'in', s: 4 }, { kind: 'out', s: 8 }] },
  seufzen: { label: 'Zykl. Seufzen', title: 'Zyklisches Seufzen 2-1-6',
    phases: [{ kind: 'in', s: 2 }, { kind: 'top', s: 1 }, { kind: 'out', s: 6 }] },
};
/** Eigener Takt aus den Einstellungen (breathing.inhale_s / exhale_s) */
BREATH.eigen = { label: 'Eigener Takt', title: 'Eigener Takt 4 s ein, 6 s aus', phases: [{ kind: 'in', s: 4 }, { kind: 'out', s: 6 }] };
export function setCustomBreath(inS, exS) {
  const f = (v) => String(v).replace('.', ',');
  BREATH.eigen.phases = [{ kind: 'in', s: inS }, { kind: 'out', s: exS }];
  BREATH.eigen.label = `${f(inS)}/${f(exS)}`;
  BREATH.eigen.title = `Eigener Takt ${f(inS)} s ein, ${f(exS)} s aus`;
}
/** Feste Tempi des Resonanztests, danach als eigenes Tempo in der Atemübung wählbar: Schlüssel p4.5 … p7 */
for (const v of RES.paces) {
  const n = String(v).replace('.', ','), { inhale, exhale } = paceSplit(v);
  BREATH[`p${v}`] = { label: `${n}/min`, title: `Gleichmäßig atmen, ${n} pro Minute`, phases: [{ kind: 'in', s: inhale }, { kind: 'out', s: exhale }] };
}
/** Aufnahme mit mehreren Tempi (Resonanztest): kein einzelner Takt, daher ohne phases */
export const RESONANCE = 'resonanz';
BREATH[RESONANCE] = { label: 'Resonanztest', title: 'Resonanztest' };
/** Einatmen (inkl. Nachatmen) und Ausatmen in Sekunden, für study_meta */
export const inhaleExhale = (key) => {
  const P = BREATH[key].phases;
  return { inhale: P.filter((p) => p.kind !== 'out').reduce((a, p) => a + p.s, 0), exhale: P.filter((p) => p.kind === 'out').reduce((a, p) => a + p.s, 0) };
};
export const BREATH_WORD = { in: 'einatmen', top: 'weiter einatmen', out: 'ausatmen' };

export const cycleS = (key) => BREATH[key].phases.reduce((a, p) => a + p.s, 0);
/** Dauer s auf ganze Atemzüge gebracht, damit Tempowechsel und Ende nie mitten im Atemzug liegen; round: Math.ceil (nie kürzer) oder Math.round */
export const wholeCycles = (key, s, round = Math.ceil) => { const c = cycleS(key); return round(s / c - 1e-6) * c; };
export const perMin = (key) => 60 / cycleS(key);

/** Phase zum Zeitpunkt t (s) seit Beginn der Übung */
export function phaseAt(key, t) {
  const P = BREATH[key].phases, c = cycleS(key);
  const n = Math.floor(t / c);
  let x = t - n * c;
  for (let i = 0; i < P.length; i++) {
    if (x < P[i].s) return { cycle: n, i, kind: P[i].kind, dur: P[i].s, left: P[i].s - x };
    x -= P[i].s;
  }
  return { cycle: n, i: P.length - 1, kind: P[P.length - 1].kind, dur: P[P.length - 1].s, left: 0 };
}

/**
 * Klangschale: unharmonische Teiltöne mit langem Ausklingen, leicht verstimmte Paare für das typische Schweben.
 * Einatmen: hellere Schale, Ausatmen: tiefere Schale, Nachatmen: kurzer, leiser heller Anschlag.
 */
const BOWL = {
  in: { f: 392, gain: 0.22, decay: 3.2 },
  top: { f: 587, gain: 0.12, decay: 1.4 },
  out: { f: 262, gain: 0.25, decay: 4.5 },
};
const PARTIALS = [[1, 1], [2.71, 0.45], [5.15, 0.18], [8.4, 0.06]];
export function bowl(ctx, kind, volume = 1) {
  if (!ctx) return;
  const b = BOWL[kind] || BOWL.in, t = ctx.currentTime + 0.02;
  const out = ctx.createGain();
  out.gain.value = b.gain * volume;
  out.connect(ctx.destination);
  for (const [ratio, amp] of PARTIALS) {
    for (const det of [1, 1.0035]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = b.f * ratio * det;
      const d = b.decay / Math.sqrt(ratio);   // höhere Teiltöne klingen schneller ab
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(amp / 2, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(out);
      o.start(t); o.stop(t + d + 0.05);
    }
  }
}
