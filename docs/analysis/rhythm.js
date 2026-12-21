// Prüfung auf auffällig unregelmäßige Herzschlagfolge (nur App, keine Entsprechung im Referenzskript).
// Bei Vorhofflimmern oder sehr vielen Extraschlägen ist die HRV hoch, ohne dass das Erholung bedeutet. Die Regel sagt nur,
// ob die HRV deutbar ist; sie ist keine Rhythmusdiagnose. Herleitung und Trefferquoten: doku/RHYTHMUS.md.
import { median } from './num.js';

/** Sprung: Unterschied zum vorigen Abstand über JUMP × Median. Auffällig ab JUMP_SHARE Sprüngen und TURN_SHARE Richtungswechseln */
export const JUMP = 0.1, JUMP_SHARE = 0.45, TURN_SHARE = 0.5, MIN_BEATS = 100;

/** rr: unkorrigierte RR-Abstände in ms im Auswertefenster → { irregular, jumps, turns, n } oder null bei zu wenigen Schlägen */
export function rhythmCheck(rr) {
  const n = rr.length;
  if (n < MIN_BEATS) return null;
  const m = median(rr); let j = 0, t = 0;
  for (let i = 1; i < n; i++) if (Math.abs(rr[i] - rr[i - 1]) > JUMP * m) j++;
  for (let i = 1; i < n - 1; i++) if ((rr[i] - rr[i - 1]) * (rr[i + 1] - rr[i]) < 0) t++;
  const jumps = j / (n - 1), turns = t / (n - 2);
  return { irregular: jumps >= JUMP_SHARE && turns >= TURN_SHARE, jumps, turns, n };
}
export const RHYTHM_MSG = 'Die Herzschlagfolge war auffällig unregelmäßig. RMSSD und die übrigen HRV-Werte sind dann nicht deutbar, ein hoher Wert ist kein Zeichen guter Erholung. '
  + 'Ursache kann ein schlecht sitzender Gurt, häufige Extraschläge oder ein unregelmäßiger Herzrhythmus sein. Bitte in Ruhe wiederholen. Bleibt es so, das EKG ärztlich ansehen lassen. '
  + 'Bei Brustschmerz, Ohnmacht oder starker Atemnot: 112. Keine Diagnose.';
