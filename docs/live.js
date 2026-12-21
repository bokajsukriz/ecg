// Live-Werte während der Messung (nur Anzeige). Der Bericht nach der Messung rechnet weiter mit der
// vollständigen Fehlerkorrektur. Zeitachse: Gurtzeit = Summe der Roh-RR-Abstände.
// Läuft im Web Worker (live-worker.js); reine Funktionen, damit sie ohne Browser testbar sind.
import { dfaAlpha1, detrendRr } from './analysis/hrv.js';

const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Fehlerfilter mit einem Schlag Verzögerung. push(rr) gibt die nun entschiedenen Schläge zurück:
 * [{ i, t, raw, rr, replaced }] mit t = Ende des Schlags auf der Gurtzeit (s).
 */
export class LiveFilter {
  constructor() { this.raw = []; this.ends = []; this.cum = 0; this.decided = 0; this.forced = new Map(); this.repl = []; this.out = []; }
  push(rrMs) {
    this.cum += rrMs;
    this.raw.push(rrMs); this.ends.push(this.cum / 1000);
    const done = [];
    // entschieden wird Abstand i, sobald i + 1 da ist
    while (this.decided < this.raw.length - 1) done.push(this._decide(this.decided++));
    return done;
  }
  /** Rest am Ende (ohne Nachfolger, wie „ok“ behandelt) */
  flush() { const d = []; while (this.decided < this.raw.length) d.push(this._decide(this.decided++, true)); return d; }
  _emit(i, rr, replaced) {
    this.repl[i] = replaced; this.out[i] = rr;
    return { i, t: this.ends[i], raw: this.raw[i], rr, replaced };
  }
  _decide(i, last = false) {
    const x = this.raw[i];
    if (this.forced.has(i)) { const v = this.forced.get(i); this.forced.delete(i); return this._emit(i, v, true); }
    const prevN = Math.min(11, i);
    if (prevN < 5 || last) return this._emit(i, x, false);
    const ref = median(this.raw.slice(i - prevN, i));
    const d = (x - ref) / ref;
    if (Math.abs(d) <= 0.20) return this._emit(i, x, false);
    const nx = this.raw[i + 1];
    // 2. fälschlich geteilter Schlag: beide kürzer als ref und zusammen ref ± 20 %
    if (x < ref && nx < ref && Math.abs(x + nx - ref) <= 0.20 * ref) { this.forced.set(i + 1, ref); return this._emit(i, ref, true); }
    // 3. echte Pulsänderungen verlaufen glatt
    const prev = this.raw[i - 1];
    const keepA = !this.repl[i - 1] && Math.abs(prev - x) <= 0.10 * ref;
    const keepB = Math.abs(nx - x) <= 0.5 * Math.abs(x - ref);
    const dn = (nx - ref) / ref;
    const keepC = Math.sign(dn) === Math.sign(d) && Math.abs(dn) >= 0.7 * Math.abs(d);
    if (keepA || keepB || keepC) return this._emit(i, x, false);
    // 4. ersetzen; Pause nach einem zu kurzen Abstand ebenfalls
    if (d < 0 && nx > ref) this.forced.set(i + 1, ref);
    return this._emit(i, ref, true);
  }
}

/**
 * α1-Hinweis: zwei gültige Werte hintereinander unter der Schwelle → Hinweis, danach mindestens 120 s keiner;
 * ein ungültiges Fenster unterbricht die Folge. state = { belowRun, lastAlertT } wird fortgeschrieben.
 */
export function alphaAlertStep(state, { T, value, valid }, { alphaThreshold = 0.75, alphaAlert = true } = {}) {
  if (!valid) { state.belowRun = 0; return false; }
  if (!(value < alphaThreshold)) { state.belowRun = 0; return false; }
  state.belowRun++;
  if (alphaAlert && state.belowRun >= 2 && T - state.lastAlertT >= LIVE.alphaGap) { state.lastAlertT = T; state.belowRun = 0; return true; }
  return false;
}

/**
 * Pulsgrenze beim Gehen und bei Aktivität: Hinweis, wenn das 10-s-Mittel seit mindestens delayS s ununterbrochen über der
 * Grenze liegt und der letzte Hinweis mindestens gapS s zurückliegt. state = { since, last } wird fortgeschrieben.
 * Voreinstellung (0 s, 60 s) = Verhalten bis 2.5: sofort, höchstens einmal pro Minute.
 */
