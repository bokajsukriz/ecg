// Geh-Auswertung, entspricht walk_analysis() und analyse_walk() in reference/kardio_report.py (Version 3).
import { F, cumsum, interp, mean, median, polyfit1, corrcoef, isNum } from './num.js';
import { dfaAlpha1, detrendRr, gapMask } from './hrv.js';
import { fmt, f0 } from './format.js';

/** DFA α1 ≈ erste ventilatorische Schwelle (VT1), Rogers et al. 2021 */
export const WALK_ALPHA_THR = 0.75;
/** α1-Fenster mit mehr korrigierten Schlägen (%) gelten als unsicher (Rogers et al. 2021, Sensors 21:821) */
export const WALK_SAFE_PCT = 3;
/** Spitze: ein 10-s-Fenster gilt als gestört, wenn ein korrigierter Schlag bis zu so viele s neben ihm endet (Interpolation) */
export const PEAK_MARGIN_S = 1;
/**
 * Pause unterwegs (automatisch): ab PAUSE.after s Gehzeit mindestens PAUSE.min s am Stück, in denen das 10-s-Mittel mehr als
 * PAUSE.drop /min unter dem Median der Gehzeit liegt. Pausen fallen aus dem Hauptabschnitt und aus den α1-Fenstern (Fenster mit
 * mehr als PAUSE.winMax s Pause werden verworfen). Gesetzte Pausen (Marker pause_start/pause_end) haben Vorrang.
 */
export const PAUSE = { after: 120, min: 30, drop: 12, winMax: 20 };
/** Viele Störungen beim Gehen/bei Aktivität: mehr als so viel % korrigierte Schläge … */
export const NOISY_PCT = 1;
/** … oder mehr als so viel % der α1-Fenster unbrauchbar (über WALK_SAFE_PCT korrigiert) */
export const NOISY_WIN_PCT = 30;

/** pandas rolling(w, center=True, min_periods=1).mean(): Fenster [i − ⌊w/2⌋, i − ⌊w/2⌋ + w − 1]; NaN wird wie bei
 *  pandas übergangen (Mittel der gültigen Werte, NaN wenn keiner) */
export function rollingMeanCenter(a, w) {
  const n = a.length, o = new Float64Array(n), c = new Float64Array(n), k = new Float64Array(n);
  let s = 0, m = 0;
  for (let i = 0; i < n; i++) { if (Number.isFinite(a[i])) { s += a[i]; m++; } c[i] = s; k[i] = m; }
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - Math.floor(w / 2)), hi = Math.min(n - 1, i - Math.floor(w / 2) + w - 1);
    const cnt = k[hi] - (lo > 0 ? k[lo - 1] : 0);
    o[i] = cnt ? (c[hi] - (lo > 0 ? c[lo - 1] : 0)) / cnt : NaN;
  }
  return o;
}

/**
 * 1-s-Raster des Pulses aus der bereinigten Folge. Schläge in Signallücken (gapMask) fließen nicht ein; Rasterpunkte
 * innerhalb einer Lücke sind NaN (werden weder gemittelt noch gezeichnet).
 */
export function hrGrid(t, hr, mask) {
  const nG = Math.floor(t[t.length - 1]) + 1;
  const tg = Float64Array.from({ length: nG }, (_, i) => i);
  if (!mask || !mask.some((v) => v)) return { tg, hrG: interp(tg, t, hr) };
  const keep = []; for (let i = 0; i < t.length; i++) if (!mask[i]) keep.push(i);
  const hrG = interp(tg, Float64Array.from(keep, (i) => t[i]), Float64Array.from(keep, (i) => hr[i]));
  for (let j = 0; j < t.length; j++) {
    if (!mask[j] || (j > 0 && mask[j - 1])) continue;
    let e = j; while (e + 1 < t.length && mask[e + 1]) e++;
    const a = t[j] - 60 / hr[j], b = t[e];
    for (let g = Math.max(0, Math.floor(a) + 1); g < nG && g < b; g++) hrG[g] = NaN;
  }
  return { tg, hrG };
}

