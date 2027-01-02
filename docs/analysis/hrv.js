// HRV-Kennzahlen aus RR-Abständen, Portierung von reference/kardio_report.py (Abschnitt RR / HRV).
import { F, mean, std, median, diff, cumsum, argmax, roundHalfEven, polyfit1, cubicSplineNatural, interp, arange, max, min } from './num.js';
import { fmt, f0 } from './format.js';
import { welch, detrendLinear } from './signal.js';
import { fixpeaksKubios } from './fixpeaks.js';

export const PNS_REF = { mean_rr: [926, 90], rmssd: [42, 15], sd1n: [32, 16] };
export const SNS_REF = { mean_hr: [64.79, 6.36], si_sqrt: [9.66, 2.59], sd2n: [68, 16] };
export const NUNAN = { ibi: [926, 90], sdnn: [50, 16], rmssd: [42, 15], lf: [519, 291], lfnu: [52, 10], hfnu: [40, 10] };

/** Extraschlag-Muster: Index des kurzen Intervalls */
export function findExtrasystoles(rr, prem = 0.80, pause = 1.05) {
  const out = [];
  for (let i = 1; i < rr.length - 1; i++) {
    const ctx = [];
    for (let k = Math.max(0, i - 6); k < i - 1; k++) ctx.push(rr[k]);
    for (let k = i + 2; k < Math.min(rr.length, i + 7); k++) ctx.push(rr[k]);
    if (ctx.length < 4) continue;
    const med = median(ctx);
    if (rr[i - 1] > 0.9 * med && rr[i] < prem * med && rr[i + 1] > pause * med) out.push(i);
  }
  return out;
}

/** Extraschläge in Folge: ab so vielen Paaren kurz–lang hintereinander (jeder zweite Schlag zu früh); so weit darf ein Paar im Mittel vom mittleren Paar abweichen */
export const ALT_MIN = 3, ALT_TOL = 0.15;
/**
 * find_runs(): Extraschläge, die findExtrasystoles nicht sieht, weil im Umfeld kein normaler Rhythmus bleibt: jeder zweite Schlag zu früh
 * (mindestens ALT_MIN Paare kurz–lang) und zwei zu frühe Schläge direkt hintereinander mit Pause danach (zusammen etwa so lang wie drei normale, sonst ist ein Schlag doppelt gezählt). → [[Beginn, Zahl der Abstände], …]
 */
export function findRuns(rr, ecto = [], prem = 0.80, pause = 1.05) {
  const out = [], n = rr.length, used = new Uint8Array(n), take = (i, k) => { out.push([i, k]); used.fill(1, i, i + k); };
  for (let i = 0; i + 1 < n; i++) {
    const m = []; while (i + 2 * m.length + 1 < n && rr[i + 2 * m.length] < (prem / pause) * rr[i + 2 * m.length + 1]) m.push((rr[i + 2 * m.length] + rr[i + 2 * m.length + 1]) / 2);
    if (m.length < ALT_MIN) continue;
    const mid = median(m), bad = m.findIndex((v) => Math.abs(v / mid - 1) > ALT_TOL), k = bad < 0 ? m.length : bad;
    if (k < ALT_MIN) continue;
    for (let j = 0; j < k; j++) take(i + 2 * j, 2);
    i += 2 * k - 1;
  }
  for (const i of ecto) if (!used[i] && !used[i + 1]) used[i] = used[i + 1] = 1;
  for (let i = 1; i + 2 < n; i++) {
    if (used[i] || used[i + 1] || used[i + 2]) continue;
    const ctx = [...rr.slice(Math.max(0, i - 6), i - 1), ...rr.slice(i + 3, i + 8)]; if (ctx.length < 4) continue;
    const med = median(ctx);
    if (rr[i - 1] > 0.9 * med && rr[i] < prem * med && rr[i + 1] < prem * med && rr[i + 2] > pause * med && Math.abs(rr[i] + rr[i + 1] + rr[i + 2] - 3 * med) < 0.5 * med) take(i, 3);
  }
  return out.sort((a, b) => a[0] - b[0]);
}
/** Ab dem so Vielfachen des Umfelds fehlen mindestens zwei Schläge, über SPLIT_MAX ist es eine lange Lücke, die gapMask und der Hinweis zur Messqualität abdecken; Umfeld: so viele Abstände davor und danach */
export const SPLIT_MIN = 2.5, SPLIT_MAX = 5.5, SPLIT_CTX = 5;
/** split_missed(): Abstände, in denen zwei oder mehr Schläge fehlen, in gleiche Teile zerlegen (einen fehlenden ergänzt die Kubios-Methode). → { rr, src (Index davor), missed } */
export function splitMissed(rr) {
  const out = [], src = [], missed = [];
  for (let i = 0; i < rr.length; i++) {
    const ctx = [...rr.slice(Math.max(0, i - SPLIT_CTX), i), ...rr.slice(i + 1, i + 1 + SPLIT_CTX)], q = ctx.length >= 4 ? rr[i] / median(ctx) : 1, k = q >= SPLIT_MIN && q < SPLIT_MAX ? Math.max(3, roundHalfEven(q)) : 1;
    if (k > 1) missed.push(i);
    for (let j = 0; j < k; j++) { out.push(rr[i] / k); src.push(i); }
  }
  return { rr: F(out), src, missed };
}