export function limitAlertStep(state, T, over, { delayS = 0, gapS = 60 } = {}) {
  if (!over) { state.since = null; return false; }
  if (state.since == null) state.since = T;
  if (T - state.since >= delayS && T - state.last >= gapS) { state.last = T; return true; }
  return false;
}

/** Fenster-Statistik über entschiedene Schläge mit Ende in (a, b] */
function windowOf(beats, a, b) {
  const sel = beats.filter((x) => x.t > a && x.t <= b);
  const nRep = sel.filter((x) => x.replaced).length;
  return { sel, n: sel.length, replacedPct: sel.length ? (100 * nRep) / sel.length : 0 };
}
export function rmssdOf(rr) {
  let s = 0; for (let i = 1; i < rr.length; i++) s += (rr[i] - rr[i - 1]) ** 2;
  return Math.sqrt(s / (rr.length - 1));
}

export const LIVE = { rmssdWin: 60, rmssdStep: 5, rmssdMin: 20, alphaWin: 120, alphaStep: 20, alphaFirst: 120, alphaMin: 50, maxReplacedPct: 3, alphaGap: 120,
  // Gurtkontakt beim Gehen und bei Aktivitäten: mehr als strapPct % ersetzt in den letzten 60 s, strapRun-mal hintereinander (alle 5 s)
  strapPct: 5, strapRun: 3 };

/**
 * Ein Live-Rechner je Aufnahme. feed(rrList) → Ereignisse:
 *   { type: 'rmssd', T, value, valid, n, replacedPct, checkStrap }
 *   { type: 'alpha', T, value, valid, n, replacedPct, alert }
 *   { type: 'hub', cycle, T, value, mean3 }
 *   { type: 'strap', T, replacedPct, checkStrap }   (Gehen, Aktivität: Gurtkontakt, alle 5 s ab 60 s)
 *   { type: 'collect', what: 'rmssd'|'alpha', left }   (vor dem ersten Fenster)
 * opts: { rmssd: bool, alpha: bool, strap: bool, alphaThreshold, walkEnd: Gurtzeit des Stehenbleibens (s) | null,
 *         pacer: { start_s, cycle_s } | null }
 */
