// Auffällige RR-Abstände im rohen EKG nachsehen: Extraschlag, Erkennungsfehler oder nicht zu klären?
// Der Gurt überspringt manche Extraschläge und meldet nur einen etwa doppelt langen Abstand. Aus den RR-Abständen allein
// sieht das wie ein verpasster Schlag aus. Entspricht check_beats() im Referenzskript. Die RR-Korrektur (checkedRr) bleibt davon
// unberührt: Hier wird nur gezählt und benannt. Keine Rhythmusdiagnose.
import { F, median, max, gradient, uniformFilterNearest, corrcoef, roundHalfEven } from './num.js';
import { butterSos, sosfiltfilt } from './signal.js';
import { ecgClean, ecgPeaks, estimateRrEcgMap, ecgSlots, ECG_MIN_SEG_S } from './ecg.js';

export const BEAT = {
  early: 0.8, earlyWide: 0.92, // früher Schlag: Abstand zum vorigen unter 80 % des üblichen, bei abweichender Form unter 92 %
  tol: 0.08, // so nah (s) muss ein RR-Schlag an seiner R-Zacke liegen
  minSlope: 0.25, minAmp: 0.3, // QRS: Steilheit und Höhe mindestens so viel vom normalen Schlag (T-Wellen liegen deutlich darunter)
  minDist: 0.2, // näher (s) können zwei Herzschläge nicht aufeinander folgen
  form: 0.9, wide: 1.25, veryWide: 1.4, // Form: Korrelation mit dem normalen Schlag, Breite im Verhältnis dazu
  noise: 0.12, maxAmp: 2.5, wander: 1.5, // gestörtes EKG: Unruhe zwischen den Schlägen, Ausschlag, Nulllinie (Anteil der normalen Höhe)
  small: 0.2, // Schwankungen (longshort) bis hierhin (Anteil des üblichen Abstands) sind normal und werden nicht gemeldet
  ctx: 8, fit: 0.7, // Umgebung: Schläge davor und danach; Anteil davon, der auf eine R-Zacke fallen muss
};

/** Schläge im ganzen EKG (nur lückenlose Abschnitte) mit normalem Vergleichsschlag; null, wenn zu wenig EKG da ist */
export function ecgBeats(ecg, fsNominal, fs) {
  if (!ecg || !ecg.ecg_uV.length || ecg.ecg_uV.length < fs * 10) return null;
  const x = F(ecg.ecg_uV), pos = ecgSlots(ecg, fsNominal), n = pos[pos.length - 1] + 1;
  const xm = new Float64Array(n).fill(NaN), slope = new Float64Array(n).fill(NaN), low = new Float64Array(n).fill(NaN), rp = [];
  for (let a = 0; a < pos.length;) {
    let b = a + 1; while (b < pos.length && pos[b] - pos[b - 1] === 1) b++;
    if (b - a >= ECG_MIN_SEG_S * fs) {
      const xs = x.subarray(a, b), s0 = pos[a];
      for (const p of ecgPeaks(ecgClean(xs, fs), fs)) rp.push(p + s0);
      const y = sosfiltfilt(butterSos(2, 35 / (fs / 2), 'low'), sosfiltfilt(butterSos(1, 0.5 / (fs / 2), 'high'), xs));
      xm.set(y, s0);
      slope.set(uniformFilterNearest(gradient(y).map(Math.abs), roundHalfEven(0.06 * fs)), s0);
      low.set(sosfiltfilt(butterSos(2, 0.7 / (fs / 2), 'low'), xs), s0);
    }
    a = b;
  }
  if (rp.length < 10) return null;
  const B = { fs, n, xm, slope, low, rpeaks: rp };
  const w = []; for (let k = -roundHalfEven(0.08 * fs); k <= roundHalfEven(0.12 * fs); k++) w.push(k);
  const segs = rp.filter((p) => p + w[0] >= 0 && p + w[w.length - 1] < n).map((p) => w.map((k) => xm[p + k])).filter((s) => !s.some(Number.isNaN));
  if (segs.length < 10) return null;
  B.w = w; B.tpl = F(w.map((_, i) => median(segs.map((s) => s[i]))));
  B.amp = median(rp.map((p) => ampAt(B, p)).filter(Number.isFinite));
  B.slopeRef = median(rp.map((p) => slopeAt(B, p)).filter(Number.isFinite));
  B.width = median(rp.map((p) => widthAt(B, p)).filter(Number.isFinite));
  return B.amp > 0 && B.slopeRef > 0 && B.width > 0 ? B : null;
}