/** artifact_check(): { art: {missed, extra, ectopic, longshort}, rrClean } */
export function artifactCheck(rrMs) {
  const { rr, src, missed: lost } = splitMissed(F(rrMs));
  const ecto = findExtrasystoles(rr), runs = findRuns(rr, ecto), inRun = new Set(runs.flatMap(([i, k]) => Array.from({ length: k }, (_, j) => i + j)));
  for (const i of ecto) if (!inRun.has(i) && !inRun.has(i + 1)) rr[i] = rr[i + 1] = (rr[i] + rr[i + 1]) / 2;
  for (const [i, k] of runs) rr.fill(mean(rr.slice(i, i + k)), i, i + k);
  const early = [...new Set([...ecto.filter((i) => !inRun.has(i)), ...runs.flatMap(([i, k]) => (k === 3 ? [i, i + 1] : [i]))])];
  const cs = cumsum(rr);
  const peaks = [0, ...Array.from(cs, (v) => roundHalfEven(v))];
  const first = fixpeaksKubios(peaks, { samplingRate: 1000, iterative: false }).artifacts;
  const clean = fixpeaksKubios(peaks, { samplingRate: 1000, iterative: true }).peaks;
  const toRr = (idx) => [...new Set(idx.filter((i) => i >= 1 && i <= rr.length).map((i) => src[i - 1]))].sort((a, b) => a - b);
  const res = { missed: [...new Set([...toRr(first.missed || []), ...lost])].sort((a, b) => a - b), extra: toRr(first.extra || []), ectopic: [...new Set(early.map((i) => src[i]))].sort((a, b) => a - b) };
  const odd = new Set([...toRr(first.longshort || []), ...toRr(first.ectopic || [])]);
  const near = new Set();
  for (const i of [...res.missed, ...res.extra, ...res.ectopic]) for (const j of [i - 1, i, i + 1, i + 2]) near.add(j);
  res.longshort = [...odd].filter((i) => !near.has(i)).sort((a, b) => a - b);
  return { art: res, rrClean: diff(clean) };
}

/** Ab mehr korrigierten Schlägen im Fenster (%) gilt die Messung als unsicher */
export const QUAL_MAX_PCT = 5;
/** RR-Lücke: Ankunft springt dauerhaft um mehr als 0,6 × Median-RR */
export const RR_GAP_FACTOR = 0.6, RR_GAP_WIN = 15, RR_GAP_RUN = 5;
/**
 * Mindestdauer des Auswertefensters je Frequenzband in s (Task Force 1996: etwa 1 min für HF, 2 min für LF; VLF erst
 * ab 5 min sinnvoll), jeweils 10 s Toleranz, weil das Fenster nach der Einschwingphase knapp unter 5 min liegen kann
 */
export const FREQ_MIN_S = { vlf: 290, lf: 110, hf: 50 };
/** Ab mehr korrigierten Schlägen (%) sind HF und LF/HF unsicher (2 Extraschläge/min ≈ 3 % heben LF/HF schon um etwa ein Viertel) */
export const FREQ_MAX_PCT = 3;