/**
 * rr: { t_ms, rr_ms } (Rohfolge), rrClean: bereinigte Abstände, art: { ectopic, missed, extra, longshort },
 * walkEnd: Sekunde ab Aufnahmebeginn, hrLimit: Pulsgrenze oder null, pauses: gesetzte Pausen [[Beginn, Ende], …] in s oder null
 */
export function walkAnalysis(rr, rrCleanIn, artIn, walkEndIn, hrLimit = null, { pauses: manualPauses = null } = {}) {
  const rrClean = F(rrCleanIn);
  const t = cumsum(rrClean).map((v) => v / 1000);
  const hr = rrClean.map((v) => 60000 / v);
  const gmask = gapMask(rr, rrClean);
  // Störungen am Anfang (Kontakt noch nicht stabil): ausgewertet wird erst ab dem ersten stabilen Lauf; die Zeitachse bleibt
  const st = stableStart(rr), startS = st.t_s, art = artFrom(artIn, st.idx);
  const { tg, hrG } = hrGrid(t, hr, gmask);
  const nG = tg.length;
  for (let i = 0; i < nG && tg[i] < startS; i++) hrG[i] = NaN;
  const roll10 = rollingMeanCenter(hrG, 10);
  for (let i = 0; i < nG && tg[i] < startS; i++) roll10[i] = NaN; // vor dem stabilen Start auch kein 10-s-Mittel
  const tLast = tg[nG - 1];
  const walkEnd = Math.min(walkEndIn, tLast);
  const meanIn = (a, b, skip = null) => {
    let s = 0, k = 0;
    for (let i = 0; i < nG; i++) if (tg[i] >= a && tg[i] < b && Number.isFinite(hrG[i]) && !(skip && skip[i])) { s += hrG[i]; k++; }
    return k ? s / k : NaN;
  };
  const pauses = findPauses(tg, hrG, roll10, walkEnd, manualPauses);
  const inPause = new Uint8Array(nG);
  for (const p of pauses) for (let i = 0; i < nG; i++) if (tg[i] >= p.start_s && tg[i] < p.end_s) inPause[i] = 1;
  const minutes = [];
  // Eine angefangene letzte Minute zählt erst ab 30 s (App 2.2; kardio_report.py v3 zählt jede angefangene Minute)
  for (let m = 0; m < Math.ceil(walkEnd / 60); m++) {
    if (m > 0 && walkEnd - 60 * m < 30) break;
    minutes.push({ minute: m + 1, hr: meanIn(60 * m, Math.min(60 * (m + 1), walkEnd)) });
  }
  const steadyStart = walkEnd >= 420 ? 300 : walkEnd >= 180 ? 120 : 0;
  // markierte (korrigierte) Schläge auf der Roh-Zeitachse t_ms
  const flagged = [...new Set([...art.ectopic, ...art.missed, ...art.extra, ...art.longshort, ...(art.contact || [])])].sort((a, b) => a - b);
  const tFlag = flagged.filter((i) => i < rr.t_ms.length).map((i) => rr.t_ms[i] / 1000);
  // Spitze: höchstes 10-s-Mittel aus Fenstern ohne korrigierten Schlag (ein Artefakt hebt das Mittel sonst um mehrere Schläge/min);
  // gibt es keines, wie bisher aus allen Fenstern, dann als unsicher markiert
  let peak = -Infinity, peakAll = -Infinity, above = 0;
  for (let i = 0; i < nG; i++) {
    if (!(tg[i] < walkEnd) || !Number.isFinite(roll10[i])) continue;
    if (roll10[i] > peakAll) peakAll = roll10[i];
    if (hrLimit && roll10[i] > hrLimit) above++;
    if (roll10[i] > peak && !tFlag.some((x) => x > tg[i] - 5 - PEAK_MARGIN_S && x < tg[i] + 4 + PEAK_MARGIN_S)) peak = roll10[i];
  }
  const peakUnsure = !Number.isFinite(peak) && Number.isFinite(peakAll);
  if (peakUnsure) peak = peakAll;
  const res = {
    walk_s: walkEnd, steady_start_s: steadyStart, minutes, hr_steady: meanIn(steadyStart, walkEnd, inPause), hr_peak10: Number.isFinite(peak) ? peak : NaN, pauses,
    hr_peak10_unsure: peakUnsure, hr_mean: meanIn(0, walkEnd), hr_limit: hrLimit || null, time_above_s: hrLimit ? above : NaN,
  };
  // Erholung: Puls der letzten 10 s vor dem Stehenbleiben minus Puls 50–60 s bzw. 110–120 s danach
  const endHr = meanIn(walkEnd - 10, walkEnd);
  const have = (s) => tLast >= walkEnd + s;
  res.hr_end = endHr;
  res.hrr60 = have(60) ? endHr - meanIn(walkEnd + 50, walkEnd + 60) : NaN;
  res.hrr120 = have(120) ? endHr - meanIn(walkEnd + 110, walkEnd + 120) : NaN;
  // korrigierte Schläge dort, wo die Erholung gemessen wird: letzte 10 s vor dem Stehenbleiben oder 50–60 s danach
  res.rec_disturbed = tFlag.some((x) => (x >= walkEnd - 10 && x < walkEnd) || (x >= walkEnd + 50 && x < walkEnd + 60));
  // Ende der Erholung: Puls und RMSSD der letzten 60 s, wenn sie frühestens 30 s nach dem Stehenbleiben beginnen
  res.rec60 = null;
  const tEndAll = t[t.length - 1];
  if (tEndAll - 60 >= walkEnd + 30) {
    const idx = []; for (let i = 0; i < t.length; i++) if (t[i] > tEndAll - 60) idx.push(i);
    if (idx.length >= 20) {
      const seg = idx.map((i) => rrClean[i]), sd = detrendRr(seg);
      let ss = 0; for (let i = 1; i < sd.length; i++) ss += (sd[i] - sd[i - 1]) ** 2;
      res.rec60 = { start_s: tEndAll - 60, hr: 60000 / mean(Float64Array.from(seg)), rmssd: Math.sqrt(ss / (sd.length - 1)) };
    }
  }
  // DFA α1 in 2-min-Fenstern alle 30 s; Fenster mit > 3 % markierten Schlägen gelten als unsicher
  const windows = [];
  const stop = walkEnd - 120 + 1e-9;
  for (let k = 0; k * 30 < stop; k++) {
    const s0 = k * 30;
    const idx = []; for (let i = 0; i < t.length; i++) if (t[i] >= s0 && t[i] < s0 + 120 && t[i] - rrClean[i] / 1000 >= startS - 1e-9) idx.push(i);
    if (idx.length < 50) continue;
    if (pauses.reduce((acc, p) => acc + Math.max(0, Math.min(p.end_s, s0 + 120) - Math.max(p.start_s, s0)), 0) > PAUSE.winMax) continue;
    const nArt = tFlag.filter((x) => x >= s0 && x < s0 + 120).length;
    windows.push({ t_mid: s0 + 60, alpha: dfaAlpha1(detrendRr(idx.map((i) => rrClean[i]))), hr: mean(Float64Array.from(idx, (i) => hr[i])), artifact_pct: (100 * nArt) / idx.length });
  }
  res.windows = windows;
  const ok = windows.filter((x) => x.artifact_pct <= WALK_SAFE_PCT);
  let steady = ok.filter((x) => x.t_mid - 60 >= steadyStart);
  if (!steady.length) steady = ok;
  res.alpha_median = steady.length ? median(steady.map((x) => x.alpha)) : NaN;
  res.alpha_min = ok.length ? Math.min(...ok.map((x) => x.alpha)) : NaN;
  res.alpha_below_share = ok.length ? (100 * ok.filter((x) => x.alpha < WALK_ALPHA_THR).length) / ok.length : NaN;
  // nicht überlappende sichere Fenster unter der Schwelle (Fensterbeginn ≥ 120 s nach dem zuletzt gezählten)
  let nInd = 0, last = -Infinity;
  for (const x of ok) if (x.alpha < WALK_ALPHA_THR && x.t_mid >= last + 120) { nInd++; last = x.t_mid; }
  res.alpha_below_indep = nInd;
  res.alpha_n_ok = ok.length; res.alpha_n_all = windows.length;
  // Schwellenpuls: Regression α1 gegen Puls über alle sicheren Fenster, Puls bei α1 = 0,75
  res.hr_at_thr = NaN; res.hr_at_thr_r2 = NaN;
  if (ok.length >= 4) {
    const x = ok.map((v) => v.hr), y = ok.map((v) => v.alpha);
    if (Math.max(...x) - Math.min(...x) >= 5) {
      const [b, a] = polyfit1(x, y);
      const r2 = corrcoef(x, y) ** 2;
      if (b < 0 && r2 >= 0.5) {
        const h = (WALK_ALPHA_THR - a) / b;
        if (Math.min(...x) - 5 <= h && h <= Math.max(...x) + 5) res.hr_at_thr = h;
        res.hr_at_thr_r2 = r2;
      }
    }
  }
  res.start_idx = st.idx; res.start_s = startS;
  res.grid_t = tg; res.grid_hr = hrG; res.grid_roll10 = roll10;
  return res;
}