const rng = (B, a, b) => B.xm.subarray(Math.max(0, a), Math.min(B.n, b));
const span = (s) => { let lo = Infinity, hi = -Infinity; for (const v of s) { if (v < lo) lo = v; if (v > hi) hi = v; } return hi - lo; };
const ampAt = (B, p) => span(rng(B, p - roundHalfEven(0.08 * B.fs), p + roundHalfEven(0.12 * B.fs)));
const slopeAt = (B, p) => max(B.slope.subarray(Math.max(0, p - roundHalfEven(0.06 * B.fs)), Math.min(B.n, p + roundHalfEven(0.08 * B.fs))));
/** Breite (s) des steilen Teils: Zeit um die Zacke, in der die Steilheit über 20 % ihres Höchstwerts an dieser Stelle liegt */
function widthAt(B, p) {
  const thr = 0.2 * slopeAt(B, p), m = roundHalfEven(0.2 * B.fs);
  let a = p, b = p;
  while (a > 0 && p - a < m && B.slope[a - 1] > thr) a--;
  while (b < B.n - 1 && b - p < m && B.slope[b + 1] > thr) b++;
  return (b - a + 1) / B.fs;
}
/** Form eines Schlags: Ähnlichkeit mit dem normalen Schlag (größte Korrelation bei ±2 Werten Versatz) und relative Breite */
export function beatForm(B, p) {
  let corr = -1;
  for (let d = -2; d <= 2; d++) { const s = B.w.map((k) => B.xm[p + d + k]); if (!s.some((v) => !Number.isFinite(v))) corr = Math.max(corr, corrcoef(s, B.tpl)); }
  const wide = widthAt(B, p) / B.width, same = corr >= BEAT.form;
  return { corr, wide, kind: wide >= (same ? BEAT.veryWide : BEAT.wide) ? 'kammer' : same && wide < BEAT.wide ? 'vorhof' : 'unklar' };
}

/** Alle QRS in [a, b] (Werte): R-Zacken aus ecgPeaks und dazu steile Ausschläge, die der Mindestabstand von 0,3 s verschluckt hat */
function qrsIn(B, a, b) {
  const out = B.rpeaks.filter((p) => p >= a && p <= b), thr = BEAT.minSlope * B.slopeRef, m = roundHalfEven(0.15 * B.fs);
  for (let i = Math.max(1, Math.ceil(a)); i <= Math.min(B.n - 2, b);) {
    if (!(B.slope[i] > thr)) { i++; continue; }
    let e = i; while (e + 1 < B.n && B.slope[e + 1] > thr) e++;
    let p = i; for (let k = i; k <= e; k++) if (B.xm[k] > B.xm[p]) p = k;
    if (p >= a && p <= b && ampAt(B, p) >= BEAT.minAmp * B.amp && !out.some((q) => Math.abs(q - p) < m)) out.push(p);
    i = e + 1;
  }
  return out.sort((p, q) => p - q);
}

/** EKG in [a, b] brauchbar? Lücke, Unruhe zwischen den Schlägen, übergroße Ausschläge und Sprünge der Nulllinie sprechen dagegen */
export function ecgUsable(B, a, b) {
  a = roundHalfEven(a); b = roundHalfEven(b);
  if (a < 0 || b >= B.n) return false;
  for (let k = a; k <= b; k++) if (!Number.isFinite(B.xm[k])) return false;
  const q = qrsIn(B, a, b), L = roundHalfEven(0.12 * B.fs);
  if (q.some((p, i) => ampAt(B, p) > BEAT.maxAmp * B.amp || (i && p - q[i - 1] < BEAT.minDist * B.fs))) return false;
  if (span(B.low.subarray(a, b + 1)) > BEAT.wander * B.amp) return false;
  // mittlere Steilheit außerhalb der Schläge; T-Wellen sind flach und stören kaum
  let s = 0, n = 0;
  for (let k = a; k <= b; k++) if (!q.some((p) => Math.abs(p - k) < L)) { s += B.slope[k]; n++; }
  return n > 0 && s / n <= BEAT.noise * B.slopeRef;
}