/** contact_lost(): Indizes der Schläge ohne Hautkontakt (contact_supported = 1, contact_detected = 0) */
export function contactLost(rr) {
  if (!rr.contact_supported || !rr.contact_detected) return [];
  const out = [];
  for (let i = 0; i < rr.rr_ms.length; i++) if (rr.contact_supported[i] === 1 && rr.contact_detected[i] === 0) out.push(i);
  return out;
}

/** checked_rr(): Schläge ohne Hautkontakt wie Messfehler (Wert linear aus den Nachbarn mit Kontakt), dann artifactCheck */
export function checkedRr(rr) {
  const x = F(rr.rr_ms).slice();
  const lost = contactLost(rr), ls = new Set(lost);
  const good = []; for (let i = 0; i < x.length; i++) if (!ls.has(i)) good.push(i);
  if (lost.length && good.length >= 2) {
    const v = interp(F(lost), F(good), F(good.map((i) => x[i])));
    lost.forEach((i, k) => { x[i] = v[k]; });
  }
  const res = artifactCheck(x);
  res.art.contact = lost;
  return res;
}

/**
 * rr_gap_count(): RR-Lücken ohne Verbindungsabbruch. Fehlen Herzschlag-Meldungen, läuft die Ankunftszeit (arrival_ms)
 * der Summe der RR-Abstände (t_ms) dauerhaft davon. Stufe = gleitender Median der Differenz der RR_GAP_WIN Schläge
 * danach minus der RR_GAP_WIN davor. Ein Ereignis sind mindestens RR_GAP_RUN aufeinanderfolgende Stufen über
 * 0,6 × Median-RR (Stelle: Mitte), nicht in der Nähe einer Neuverbindung (±RR_GAP_WIN Schläge), nur im Fenster idx.
 * Nicht beurteilbar (NaN): ohne arrival_ms, bei Rückstau (mehr als 3 Schläge mit gleicher Ankunftszeit) oder wenn die
 * Differenz ebenso stark fällt (Uhr stand still, App im Hintergrund) – verlorene Meldungen heben sie nur an.
 */
export function rrGapCount(rr, meta, idx) {
  const a = rr.arrival_ms, n = rr.rr_ms.length, w = RR_GAP_WIN;
  if (!a || n < 3) return NaN;
  const d = new Float64Array(n);
  for (let i = 0; i < n; i++) { d[i] = a[i] - rr.t_ms[i]; if (!Number.isFinite(d[i])) return NaN; }
  for (let i = 0; i < n;) {
    let j = i; while (j + 1 < n && a[j + 1] === a[i]) j++;
    if (j - i + 1 > 3) return NaN;
    i = j + 1;
  }
  const thr = RR_GAP_FACTOR * median(rr.rr_ms);
  const step = []; for (let k = w; k < n - w; k++) step.push(median(d.slice(k, k + w)) - median(d.slice(k - w, k)));
  const runs = (sign) => {
    const out = []; let cur = [];
    step.forEach((v, m) => {
      if (sign * v > thr) cur.push(m + w);
      else { if (cur.length >= RR_GAP_RUN) out.push(cur); cur = []; }
    });
    if (cur.length >= RR_GAP_RUN) out.push(cur);
    return out;
  };
  if (runs(-1).length) return NaN;
  const rec = [];
  for (const x of meta.warnings || []) for (const m of String(x).matchAll(/ab RR-Index (\d+)/g)) rec.push(Number(m[1]));
  const sel = new Set(idx);
  let k = 0;
  for (const g of runs(1)) {
    const p = Math.floor((g[0] + g[g.length - 1]) / 2);
    if (sel.has(p) && rec.every((r) => Math.abs(p - r) > w)) k++;
  }
  return k;
}

/**
 * Signallücke: Ein roher RR-Abstand über GAP_RR_MS heißt, dass der Gurt Schläge nicht gemeldet hat (z. B. 8 s ohne
 * Kontakt beim Aufstehen). Die Kubios-Korrektur verteilt ihn auf mehrere erfundene Schläge; diese zählen nicht als Puls.
 */
