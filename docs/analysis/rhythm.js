// Prüfung auf auffällig unregelmäßige Herzschlagfolge (nur App, keine Entsprechung im Referenzskript).
// Bei Vorhofflimmern oder sehr vielen Extraschlägen ist die HRV hoch, ohne dass das Erholung bedeutet. Die Regel sagt nur,
// ob die HRV deutbar ist; sie ist keine Rhythmusdiagnose. Herleitung und Trefferquoten: doku/RHYTHMUS.md.
import { median } from './num.js';
import { fmt } from './format.js';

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

// ------------------------------------------------------------------ Serien schneller Schläge
export const RUN = { min: 3, onset: 0.8, stay: 0.85, before: 0.9, end: 1.25, maxRr: 600, ctx: 12 };
/**
 * Plötzlich beginnende und plötzlich endende Folge von mindestens RUN.min schnellen Schlägen (über 100/min und deutlich schneller als
 * die Schläge davor). Ein langsamer Anstieg (Aufstehen, Aufregung) zählt nicht. Doppelt erkannte Schläge (abwechselnd kurz und lang,
 * zusammen ein normaler Abstand) gelten als Störung. → [{ i, n, rr }] mit i = erster kurzer Abstand, rr = mittlerer Abstand (ms)
 */
export function findRuns(rr) {
  const out = [];
  for (let i = 6; i < rr.length - 1; i++) {
    const base = median(rr.slice(Math.max(0, i - RUN.ctx), i));
    if (!(rr[i] < RUN.onset * base && rr[i] < RUN.onset * rr[i - 1] && rr[i - 1] > RUN.before * base)) continue;
    let j = i; while (j < rr.length && rr[j] < RUN.stay * base) j++;
    const run = Array.from(rr.slice(i, j)), n = run.length;
    if (n >= RUN.min && j < rr.length && rr[j] > RUN.end * median(run) && median(run) < RUN.maxRr) {
      let dbl = 0, k = 0; for (; k + 1 < n; k += 2) if (Math.abs(run[k] + run[k + 1] - base) < 0.15 * base && Math.abs(run[k] - run[k + 1]) > 0.1 * base) dbl++;
      if (dbl < 0.5 * (k / 2)) out.push({ i, n, rr: run.reduce((a, b) => a + b, 0) / n });
    }
    i = Math.max(i, j - 1);
  }
  return out;
}

// ------------------------------------------------------------------ Pausen
/** PAUSE_MS: ab hier und ab 1,5 × Median ist ein Abstand eine mögliche Pause; MAX_AMP: höchster Ausschlag dazwischen als Anteil der R-Zacke */
export const PAUSE_MS = 2000, PAUSE_REL = 1.5, PAUSE_MAX_AMP = 0.3;
/**
 * Lange Abstände im EKG nachsehen: Ist dazwischen kein Herzschlag zu sehen, war es eine Pause und kein übersehener Schlag.
 * rr: { t_ms, rr_ms, contact_* }, x: EKG (µV), pos: Zeit je Wert in s auf der EKG-Achse (Lücken bleiben Lücken), fs, map: RR→EKG-Zeit
 * → [{ t, s, state }] mit state 'pause' | 'uebersehen' | 'offen' (EKG fehlt, Lücke, gestört)
 */
export function findPauses(rr, x, pos, fs, map = { scale: 1, lag: 0 }) {
  const R = rr.rr_ms, out = [], m = median(R), half = Math.round(0.12 * fs);
  const at = (s) => { let lo = 0, hi = pos.length; while (lo < hi) { const k = (lo + hi) >> 1; if (pos[k] < s) lo = k + 1; else hi = k; } return lo; };
  // Ausschlag: Spanne in ±0,12 s nach Abzug der Lage; robust gegen Nulllinienwandern
  const span = (a, b) => { let lo = Infinity, hi = -Infinity; for (let k = Math.max(0, a); k < Math.min(x.length, b); k++) { if (x[k] < lo) lo = x[k]; if (x[k] > hi) hi = x[k]; } return hi - lo; };
  for (let i = 0; i < R.length; i++) {
    if (!(R[i] >= PAUSE_MS && R[i] >= PAUSE_REL * m)) continue;
    const t = rr.t_ms[i] / 1000, s = R[i] / 1000, e = t * map.scale + map.lag, b = e - s * map.scale;
    let state = 'offen';
    const lost = rr.contact_supported?.[i] === 1 && rr.contact_detected?.[i] === 0;
    const k0 = at(b - 0.2), k1 = at(e + 0.2);
    if (!lost && x.length && k1 < x.length && k1 - k0 >= 0.97 * (s + 0.4) * fs) {
      const r0 = span(at(b) - half, at(b) + half), r1 = span(at(e) - half, at(e) + half), ref = Math.min(r0, r1);
      // T-Welle nach dem ersten und P-Welle vor dem zweiten Schlag auslassen
      let big = 0; for (let k = at(b + 0.45); k < at(e - 0.3); k += Math.max(1, half >> 1)) big = Math.max(big, span(k - (half >> 1), k + (half >> 1)));
      state = !(ref > 0) || Math.max(r0, r1) > 4 * ref ? 'offen' : big <= PAUSE_MAX_AMP * ref ? 'pause' : 'uebersehen';
    }
    out.push({ i, t, s, state });
  }
  return out;
}

const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
/** Hinweis zu bestätigten Pausen; ohne solche null */
export function heartPauseMsg(pauses) {
  const p = pauses.filter((x) => x.state === 'pause'); if (!p.length) return null;
  const m = p.reduce((a, x) => (x.s > a.s ? x : a));
  return `${p.length === 1 ? 'Eine Pause' : `${p.length} Pausen`} im Herzschlag, ${p.length === 1 ? '' : 'die längste '}${fmt(m.s, 1)} s bei ${mmss(m.t)}. Im EKG ist in dieser Zeit kein Herzschlag zu sehen. `
    + (m.s >= 3 ? 'Pausen ab 3 s bitte ärztlich abklären lassen.' : 'Einzelne kurze Pausen können harmlos sein. Kommen sie wieder, ärztlich ansehen lassen.')
    + ' Mit Schwindel oder Schwarzwerden bald abklären, bei Ohnmacht 112. Keine Diagnose.';
}
/** Hinweis zu Serien schneller Schläge; ohne solche null */
export function runMsg(runs, tMs) {
  if (!runs.length) return null;
  const m = runs.reduce((a, x) => (x.n > a.n ? x : a));
  return `${runs.length === 1 ? 'Eine plötzliche Folge schneller Schläge' : `${runs.length} plötzliche Folgen schneller Schläge`}: ${runs.length === 1 ? '' : 'die längste mit '}${m.n} Schläge${runs.length === 1 ? '' : 'n'}, etwa ${fmt(60000 / m.rr)}/min, bei ${mmss(tMs[m.i] / 1000)}. `
    + 'Das kann eine Bewegung, eine Störung oder eine kurze Rhythmusstörung sein. Kommt es wieder oder spürst du Herzrasen, das EKG an dieser Stelle ärztlich ansehen lassen. Mit Brustschmerz, Atemnot oder Ohnmacht: 112. Keine Diagnose.';
}