/** Trefferzahl der RR-Schläge ts (s) auf R-Zacken beim Versatz lag; nähere Treffer zählen etwas mehr */
function matchScore(B, ts, lag) {
  const T = B.rpeaks, fs = B.fs; let n = 0, err = 0;
  for (const t of ts) {
    const x = (t + lag) * fs; let lo = 0, hi = T.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (T[m] < x) lo = m + 1; else hi = m; }
    const e = Math.min(lo < T.length ? T[lo] - x : Infinity, lo ? x - T[lo - 1] : Infinity) / fs;
    if (e < 0.04) { n++; err += e / 0.04; }
  }
  return { n, score: n - 0.5 * err };
}
/** Bester Versatz (10-ms-Schritte, ±reach s um lag0); bei Gleichstand der nächste */
function bestLag(B, ts, lag0, reach) {
  let best = { lag: lag0, fit: 0, score: -Infinity };
  const r = roundHalfEven(reach * 100);
  for (let d = -r; d <= r; d++) {
    const m = matchScore(B, ts, lag0 + d / 100), score = m.score - Math.abs(d) * 1e-4;
    if (score > best.score + 1e-9) best = { lag: lag0 + d / 100, fit: ts.length ? m.n / ts.length : 0, score };
  }
  return best;
}
/**
 * Zuordnung RR → EKG über die ganze Aufnahme. Ausgang ist estimateRrEcgMap (bei langen Aufnahmen aus der Mitte); von dort wird
 * der Versatz alle ANCHOR Schläge nachgeführt, weil die RR-Achse bei verlorenen Meldungen springt und die Uhren etwas auseinanderlaufen.
 */
const ANCHOR = 120, MAP_MAX = 2000;
function alignRr(rr, B, skip) {
  const n = rr.t_ms.length, a0 = n > 1.5 * MAP_MAX ? (n - MAP_MAX) >> 1 : 0;
  const map = estimateRrEcgMap(a0 ? { t_ms: rr.t_ms.slice(a0, a0 + MAP_MAX) } : rr, B, B.fs);
  const beats = (a, b) => { const o = []; for (let k = Math.max(0, a); k < Math.min(n, b); k++) if (!skip.has(k) && !skip.has(k + 1)) o.push(rr.t_ms[k] / 1000 * map.scale); return o; };
  const N = Math.max(1, Math.ceil(n / ANCHOR)), lags = new Array(N).fill(map.lag), mid = Math.min(N - 1, Math.floor((n >> 1) / ANCHOR));
  const track = (j, from) => { const r = bestLag(B, beats((j - 0.5) * ANCHOR | 0, (j + 1.5) * ANCHOR | 0), from, 8); lags[j] = r.fit >= BEAT.fit ? r.lag : from; };
  track(mid, map.lag);
  for (let j = mid + 1; j < N; j++) track(j, lags[j - 1]);
  for (let j = mid - 1; j >= 0; j--) track(j, lags[j + 1]);
  return {
    ...map,
    /** Versatz nahe Schlag i, fein bestimmt an den Schlägen rundherum; fit: Anteil davon, der auf eine R-Zacke fällt */
    at(i) {
      const ts = beats(i - BEAT.ctx, i + BEAT.ctx + 1), j = Math.min(N - 1, Math.floor(i / ANCHOR));
      let best = null;
      for (const l of new Set([lags[j], lags[Math.max(0, j - 1)], lags[Math.min(N - 1, j + 1)]])) { const r = bestLag(B, ts, l, 0.15); if (!best || r.score > best.score + 0.5) best = r; }
      return best;
    },
  };
}

/**
 * check_beats(): jeden auffälligen Abstand nachsehen. art: Markierungen aus checkedRr (bleiben unverändert), from: erster gezählter Schlag.
 * → { extra: [{ i, te, sample, t, coupling_ms, usual_ms, corr, wide, kind }], errors, unclear, pauses (RR-Indizes), has_ecg, disturbed (Indizes), unclear_te (Index → Mitte des Abstands auf der EKG-Achse) }
 * extra: früher QRS im EKG (t: RR-Achse, te: EKG-Achse, in s). errors: normaler Schlag, den der Gurt verpasst hat, oder gemeldeter
 * Schlag ohne QRS. pauses: langer Abstand, in dem das EKG keinen Schlag zeigt. unclear: EKG fehlt oder ist an der Stelle gestört.
 * Kleine Schwankungen (longshort bis BEAT.small) zählen nur, wenn das EKG einen Extraschlag zeigt.
 */