export const GAP_RR_MS = 2500;
/** Indizes der Roh-RR über GAP_RR_MS (optional nur im Fenster idx) */
export function longRrIdx(rr, idx = null) {
  const out = [], n = rr.rr_ms.length;
  for (const i of idx || Array.from({ length: n }, (_, k) => k)) if (rr.rr_ms[i] > GAP_RR_MS) out.push(i);
  return out;
}
/** Zeitspannen der Signallücken in s auf der Roh-Zeitachse t_ms: [[Beginn, Ende], …] */
export function gapSpans(rr) {
  return longRrIdx(rr).map((i) => [(rr.t_ms[i] - rr.rr_ms[i]) / 1000, rr.t_ms[i] / 1000]);
}
/** Schläge der bereinigten Folge (eigene Zeitachse), die mehr als tol s in eine Signallücke hineinreichen: 1 = Lücke */
export function gapMask(rr, rrClean, tol = 0.1) {
  const n = rrClean.length, mask = new Uint8Array(n), spans = gapSpans(rr);
  if (!spans.length) return mask;
  let e = 0;
  for (let j = 0; j < n; j++) {
    const s = e; e += rrClean[j] / 1000;
    for (const [a, b] of spans) if (e > a + tol && s < b - tol) { mask[j] = 1; break; }
  }
  return mask;
}

/**
 * quality(): Datenqualität im Auswertefenster (idx: Indizes der Roh-RR im Fenster). extraIdx: weitere Roh-RR, deren
 * Signallücken in rr_luecken mitzählen (Stehphase des Stehtests); qualitaet_unsicher bezieht sich nur auf das Fenster.
 */
export function quality(rr, meta, art, idx, extraIdx = null) {
  const contact = new Set(art.contact || []);
  const flagged = new Set([...art.ectopic, ...art.missed, ...art.extra, ...art.longshort, ...contact]);
  let nf = 0, lost = 0; for (const i of idx) { if (flagged.has(i)) nf++; if (contact.has(i)) lost++; }
  const pct = idx.length ? (100 * nf) / idx.length : NaN;
  // RR-Lücken: Sprünge der Ankunftszeit (rr_gap_count) plus Signallücken (roher Abstand über GAP_RR_MS)
  const g0 = rrGapCount(rr, meta, idx), nWin = longRrIdx(rr, idx).length;
  const nLong = extraIdx ? longRrIdx(rr, [...new Set([...idx, ...extraIdx])]).length : nWin;
  const gaps = Number.isFinite(g0) ? g0 + nLong : nLong ? nLong : NaN;
  const unsure = (Number.isFinite(pct) && pct > QUAL_MAX_PCT) || (Number.isFinite(g0) && g0 > 0) || nWin > 0 ? 1 : 0;
  const winGaps = (Number.isFinite(g0) ? g0 : 0) + nWin;
  return { korrigiert_anteil_pct: pct, rr_luecken: gaps, kontaktverlust: lost, qualitaet_unsicher: unsure, luecken_fenster: winGaps };
}

/** quality_msg(): ein Satz zur Messqualität, wenn sie unsicher ist (sonst null) */
export function qualityMsg(q) {
  if (!q.qualitaet_unsicher) return null;
  const parts = [];
  if (q.korrigiert_anteil_pct > QUAL_MAX_PCT) parts.push(`${fmt(q.korrigiert_anteil_pct, 1)} % der Schläge korrigiert`);
  if (q.rr_luecken > 0 && q.luecken_fenster !== 0) parts.push(`${q.rr_luecken} ${q.rr_luecken === 1 ? 'Lücke' : 'Lücken'} im Pulssignal ohne Verbindungsabbruch`);
  return `Messqualität eingeschränkt: ${parts.join(' und ')}. Die Werte sind nur vorsichtig mit anderen Messungen vergleichbar.`;
}