/** Pausen: gesetzte (Vorrang) oder automatisch erkannte; → [{ start_s, end_s, hr, source: 'gesetzt' | 'auto' }] */
export function findPauses(tg, hrG, roll10, walkEnd, manual = null) {
  const nG = tg.length, out = [];
  const hrIn = (a, b) => { let s = 0, k = 0; for (let i = 0; i < nG; i++) if (tg[i] >= a && tg[i] < b && Number.isFinite(hrG[i])) { s += hrG[i]; k++; } return k ? s / k : NaN; };
  if (manual && manual.length) {
    for (const [a, b] of manual) {
      const s0 = Math.max(0, a), e0 = Math.min(b, walkEnd);
      if (e0 > s0) out.push({ start_s: s0, end_s: e0, hr: hrIn(s0, e0), source: 'gesetzt' });
    }
    return out;
  }
  const w = []; for (let i = 0; i < nG; i++) if (tg[i] < walkEnd && Number.isFinite(roll10[i])) w.push(roll10[i]);
  if (!w.length) return out;
  const thr = median(w) - PAUSE.drop;
  let run = -1;
  for (let i = 0; i <= nG; i++) {
    const c = i < nG && tg[i] >= PAUSE.after && tg[i] < walkEnd && Number.isFinite(roll10[i]) && roll10[i] < thr;
    if (c && run < 0) run = i;
    if (!c && run >= 0) {
      if (i - run >= PAUSE.min) out.push({ start_s: tg[run], end_s: tg[i - 1] + 1, hr: hrIn(tg[run], tg[i - 1] + 1), source: 'auto' });
      run = -1;
    }
  }
  return out;
}