export function checkBeats(rr, art, B, from = 0) {
  const R = rr.rr_ms, contact = new Set(art.contact || []), kind = new Map();
  for (const k of ['longshort', 'ectopic', 'extra', 'missed']) for (const i of art[k]) if (i >= from) kind.set(i, k);
  const list = [...kind.keys()].sort((a, b) => a - b), all = new Set([...art.longshort, ...art.ectopic, ...art.extra, ...art.missed, ...contact]);
  const res = { extra: [], errors: [], unclear: [], pauses: [], has_ecg: !!B, disturbed: [], unclear_te: new Map(), scale: 1 };
  if (!list.length) return res;
  const usual = (i) => { const c = []; for (let k = Math.max(0, i - 12); k <= Math.min(R.length - 1, i + 12); k++) if (!all.has(k) && !all.has(k - 1)) c.push(R[k]); return c.length >= 4 ? median(c) : median(R); };
  const small = (i) => kind.get(i) === 'longshort' && Math.abs(R[i] / usual(i) - 1) <= BEAT.small;
  const unclear = (i, lag = null) => { if (B) res.disturbed.push(i); if (!small(i)) { res.unclear.push(i); if (lag != null) res.unclear_te.set(i, (rr.t_ms[i] - R[i] / 2) / 1000 * res.scale + lag); } };
  if (!B) { list.forEach((i) => unclear(i)); return res; }
  const { fs } = B, map = alignRr(rr, B, all), seen = new Set(), tol = BEAT.tol * fs;
  res.scale = map.scale;
  for (const i of list) {
    const loc = map.at(i);
    if (contact.has(i) || loc.fit < BEAT.fit) { unclear(i, loc.lag); continue; }
    const e = (rr.t_ms[i] / 1000 * map.scale + loc.lag) * fs, b = e - R[i] / 1000 * map.scale * fs;
    // Beim Muster „zu früh, danach Pause“ kennt der Gurt den Schlag davor schon, sonst muss auch er im EKG zu sehen sein
    if (!ecgUsable(B, Math.max(0, b + (kind.get(i) === 'ectopic' ? 0.1 : -0.3) * fs), Math.min(e + 0.15 * fs, B.n - 1))) { unclear(i, loc.lag); continue; }
    const med = usual(i) / 1000;
    const inside = qrsIn(B, b + tol, e + tol), before = qrsIn(B, b - tol, b + tol);
    let n = 0;
    for (const [k, p] of inside.entries()) {
      const dt = (p - (k ? inside[k - 1] : before.length ? before[0] : b)) / fs, f = beatForm(B, p);
      if (!(dt < BEAT.early * med || (f.kind !== 'vorhof' && dt < BEAT.earlyWide * med))) continue;
      n++;
      if (!seen.has(p)) { seen.add(p); res.extra.push({ i, te: p / fs, sample: p, t: (p / fs - loc.lag) / map.scale, coupling_ms: 1000 * dt, usual_ms: 1000 * med, ...f }); }
    }
    if (n || small(i)) continue;
    // Passen Gurt und EKG zusammen, ist nichts falsch gemessen: lange Abstände sind dann echt
    const hit = inside.some((p) => Math.abs(p - e) <= tol);
    if (!hit || inside.length > 1) res.errors.push(i);
    else if (kind.get(i) === 'missed') res.pauses.push(i);
  }
  return res;
}

/** Ausschnitt um einen Extraschlag fürs Ergebnis: [2 s davor, 2 s danach], ganze µV, Lücken als null; höchstens SNIP_MAX (unklare Stellen UNCLEAR_MAX) je Aufnahme */
export const SNIP_S = 2, SNIP_MAX = 100, UNCLEAR_MAX = 30;
export function snippet(B, p) {
  const a = Math.max(0, p - roundHalfEven(SNIP_S * B.fs)), b = Math.min(B.n, p + roundHalfEven(SNIP_S * B.fs) + 1);
  return { fs: B.fs, at: p - a, v: Array.from(B.xm.subarray(a, b), (v) => (Number.isFinite(v) ? roundHalfEven(v) : null)) };
}
export const FORM = { kammer: 'eher Kammer (breiter als normal)', vorhof: 'eher Vorhof (Form wie normal)', unklar: 'Form unklar', null: 'ohne EKG nicht bestätigt' };