/**
 * Trendbereinigung wie Kubios (Smoothness Priors, Tarvainen et al. 2002): Der Trend der auf 4 Hz gebrachten
 * RR-Kurve ist die Lösung von (I + λ²·DᵀD)·trend = z mit der zweiten Differenz D; λ = 500 entspricht einer
 * Grenzfrequenz von etwa 0,035 Hz. Zurückgegeben wird die Schlagfolge rr − Trend(Schlagzeit) + Mittel des Trends
 * (so bleibt das RR-Mittel gleich).
 * Langsame Driften (Einschwingen, Haltungswechsel) fließen so nicht in SDNN, Stressindex, VLF und α1 ein.
 */
export const DETREND_LAMBDA = 500;
export function smoothnessPriorsTrend(zIn, lambda = DETREND_LAMBDA) {
  const z = F(zIn), n = z.length;
  if (n < 3) return z.slice();
  // A = I + λ²·DᵀD ist symmetrisch fünfbandig: Hauptdiagonale a0, Nebendiagonalen a1, a2
  const a0 = new Float64Array(n), a1 = new Float64Array(n - 1), a2 = new Float64Array(n - 2), c = [1, -2, 1], l2 = lambda * lambda;
  for (let k = 0; k < n - 2; k++) {
    for (let i = 0; i < 3; i++) a0[k + i] += c[i] * c[i];
    a1[k] += c[0] * c[1]; a1[k + 1] += c[1] * c[2]; a2[k] += c[0] * c[2];
  }
  for (let i = 0; i < n; i++) a0[i] = 1 + l2 * a0[i];
  for (let i = 0; i < n - 1; i++) a1[i] *= l2;
  for (let i = 0; i < n - 2; i++) a2[i] *= l2;
  // Band-Cholesky A = L·Lᵀ; d = Diagonale von L, e = L[i][i-1], g = L[i][i-2]
  const d = new Float64Array(n), e = new Float64Array(n), g = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (i >= 2) g[i] = a2[i - 2] / d[i - 2];
    if (i >= 1) e[i] = (a1[i - 1] - (i >= 2 ? g[i] * e[i - 1] : 0)) / d[i - 1];
    d[i] = Math.sqrt(a0[i] - e[i] * e[i] - g[i] * g[i]);
  }
  const y = new Float64Array(n), x = new Float64Array(n);
  for (let i = 0; i < n; i++) y[i] = (z[i] - (i >= 1 ? e[i] * y[i - 1] : 0) - (i >= 2 ? g[i] * y[i - 2] : 0)) / d[i];
  for (let i = n - 1; i >= 0; i--) x[i] = (y[i] - (i + 1 < n ? e[i + 1] * x[i + 1] : 0) - (i + 2 < n ? g[i + 2] * x[i + 2] : 0)) / d[i];
  return x;
}
export function detrendRr(rrIn, fs = 4.0, lambda = DETREND_LAMBDA) {
  const rr = F(rrIn);
  const t = cumsum(rr).map((v) => v / 1000);
  const ti = arange(t[0], t[t.length - 1], 1 / fs);
  if (ti.length < 3 || max(rr) === min(rr)) return rr.slice();
  const trend = smoothnessPriorsTrend(cubicSplineNatural(ti, t, rr), lambda);
  const tb = interp(t, ti, trend), m = mean(tb);
  return rr.map((v, i) => v - tb[i] + m);
}

export function timeDomain(rrIn) {
  const rr = F(rrIn), d = diff(rr);
  const rmssd = Math.sqrt(mean(d.map((v) => v * v)));
  const sdnn = std(rr, 1);
  const sd1 = Math.sqrt(0.5) * std(d, 1);
  const sd2 = Math.sqrt(Math.max(2 * sdnn ** 2 - sd1 ** 2, 0));
  const mrr = mean(rr);
  let n50 = 0; for (const v of d) if (Math.abs(v) > 50) n50++;
  return { mean_rr: mrr, puls: 60000 / mrr, rmssd, ln_rmssd: rmssd > 0 ? Math.log(rmssd) : NaN, sdnn, pnn50: (n50 / d.length) * 100, sd1, sd2, sd_ratio: sd1 / sd2 };
}

/**
 * Spektrum nach Welch: RR-Folge mit kubischem Spline (natürliche Randbedingung) auf 4 Hz gebracht, wie Kubios.
 * rrTime: Abstände für die Zeitachse (die ungefilterten), wenn rrIn trendbereinigt ist.
 */