/** gesetzte Pausen aus markers.csv (pause_start/pause_end, t in s auf der RR-Achse); offene Pause bis zum Ende des Gehens */
export function pausesOf(markers, walkEnd = Infinity) {
  if (!markers || !markers.header) return [];
  const jl = markers.header.indexOf('label'), jt = markers.header.indexOf('t_ms');
  if (jl < 0 || jt < 0) return [];
  const ev = markers.rows.map((r) => ({ lab: (r[jl] || '').trim(), t: Number(r[jt]) / 1000 }))
    .filter((e) => (e.lab === 'pause_start' || e.lab === 'pause_end') && Number.isFinite(e.t)).sort((a, b) => a.t - b.t);
  const out = []; let open = null;
  for (const e of ev) {
    if (e.lab === 'pause_start' && open == null) open = e.t;
    else if (e.lab === 'pause_end' && open != null) { if (e.t > open) out.push([open, e.t]); open = null; }
  }
  if (open != null && walkEnd > open) out.push([open, walkEnd]);
  return out;
}
/** Satz zu einer Pause */
export const pauseMsg = (p, activity = false) => `Pause${activity ? '' : ' unterwegs'} von Minute ${fmt(p.start_s / 60, 1)} bis ${fmt(p.end_s / 60, 1)} (Puls um ${f0(p.hr)})${p.source === 'gesetzt' ? ', mit „Pause“ gesetzt' : ''}; aus ${activity ? 'α1' : 'Hauptabschnitt und α1'} herausgenommen.`;

