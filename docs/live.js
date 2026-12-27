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

export const LIVE = { rmssdWin: 60, rmssdStep: 5, rmssdMin: 20, rmssdFirst: 60, rmssdLead: 30, rmssdMaxPct: 5,
  alphaWin: 120, alphaStep: 20, alphaFirst: 120, alphaMin: 50, maxReplacedPct: 3, alphaGap: 120,
  // Gurtkontakt beim Gehen und bei Aktivitäten: mehr als strapPct % ersetzt in den letzten 60 s, strapRun-mal hintereinander (alle 5 s)
  strapPct: 5, strapRun: 3 };

/** Nachprüfung der ersten 5 Abstände, die der Live-Filter mangels Vorgängern ungeprüft durchlässt: Bezug = Median der Abstände 6–16 */
export const HEAD = { n: 5, upto: 16, hi: 1.6, lo: 0.65 };

/**
 * Live-RMSSD in zwei Fenstern, alle 5 s ab T = 60 s: „Sitzung“ (t0, T] und „letzte 60 s“ (max(T − 60, t0), T].
 * sections: Startpunkte t0 auf der Gurtzeit (s), z. B. [Einschwingen] oder [0, Taktstart]; es gilt der letzte vor T, kein Fenster reicht darüber zurück.
 * base: Beginn des 5-s-Rasters (nach einer Verbindungslücke > 0). Referenz: reference/live_metrics.py.
 * poll(end) → Ereignisse, solange Schläge bis end entschieden sind:
 *   { type: 'rmssd', T, t0, session, last60, first, before, checkStrap }   session, last60 = { value, n, replacedPct, valid } (last60 auch null)
 *   { type: 'collect', what: 'rmssd', T, t0, left, before }                noch kein Wert in diesem Abschnitt
 * valid = höchstens 5 % der Schläge im jeweiligen Fenster ersetzt (sonst grau). first: erster gültiger Wert; before: Sitzungswert des vorigen Abschnitts.
 */
export class LiveRmssd {
  constructor({ sections = [0], base = 0 } = {}) {
    this.beats = []; this.base = base; this.next = base + LIVE.rmssdFirst; this.headDone = false;
    this.first = null; this.before = null; this.invalidRun = 0; this.state = null; this.cur = null;
    this.set(sections);
  }
  set(sections) { this.sections = [...sections].sort((a, b) => a - b); }
  add(beats) {
    for (const b of beats) this.beats.push({ t: b.t, raw: b.raw, rr: b.rr, replaced: b.replaced });
    if (!this.headDone && this.beats.length >= HEAD.upto) this._head();
  }
  _head() {
    this.headDone = true;
    const ref = median(this.beats.slice(HEAD.n, HEAD.upto).map((b) => b.raw));
    for (const b of this.beats.slice(0, HEAD.n)) if (b.raw > HEAD.hi * ref || b.raw < HEAD.lo * ref) { b.rr = ref; b.replaced = true; }
  }
  /** Startpunkt des Abschnitts, zu dem T gehört */
  t0At(T) { return this.sections.findLast((s) => s < T) ?? this.sections[0]; }
  _stat(a, b) {
    const w = windowOf(this.beats, a, b);
    return w.n >= LIVE.rmssdMin ? { value: rmssdOf(w.sel.map((x) => x.rr)), n: w.n, replacedPct: w.replacedPct, valid: w.replacedPct <= LIVE.rmssdMaxPct } : null;
  }
  _at(T, t0) {
    const session = T - t0 >= LIVE.rmssdLead - 1e-9 ? this._stat(t0, T) : null;
    return { session, last60: session && this._stat(Math.max(T - LIVE.rmssdWin, t0), T) };
  }
  poll(end) {
    const ev = [];
    for (; end > this.next; this.next += LIVE.rmssdStep) {
      const T = this.next, t0 = this._enter(T), { session, last60 } = this._at(T, t0);
      this.invalidRun = last60 && !last60.valid ? this.invalidRun + 1 : 0;
      if (!session) continue;
      if (last60?.valid) this.first ??= { T, value: last60.value };
      ev.push(this.state = { type: 'rmssd', T, t0, session, last60, first: this.first, before: this.before, checkStrap: this.invalidRun >= LIVE.strapRun });
    }
    const t0 = this._enter(end);
    if (this.state?.type !== 'rmssd' || this.state.t0 !== t0) {
      const step = LIVE.rmssdStep, due = this.base + Math.max(LIVE.rmssdFirst, Math.ceil((t0 + LIVE.rmssdLead - this.base) / step - 1e-9) * step);
      ev.push(this.state = { type: 'collect', what: 'rmssd', T: end, t0, left: Math.max(1, Math.ceil(Math.max(due, this.next) - end)), before: this.before });
    }
    return ev;
  }
  /** Beim Eintritt in einen neuen Abschnitt den Sitzungswert des vorigen festhalten */
  _enter(T) {
    const t0 = this.t0At(T);
    if (this.cur != null && t0 > this.cur && t0 < T && this.sections.includes(this.cur)) { const s = this._at(t0, this.cur).session; this.before = s?.valid ? { T: t0, value: s.value } : null; }
    return (this.cur = t0);
  }
}

/**
 * Ein Live-Rechner je Aufnahme. feed(rrList) → Ereignisse:
 *   { type: 'rmssd', … }, { type: 'collect', what: 'rmssd', … }   (siehe LiveRmssd)
 *   { type: 'alpha', T, value, valid, n, replacedPct, alert }
 *   { type: 'hub', cycle, T, value, mean3 }
 *   { type: 'strap', T, replacedPct, checkStrap }   (Gehen, Aktivität: Gurtkontakt, alle 5 s ab 60 s)
 *   { type: 'collect', what: 'alpha', left }   (vor dem ersten Fenster)
 * opts: { rmssd: bool, sections: Startpunkte t0 der Live-RMSSD (s), alpha: bool, strap: bool, alphaThreshold, walkEnd: Gurtzeit des Stehenbleibens (s) | null,
 *         pacer: { start_s, cycle_s } | null }
 */
export class LiveCalc {
  constructor(opts = {}) {
    this.o = { rmssd: true, sections: [0], alpha: false, strap: false, alphaThreshold: 0.75, alphaAlert: true, walkEnd: null, pacer: null, ...opts };
    this.f = new LiveFilter(); this.beats = []; this.rm = new LiveRmssd({ sections: this.o.sections }); this.nextA = LIVE.alphaFirst; this.nextHub = 0;
    this.nextS = LIVE.rmssdWin; this.strapBad = 0;
    this.al = { belowRun: 0, lastAlertT: -Infinity }; this.hubs = [];
  }
  set(opts) { Object.assign(this.o, opts); if (opts.sections) this.rm.set(opts.sections); }
  /** Gurtzeit bis zu der alle Schläge entschieden sind (Ende des ältesten noch offenen Schlags) */
  get rawEnd() { return this.f.cum / 1000; }
  feed(rrList) {
    const ev = [];
    for (const rr of rrList) { const done = this.f.push(rr); this.beats.push(...done); if (this.o.rmssd) this.rm.add(done); }
    const openEnd = this.rawEnd; // der letzte Rohabstand ist noch offen; alle mit Ende < openEnd sind entschieden
    if (this.o.rmssd) ev.push(...this.rm.poll(openEnd));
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