export function spectrum(rrIn, fs = 4.0, rrTime = rrIn) {
  const rr = F(rrIn);
  const t = cumsum(F(rrTime)).map((v) => v / 1000);
  const ti = arange(t[0], t[t.length - 1], 1 / fs);
  const ri = cubicSplineNatural(ti, t, rr);
  const nper = Math.min(512, ri.length);
  const { f, p } = welch(detrendLinear(ri), fs, nper, Math.floor(nper * 3 / 4));
  const df = f[1] - f[0];
  const band = (lo, hi) => { let s = 0; for (let k = 0; k < f.length; k++) if (f[k] >= lo && f[k] < hi) s += p[k]; return s * df; };
  const pk = (lo, hi) => { let best = -1; for (let k = 0; k < f.length; k++) if (f[k] >= lo && f[k] < hi && (best < 0 || p[k] > p[best])) best = k; return best < 0 ? NaN : f[best]; };
  const vlf = band(0.0033, 0.04), lf = band(0.04, 0.15), hf = band(0.15, 0.40);
  // Wie deutlich der LF-Gipfel herausragt: höchster Wert im LF-Band geteilt durch den Median des Bands
  const lfp = []; for (let k = 0; k < f.length; k++) if (f[k] >= 0.04 && f[k] < 0.15) lfp.push(p[k]);
  const lfRel = lfp.length ? Math.max(...lfp) / median(lfp) : NaN;
  return {
    fd: {
      vlf, lf, hf, tp: vlf + lf + hf, lf_hf: hf > 0 ? lf / hf : NaN, lfnu: 100 * lf / (lf + hf), hfnu: 100 * hf / (lf + hf),
      lf_peak: pk(0.04, 0.15) * 60, hf_peak: pk(0.15, 0.40) * 60, rr_peak_min: pk(0.04, 0.40) * 60, lf_peak_rel: lfRel,
    },
    f, p,
  };
}

/** freq_gate(): Frequenzwerte nur bei ausreichender Fensterlänge, sonst NaN; unsicher = 1 unter 5 min oder bei mehr als FREQ_MAX_PCT % Korrekturen */
export function freqGate(fdIn, winS, korrPct) {
  const fd = { ...fdIn };
  if (winS < FREQ_MIN_S.vlf) { fd.vlf = NaN; fd.tp = NaN; }
  if (winS < FREQ_MIN_S.lf) for (const k of ['lf', 'lf_hf', 'lfnu', 'hfnu', 'lf_peak', 'lf_peak_rel', 'rr_peak_min']) fd[k] = NaN;
  if (winS < FREQ_MIN_S.hf) { fd.hf = NaN; fd.hf_peak = NaN; }
  fd.unsicher = (winS < FREQ_MIN_S.vlf || (Number.isFinite(korrPct) && korrPct > FREQ_MAX_PCT)) ? 1 : 0;
  return fd;
}

/** freq_msg(): Hinweise zu kurzen Messungen und vielen Korrekturen für die Frequenzwerte */
export function freqMsg(winS, korrPct, planned = 0, dur = 0) {
  const out = [];
  if (winS < FREQ_MIN_S.vlf) {
    const head = `Kurze Messung: nur etwa ${fmt(winS / 60, 1)} Minuten auswertbar` + (planned && dur < planned - 10 ? ` (geplant waren ${f0(planned / 60)})` : '') +
      '. Puls und RMSSD sind ab 1–2 Minuten verlässlich; ';
    const tail = winS >= FREQ_MIN_S.lf ? 'LF, LF/HF und Stressindex brauchen eher die vollen 5 Minuten und sind hier nur eingeschränkt vergleichbar; VLF fehlt (erst ab 5 Minuten).'
      : winS >= FREQ_MIN_S.hf ? 'LF und LF/HF fehlen (erst ab 2 Minuten); HF und Stressindex sind nur eingeschränkt vergleichbar.'
        : 'LF, HF und LF/HF fehlen (HF erst ab 1 Minute, LF ab 2 Minuten).';
    out.push(head + tail);
  }
  if (Number.isFinite(korrPct) && korrPct > FREQ_MAX_PCT) {
    out.push(`HF und LF/HF sind unsicher: Bei ${fmt(korrPct, 1)} % korrigierten Schlägen verschieben Extraschläge und Korrekturen Leistung von HF nach LF.`);
  }
  return out;
}