/** Stabiler Start: erster Lauf von START_RUN Roh-Schlägen, die alle innerhalb ±START_TOL ihres Medians liegen */
export const START_RUN = 10, START_TOL = 0.2;
/** → { idx: erster ausgewerteter Roh-Schlag, t_s: dessen Beginn in s (Gurtzeit) }; ohne stabilen Lauf ab 0 */
export function stableStart(rr) {
  const x = rr.rr_ms, n = x.length;
  for (let i = 0; i + START_RUN <= n; i++) {
    const w = Array.from(x.slice(i, i + START_RUN)), m = median(w);
    if (w.every((v) => Math.abs(v - m) <= START_TOL * m)) return { idx: i, t_s: i ? (rr.t_ms[i] - x[i]) / 1000 : 0 };
  }
  return { idx: 0, t_s: 0 };
}
/** Hinweis, wenn der Anfang nicht ausgewertet wurde */
export const startNote = (W) => (W.start_s > 0 ? `Ausgewertet ab Sekunde ${f0(W.start_s)}: Davor war das Signal noch nicht stabil (Gurtkontakt), diese Schläge zählen nicht.` : '');
/** Markierungen ab Roh-Schlag i0 (davor wird nichts ausgewertet) */
export function artFrom(art, i0) {
  if (!i0) return art;
  const f = (a) => (a || []).filter((i) => i >= i0);
  return { ...art, ectopic: f(art.ectopic), missed: f(art.missed), extra: f(art.extra), longshort: f(art.longshort), contact: f(art.contact) };
}

/** Gehende Aufnahme? (wie analyse() im Referenzskript) */
export const isWalk = (meta) => meta.protocol === 'gehen' || meta.posture === 'gehend';

/** Gehende-Ende-Sekunde: aus den Metadaten, sonst Dauer minus 120 s (mindestens 80 %) */
export function walkEndOf(meta, rrClean) {
  const total = rrClean.reduce((a, b) => a + b, 0) / 1000;
  return Number(meta.walk_end_seconds) || Math.max(total - 120, total * 0.8);
}

/** Bewegung (E-04): Extraschlag-Muster direkt neben einem Erkennungsfehler (±3 Schläge) sind meist Störungen und zählen
 *  nicht als Extraschlag (korrigiert werden sie trotzdem). Gibt die gezählten Indizes zurück. */
export const MOVE_ECTO_NEAR = 3;
export function movingEctopic(art) {
  const err = [...art.missed, ...art.extra];
  return art.ectopic.filter((i) => !err.some((j) => Math.abs(i - j) <= MOVE_ECTO_NEAR));
}
/**
 * Störungen beim Gehen und bei Aktivitäten (vermutlich schlechter Gurtkontakt): mehr als NOISY_PCT % der Schläge
 * korrigiert oder mehr als NOISY_WIN_PCT % der α1-Fenster unbrauchbar. idx: berücksichtigte Roh-RR.
 * → { noisy, n (korrigierte Schläge), pct, win_pct }
 */
export function walkNoise(W, art, idx) {
  const fl = new Set([...art.ectopic, ...art.missed, ...art.extra, ...art.longshort, ...(art.contact || [])]);
  let n = 0; for (const i of idx) if (fl.has(i)) n++;
  const pct = idx.length ? (100 * n) / idx.length : 0;
  const winPct = W.alpha_n_all ? (100 * (W.alpha_n_all - W.alpha_n_ok)) / W.alpha_n_all : 0;
  return { noisy: pct > NOISY_PCT || winPct > NOISY_WIN_PCT, n, pct, win_pct: winPct };
}
export const noisyMsg = (n) => `Viele Störungen (${n} ${n === 1 ? 'Schlag' : 'Schläge'}): vermutlich schlechter Gurtkontakt. Auffällige Schläge nicht als Extraschläge werten; Spitze und α1 unsicher. Tipp: Elektroden anfeuchten, Gurt enger.`;
/** Extraschlag-Muster bei vielen Störungen: als Störungen ausgewiesen, nicht als Extraschläge gezählt */
export const noisyEctoMsg = (n) => (!n ? '' : n === 1
  ? '1 Abstand mit Extraschlag-Muster wird bei diesen Störungen als Störung gezählt, nicht als Extraschlag.'
  : `${n} Abstände mit Extraschlag-Muster werden bei diesen Störungen als Störungen gezählt, nicht als Extraschläge.`);