/**
 * Zählung für das Ergebnis. rrEcto: Extraschlag-Muster, die ohne EKG gezählt werden (sonst zählt nur, was das EKG zeigt).
 * → { extra, errors, unclear, pauses, rows (je Extraschlag Zeit, Form, Ausschnitt), by: { kammer, vorhof, unklar }, has_ecg, disturbed, unclear_rows (Zeit und Ausschnitt) }
 */
export function judgeBeats(rec, art, { from = 0, rrEcto = art.ectopic } = {}) {
  const { rr, ecg, meta } = rec, nom = Number(meta.ecg_sampling_rate_hz || 130), fs = Number(meta.ecg_sampling_rate_estimated_hz || nom);
  const any = [...art.ectopic, ...art.missed, ...art.extra, ...art.longshort].some((i) => i >= from), B = any ? ecgBeats(ecg, nom, fs) : null;
  const c = checkBeats(rr, art, B, from), t0 = ecg?.time_s?.length ? ecg.time_s[0] : 0;
  if (!any) c.has_ecg = !!ecg?.ecg_uV?.length; // nichts Auffälliges: nichts nachzusehen
  let rows = c.extra.map((x, k) => ({ i: x.i, t: x.t, ecg_s: x.sample / nom + (Number.isFinite(t0) ? t0 : 0), coupling_ms: x.coupling_ms, usual_ms: x.usual_ms, kind: x.kind, form: FORM[x.kind], snip: k < SNIP_MAX ? snippet(B, x.sample) : null }));
  if (!B) {
    const ok = new Set(rrEcto.filter((i) => i >= from));
    rows = [...ok].sort((a, b) => a - b).map((i) => ({ i, t: rr.t_ms[i] / 1000, ecg_s: null, coupling_ms: rr.rr_ms[i], usual_ms: null, kind: null, form: FORM.null, snip: null }));
    c.unclear = c.unclear.filter((i) => !ok.has(i));
  }
  rows.sort((a, b) => a.t - b.t);
  const unclearRows = c.unclear.map((i, k) => {
    const te = c.unclear_te.get(i), p = te == null ? NaN : roundHalfEven(te * fs), s = B && k < UNCLEAR_MAX && p >= 0 && p < B.n ? snippet(B, p) : null;
    return { i, t: rr.t_ms[i] / 1000, snip: s && s.v.some((v) => v != null) ? s : null };
  });
  const by = { kammer: 0, vorhof: 0, unklar: 0 }; for (const r of rows) if (r.kind) by[r.kind]++;
  return { rows, by, extra: rows.map((r) => r.i), errors: c.errors, unclear: c.unclear, unclear_rows: unclearRows, pauses: c.pauses, has_ecg: c.has_ecg, disturbed: c.disturbed };
}

const cnt = (n, one, many) => (n === 1 ? `1 ${one}` : `${n} ${many}`);
/** Extraschläge in Worten; tail: Zusatz in Klammern (Ruhe: RMSSD ohne Korrektur) */
export function ectoText(J, tail = '') {
  const n = J.rows.length;
  if (!n) return 'Kein typisches Extraschlag-Muster gefunden.';
  const f = [['kammer', 'eher Kammer'], ['vorhof', 'eher Vorhof'], ['unklar', 'unklar']].filter(([k]) => J.by[k]).map(([k, w]) => `${J.by[k]} ${w}`);
  return `${cnt(n, 'Extraschlag', 'Extraschläge')} erkannt${J.has_ecg ? ', im EKG bestätigt' : ''} und herausgerechnet${tail}.`
    + (f.length ? ` Form: ${f.join(', ')} (keine Diagnose).` : ' Ohne EKG lässt sich die Form nicht ansehen.');
}
/** Erkennungsfehler, Pausen unter 2 s und ungeklärte Abstände in Worten */
export function restText(J, pauseN = J.pauses.length) {
  const out = [];
  if (J.errors.length) out.push(`${J.errors.length} Erkennungsfehler korrigiert (im EKG nachgesehen).`);
  if (pauseN) out.push(`${cnt(pauseN, 'längerer Abstand', 'längere Abstände')}, in ${pauseN === 1 ? 'dem' : 'denen'} auch das EKG keinen Herzschlag zeigt.`);
  if (J.unclear.length) out.push(`${cnt(J.unclear.length, 'unklarer Abstand', 'unklare Abstände')}, EKG ansehen. ${J.has_ecg ? 'Das EKG ist dort gestört' : 'Dafür fehlt ein auswertbares EKG'}: Ob es Extraschläge oder Messfehler waren, lässt sich nicht sagen.`);
  return out;
}