/** Stressindex nach Baevsky, 50-ms-Klassen (wie np.histogram mit den Kanten aus np.arange); bei < 2 Schlägen oder MxDMn = 0 NaN statt unendlich */
export function baevsky(rrIn) {
  const rr0 = F(rrIn);
  if (rr0.length < 2 || max(rr0) === min(rr0)) return { si: NaN, si_sqrt: NaN, amo: NaN, mo: NaN, mxdmn: rr0.length ? 0 : NaN };
  const rr = rr0, lo = Math.floor(min(rr) / 50) * 50, hiV = max(rr);
  const edges = arange(lo, hiV + 50.0001, 50);
  const nb = edges.length - 1, cnt = new Float64Array(nb);
  for (const v of rr) {
    if (v < edges[0] || v > edges[nb]) continue;
    let k = Math.floor((v - edges[0]) / 50);
    if (k >= nb) k = nb - 1;
    // Randfälle wie np.histogram (Kanten exakt vergleichen)
    while (k > 0 && v < edges[k]) k--;
    while (k < nb - 1 && v >= edges[k + 1]) k++;
    cnt[k]++;
  }
  const k = argmax(cnt);
  const mo = (edges[k] + edges[k + 1]) / 2 / 1000;
  const amo = cnt[k] / rr.length * 100;
  const mxdmn = (hiV - min(rr)) / 1000;
  const si = amo / (2 * mo * mxdmn);
  return { si, si_sqrt: Math.sqrt(si), amo, mo: mo * 1000, mxdmn: mxdmn * 1000 };
}

export function pnsSns(td, siSqrt) {
  const z = (v, r) => (v - r[0]) / r[1];
  const sd1n = td.sd1 / td.mean_rr * 1000, sd2n = td.sd2 / td.mean_rr * 1000;
  const pns = (z(td.mean_rr, PNS_REF.mean_rr) + z(td.rmssd, PNS_REF.rmssd) + z(sd1n, PNS_REF.sd1n)) / 3;
  const sns = (z(td.puls, SNS_REF.mean_hr) + z(siSqrt, SNS_REF.si_sqrt) + z(sd2n, SNS_REF.sd2n)) / 3;
  return { pns, sns };
}

export function dfaAlpha1(rrIn, nmin = 4, nmax = 16) {
  const rr = F(rrIn), m = mean(rr), y = cumsum(rr.map((v) => v - m));
  const ln = [], lf = [];
  for (let n = nmin; n <= nmax; n++) {
    const nb = Math.floor(y.length / n);
    if (nb < 4) continue;
    const x = Float64Array.from({ length: n }, (_, i) => i);
    let acc = 0;
    for (let b = 0; b < nb; b++) {
      const seg = y.subarray(b * n, (b + 1) * n);
      const [s, c] = polyfit1(x, seg);
      let r = 0; for (let i = 0; i < n; i++) r += (seg[i] - (s * i + c)) ** 2;
      acc += r / n;
    }
    ln.push(Math.log(n)); lf.push(Math.log(Math.sqrt(acc / nb)));
  }
  return ln.length >= 2 ? polyfit1(ln, lf)[0] : NaN;
}

/** Bremsfähigkeit (Bauer et al. 2006), PRSA mit T=1, s=2 */
export function decelerationCapacity(rr) {
  const anchors = [];
  for (let i = 2; i < rr.length - 1; i++) if (rr[i] > rr[i - 1] && rr[i] / rr[i - 1] < 1.05) anchors.push(i);
  if (anchors.length < 20) return NaN;
  const X = [0, 0, 0, 0];
  for (const i of anchors) for (let k = 0; k < 4; k++) X[k] += rr[i + k - 2];
  for (let k = 0; k < 4; k++) X[k] /= anchors.length;
  return (X[2] + X[3] - X[1] - X[0]) / 4;
}