/** Satz zu den nicht gezählten auffälligen Abständen (leer bei 0) */
export const oddMsg = (n) => (!n ? '' : n === 1
  ? '1 weiterer auffälliger Abstand direkt neben einem Erkennungsfehler (vermutlich Bewegungsstörung) wurde korrigiert, aber nicht als Extraschlag gezählt.'
  : `${n} weitere auffällige Abstände direkt neben Erkennungsfehlern (vermutlich Bewegungsstörungen) wurden korrigiert, aber nicht als Extraschläge gezählt.`);

/** Erholung im Stehen (ältere Aufnahmen ohne Angabe: stehend) mit einer Änderung nach 1 min zwischen −5 und +5/min */
export const REC_FLAT = 5;
export const recStandingFlat = (W, posture) => (posture == null || posture === 'stehend') && Number.isFinite(W.hrr60) && Math.abs(W.hrr60) <= REC_FLAT;
export const REC_STANDING_MSG = 'Im Stehen fällt der Puls oft kaum, weil die Wadenmuskeln nicht mehr pumpen und der Kreislauf das Stehen ausgleichen muss. Für die Erholung selbst ist Sitzen aussagekräftiger.';

/** Klartext wie analyse_walk() */
export function walkMessages(W, hrLimit, nEcto, nErr, recoveryPosture = null, nOdd = 0, noise = null) {
  const msgs = [];
  msgs.push(`${f0(W.walk_s / 60)} Minuten gegangen, Puls im Hauptabschnitt ${f0(W.hr_steady)}, Spitze ${f0(W.hr_peak10)}${W.hr_peak10_unsure ? ' (unsicher)' : ''}.`);
  if (noise?.noisy) msgs.push(noisyMsg(noise.n));
  for (const p of W.pauses || []) msgs.push(pauseMsg(p));
  if (hrLimit) {
    msgs.push(W.time_above_s === 0 ? `Die ganze Zeit unter deiner Grenze von ${f0(hrLimit)}.`
      : `Etwa ${fmt(W.time_above_s / 60, 1)} Minuten über deiner Grenze von ${f0(hrLimit)}.`);
  }
  if (!Number.isNaN(W.alpha_median)) {
    if (W.alpha_min >= WALK_ALPHA_THR) msgs.push(`DFA α1 blieb über 0,75 (Median ${fmt(W.alpha_median, 2)}): Das zeigt nicht, dass du die Belastung verträgst. Entscheidend ist, wie es dir in den nächsten 3 Tagen geht.`);
    else if (W.alpha_below_indep >= 2 || W.alpha_median < WALK_ALPHA_THR) msgs.push(`DFA α1 fiel zeitweise unter 0,75 (Minimum ${fmt(W.alpha_min, 2)}, ${fmt(W.alpha_below_share)} % der Fenster): Die Belastung erreichte vermutlich zeitweise VT1 oder lag darüber.`);
    else msgs.push(`DFA α1 lag nur in einem 2-min-Abschnitt unter 0,75 (Minimum ${fmt(W.alpha_min, 2)}, Median ${fmt(W.alpha_median, 2)}). Ein einzelner Abschnitt ist zu unsicher für eine Aussage über VT1.`);
    if (W.alpha_n_ok < W.alpha_n_all) msgs.push(`α1 aus ${W.alpha_n_ok} von ${W.alpha_n_all} 2-min-Fenstern; die übrigen hatten mehr als ${WALK_SAFE_PCT} % korrigierte Schläge.`);
    if (!Number.isNaN(W.hr_at_thr)) msgs.push(`Geschätzter Puls bei α1 = 0,75: etwa ${f0(W.hr_at_thr)} (nur Orientierung, nicht für Menschen nach Infekten geprüft).`);
  }
  if (!Number.isNaN(W.hrr60)) {
    // hrr = Puls am Ende minus Puls danach: positiv = Abfall, negativ = Anstieg (oft eine Störung am Ende des Gehens)
    const chg = (v, lab) => (Math.abs(v) < 0.5 ? `${lab} kaum verändert` : `${lab} um ${f0(Math.abs(v))} ${v > 0 ? 'gefallen' : 'gestiegen'}`);
    // Störungs-Satz nur, wenn dort, wo gemessen wird, korrigierte Schläge liegen
    const rise = W.hrr60 <= -0.5 || W.hrr120 <= -0.5;
    msgs.push(`Nach dem Stehenbleiben: Puls ${chg(W.hrr60, 'nach 1 Minute')}` + (!Number.isNaN(W.hrr120) ? `, ${chg(W.hrr120, 'nach 2 Minuten')}.` : '.')
      + (rise && W.rec_disturbed ? ' Ein Anstieg nach dem Stehenbleiben ist ungewöhnlich; oft verfälscht eine Messstörung am Ende des Gehens den Ausgangswert.' : ''));
    if (!(rise && W.rec_disturbed) && recStandingFlat(W, recoveryPosture)) msgs.push(REC_STANDING_MSG);
  }
  if (W.rec60) msgs.push(`Letzte Minute der Erholung: Puls ${f0(W.rec60.hr)}, RMSSD ${f0(W.rec60.rmssd)} ms.`);
  if (!Number.isNaN(W.hrr60) && (recoveryPosture === 'sitzend' || recoveryPosture === 'liegend')) {
    msgs.push(`Erholung im ${recoveryPosture === 'sitzend' ? 'Sitzen' : 'Liegen'}: Der Pulsabfall enthält den Lagewechsel und ist nicht mit Erholung im Stehen vergleichbar.`);
  }
  msgs.push(...ectoMsgs(nEcto, nOdd, nErr, noise));
  return msgs;
}