export class LiveCalc {
  constructor(opts = {}) {
    this.o = { rmssd: true, alpha: false, strap: false, alphaThreshold: 0.75, alphaAlert: true, walkEnd: null, pacer: null, ...opts };
    this.f = new LiveFilter(); this.beats = []; this.nextR = LIVE.rmssdWin; this.nextA = LIVE.alphaFirst; this.nextHub = 0;
    this.nextS = LIVE.rmssdWin; this.strapBad = 0;
    this.invalidRun = 0; this.al = { belowRun: 0, lastAlertT: -Infinity }; this.hubs = []; this.first = null;
  }
  set(opts) { Object.assign(this.o, opts); }
  /** Gurtzeit bis zu der alle Schläge entschieden sind (Ende des ältesten noch offenen Schlags) */
  get rawEnd() { return this.f.cum / 1000; }
  feed(rrList) {
    const ev = [];
    for (const rr of rrList) this.beats.push(...this.f.push(rr));
    const openEnd = this.rawEnd; // der letzte Rohabstand ist noch offen; alle mit Ende < openEnd sind entschieden
    if (this.o.rmssd) {
      while (openEnd > this.nextR) { ev.push(this._rmssd(this.nextR)); this.nextR += LIVE.rmssdStep; }
      if (this.nextR === LIVE.rmssdWin && openEnd < LIVE.rmssdWin) ev.push({ type: 'collect', what: 'rmssd', left: Math.ceil(LIVE.rmssdWin - openEnd) });
    }
    if (this.o.alpha) {
      while (openEnd > this.nextA) { ev.push(this._alpha(this.nextA)); this.nextA += LIVE.alphaStep; }
      if (this.nextA === LIVE.alphaFirst && openEnd < LIVE.alphaFirst) ev.push({ type: 'collect', what: 'alpha', left: Math.ceil(LIVE.alphaFirst - openEnd) });
    }
    if (this.o.strap) while (openEnd > this.nextS) { ev.push(this._strap(this.nextS)); this.nextS += LIVE.rmssdStep; }
    if (this.o.pacer) ev.push(...this._hub(openEnd));
    // Speicher begrenzen: Schläge älter als das längste Fenster verwerfen (Puls-Hub braucht nur den laufenden Takt)
    const keepFrom = openEnd - LIVE.alphaWin - 30;
    if (this.beats.length > 600 && this.beats[0].t < keepFrom) this.beats = this.beats.filter((x) => x.t >= keepFrom);
    return ev;
  }
  _rmssd(T) {
    const w = windowOf(this.beats, T - LIVE.rmssdWin, T);
    const value = w.n >= LIVE.rmssdMin ? rmssdOf(w.sel.map((x) => x.rr)) : null;
    const valid = value != null && w.replacedPct <= LIVE.maxReplacedPct;
    this.invalidRun = valid ? 0 : this.invalidRun + 1;
    if (valid && this.first == null) this.first = { T, value };
    return { type: 'rmssd', T, value, valid, n: w.n, replacedPct: w.replacedPct, checkStrap: this.invalidRun >= 3, first: this.first };
  }
  /** Gurtkontakt: Anteil der vom Live-Filter ersetzten Schläge in den letzten 60 s */
  _strap(T) {
    const w = windowOf(this.beats, T - LIVE.rmssdWin, T);
    this.strapBad = w.n >= LIVE.rmssdMin && w.replacedPct > LIVE.strapPct ? this.strapBad + 1 : 0;
    return { type: 'strap', T, replacedPct: w.replacedPct, checkStrap: this.strapBad >= LIVE.strapRun };
  }
  /** DFA α1 über 2 min, trendbereinigt wie im Bericht (analysis/walk.js) */
  _alpha(T) {
    const w = windowOf(this.beats, T - LIVE.alphaWin, T);
    const value = w.n >= LIVE.alphaMin ? dfaAlpha1(detrendRr(Float64Array.from(w.sel, (x) => x.rr))) : null;
    const valid = value != null && Number.isFinite(value) && w.replacedPct <= LIVE.maxReplacedPct;
    const walking = this.o.walkEnd == null || T <= this.o.walkEnd;
    const alert = alphaAlertStep(this.al, { T, value, valid: valid && walking }, this.o);
    return { type: 'alpha', T, value, valid, n: w.n, replacedPct: w.replacedPct, alert, below: valid && value < this.o.alphaThreshold };
  }
  /** Puls-Hub je vollständigem Takt: höchster minus niedrigster Schlag-Puls der Schläge mit Ende im Takt (mindestens 3) */
  _hub(openEnd) {
    const { start_s: s0, cycle_s: L } = this.o.pacer, ev = [];
    for (;;) {
      const a = s0 + this.nextHub * L, b = a + L;
      if (openEnd <= b) break;
      const sel = this.beats.filter((x) => x.t >= a && x.t < b);
      let value = null;
      if (sel.length >= 3) { const hr = sel.map((x) => 60000 / x.rr); value = Math.max(...hr) - Math.min(...hr); }
      if (value != null) this.hubs.push(value);
      const last3 = this.hubs.slice(-3);
      ev.push({ type: 'hub', cycle: this.nextHub, T: b, value, mean3: last3.length ? last3.reduce((p, q) => p + q, 0) / last3.length : null });
      this.nextHub++;
    }
    return ev;
  }
}

/** Puls-Hub vor dem Taktgeber: dieselbe Rechnung in 10-s-Abschnitten, Median */
export function hubBaseline(beats, from, to, step = 10) {
  const v = [];
  for (let a = from; a + step <= to + 1e-9; a += step) {
    const sel = beats.filter((x) => x.t >= a && x.t < a + step);
    if (sel.length >= 3) { const hr = sel.map((x) => 60000 / x.rr); v.push(Math.max(...hr) - Math.min(...hr)); }
  }
  return v.length ? median(v) : null;
}

/** Puls-Hub für eine ganze Aufnahme (Bericht): Median im Takt und Median vorher */
export function hubSummary(rrMs, pacerStart, cycleS) {
  const f = new LiveFilter(), beats = [];
  for (const r of rrMs) beats.push(...f.push(r));
  beats.push(...f.flush());
  const end = beats.length ? beats[beats.length - 1].t : 0;
  const cyc = [];
  for (let a = pacerStart; a + cycleS <= end; a += cycleS) {
    const sel = beats.filter((x) => x.t >= a && x.t < a + cycleS);
    if (sel.length >= 3) { const hr = sel.map((x) => 60000 / x.rr); cyc.push({ t: a + cycleS, hub: Math.max(...hr) - Math.min(...hr) }); }
  }
  return { during: cyc.length ? median(cyc.map((c) => c.hub)) : null, before: hubBaseline(beats, 0, pacerStart), cycles: cyc };
}