/** Pulstrend: Schläge/min je Minute */
export function hrTrend(tMs, rrMs) {
  const t = F(tMs).map((v) => v / 60000), hr = F(rrMs).map((v) => 60000 / v);
  return polyfit1(t, hr)[0];
}

/** analysis_window(): Fenster nach der Einschwingphase, beim Stehtest bis 5 s vor dem Aufstehen */
export function analysisWindow(meta, rr, rrClean, standAt = null) {
  const settle = Number(meta.settle_seconds || 0);
  const end = standAt != null ? standAt - 5 : Infinity;
  const tc = cumsum(rrClean);
  const seg = [];
  for (let i = 0; i < rrClean.length; i++) { const t = tc[i] / 1000; if (t > settle && t < end) seg.push(rrClean[i]); }
  const rawIdx = [];
  for (let i = 0; i < rr.t_ms.length; i++) { const t = rr.t_ms[i] / 1000; if (t > settle && t < end) rawIdx.push(i); }
  return {
    settle, end, seg: F(seg), rawIdx,
    raw: { t_ms: F(rawIdx.map((i) => rr.t_ms[i])), rr_ms: F(rawIdx.map((i) => rr.rr_ms[i])) },
  };
}

/** stand_time(): Aufstehzeitpunkt (s, RR-Achse) aus dem Marker „Aufstehen“, sonst stand_at_seconds */
export function standTime(meta, markers = null) {
  if (markers && markers.header) {
    const jl = markers.header.indexOf('label'), jt = markers.header.indexOf('t_ms');
    if (jl >= 0 && jt >= 0) {
      for (const r of markers.rows) {
        const v = Number(r[jt]);
        if ((r[jl] || '').trim() === 'Aufstehen' && r[jt] !== undefined && r[jt].trim() !== '' && Number.isFinite(v)) return v / 1000;
      }
    }
  }
  const v = meta.stand_at_seconds;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/**
 * stand_test(): Puls je Zeitpunkt aus den bereinigten RR (eigene Zeitachse): liegend = Mittel 60–5 s vor dem Aufstehen,
 * nach m min = Mittel m min ± 15 s. Reicht die Aufnahme nicht bis m min + 15 s, zählen die letzten 30 s (sofern mindestens
 * m min − 10 s gestanden); kürzer gestanden: NaN. stehtest_min = tatsächliche Stehdauer, auf ganze Minuten gerundet.
 * mask (gapMask): Schläge in Signallücken werden nicht gemittelt.
 */
export function standTest(rrCleanIn, standS, maxStandS = 600, mask = null) {
  const rr = F(rrCleanIn), t = cumsum(rr).map((v) => v / 1000), hr = rr.map((v) => 60000 / v);
  // Der Test zählt nur bis maxStandS: läuft die Aufnahme länger (Blutdruck nachtragen), verschiebt das die Werte nicht
  const tLast = Math.min(t[t.length - 1], standS + maxStandS);
  // Schläge in Signallücken (mask) zählen nicht als Puls
  const meanIf = (f) => { let s = 0, n = 0; for (let i = 0; i < t.length; i++) if (f(t[i]) && !(mask && mask[i])) { s += hr[i]; n++; } return n ? s / n : NaN; };
  const base = meanIf((x) => x >= standS - 60 && x < standS - 5);
  const standing = tLast - standS;
  const res = { puls_liegend: base, stehtest_min: standing > 0 ? roundHalfEven(standing / 60) : NaN };
  for (const m of [1, 3, 5, 10]) {
    const c = standS + m * 60;
    const p = standing < m * 60 - 10 ? NaN
      : c + 15 <= tLast ? meanIf((x) => x >= c - 15 && x < c + 15) : meanIf((x) => x >= tLast - 30 && x <= tLast);
    res[`puls_${m}min`] = p;
    res[`anstieg_${m}min`] = p - base;
  }
  // Lean-Test: Mittel der letzten 3 Minuten Stehen (nur nach mindestens 590 s Stehen)
  res.puls_letzte3 = standing >= 590 ? meanIf((x) => x >= tLast - 180 && x <= tLast) : NaN;
  res.anstieg_letzte3 = res.puls_letzte3 - base;
  return res;
}