/** Sätze zu Extraschlägen und Erkennungsfehlern (Gehen und Aktivität); bei vielen Störungen kein Extraschlag gezählt */
export function ectoMsgs(nEcto, nOdd, nErr, noise = null) {
  const out = [];
  if (noise?.noisy) { const m = noisyEctoMsg(nEcto + nOdd); if (m) out.push(m); }
  else {
    out.push(!nEcto ? 'Kein typisches Extraschlag-Muster gefunden.' : `${nEcto === 1 ? '1 Extraschlag' : `${nEcto} Extraschläge`} erkannt und herausgerechnet.`);
    if (nOdd) out.push(oddMsg(nOdd));
  }
  if (nErr) out.push(`${nErr} Erkennungsfehler korrigiert.`);
  return out;
}

/** Kompakte Fassung für Speicherung und Grafiken (keine 1-s-Raster mit tausenden Punkten doppelt) */
export function walkSummary(W) {
  const nz = (v) => (isNum(v) ? v : null);
  return {
    walk_s: W.walk_s, steady_start_s: W.steady_start_s, minutes: W.minutes.map((m) => ({ minute: m.minute, hr: nz(m.hr) })),
    hr_steady: nz(W.hr_steady), hr_peak10: nz(W.hr_peak10), hr_peak10_unsure: !!W.hr_peak10_unsure, hr_mean: nz(W.hr_mean), hr_limit: W.hr_limit,
    time_above_s: nz(W.time_above_s), hr_end: nz(W.hr_end), hrr60: nz(W.hrr60), hrr120: nz(W.hrr120), rec_disturbed: !!W.rec_disturbed,
    windows: W.windows.map((w) => ({ t_mid: w.t_mid, alpha: nz(w.alpha), hr: nz(w.hr), artifact_pct: w.artifact_pct })),
    alpha_median: nz(W.alpha_median), alpha_min: nz(W.alpha_min), alpha_below_share: nz(W.alpha_below_share), alpha_below_indep: W.alpha_below_indep,
    hr_at_thr: nz(W.hr_at_thr), hr_at_thr_r2: nz(W.hr_at_thr_r2),
    start_s: W.start_s || 0,
    rec60: W.rec60 ? { start_s: W.rec60.start_s, hr: nz(W.rec60.hr), rmssd: nz(W.rec60.rmssd) } : null,
    pauses: (W.pauses || []).map((p) => ({ start_s: p.start_s, end_s: p.end_s, hr: nz(p.hr), source: p.source })),
    grid: { t: Array.from(W.grid_t), roll10: Array.from(W.grid_roll10, (v) => Math.round(v * 100) / 100) },
  };
}
