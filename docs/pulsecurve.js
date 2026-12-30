// Pulskurve beim Atmen mit Gurt (drittes Atembild neben Monstera und Panda): oben der Puls Schlag für Schlag, darunter die Atemkurve auf
// derselben Zeitachse. Nur Anzeige, ohne Browser-Bezug; keine style-Attribute wegen der strengen CSP.
import { LiveFilter } from './live.js';
import { niceTicks } from './liveview.js';
import { BREATH, cycleS, inhaleExhale } from './breath.js';
import { fillAt } from './breathview.js';

export const PC = {
  past: 40, ahead: 8, // Sekunden vor und nach „jetzt“
  minSpan: 12, // kleinste Spanne der Pulsachse (/min), damit kleine Schwankungen nicht wie große aussehen
  lag: 20, // Pakete, aus denen der Versatz zwischen Gurt und Uhr bestimmt wird
  gapS: 3, // fehlen so viele Sekunden an Herzschlägen, wird die Kurve unterbrochen
};
const OK = 0.2; // der jüngste Schlag ist noch ungeprüft und erscheint nur, wenn er so nah am vorigen liegt
const W = 340, H = 300, L = 30, R = 8, TOP = 62, BOT = 206, W0 = 288, WH = 58; // Pulsfeld von TOP bis BOT, Atemkurve mit Grundlinie W0

/**
 * Herzschläge auf der Uhr des Handys. Der Gurt meldet Abstände gesammelt und verspätet; das Paket mit der kleinsten Verspätung unter
 * den letzten legt fest, wann die Schläge wirklich waren. Fehler (Aussetzer, doppelt gezählte Schläge) ersetzt LiveFilter.
 */
export class PulseTrace {
  constructor({ speed = 1 } = {}) { this.speed = speed; this.segs = []; this._fresh(); }
  _fresh() { this.f = new LiveFilter(); this.d = []; this.cur = null; }
  /** rrList in ms, now = Ankunft in s */
  push(rrList, now) {
    if (!rrList.length) return;
    const sum = rrList.reduce((a, b) => a + b, 0) / 1000;
    if (this.cur && now - (this.f.cum / 1000 + sum) - this.cur.off > PC.gapS * this.speed) this._fresh();
    if (!this.cur) this.segs.push(this.cur = { off: 0, pts: [], tail: null });
    for (const rr of rrList) for (const b of this.f.push(rr)) this.cur.pts.push([b.t, 60000 / b.rr]);
    this.d.push(now - this.f.cum / 1000); if (this.d.length > PC.lag) this.d.shift();
    this.cur.off = Math.min(...this.d);
    const v = 60000 / rrList.at(-1), p = this.cur.pts.at(-1);
    this.cur.tail = p && Math.abs(v / p[1] - 1) <= OK ? [this.f.cum / 1000, v] : null;
    const lim = now - 2 * PC.past;
    for (const s of this.segs) while (s.pts.length && s.pts[0][0] + s.off < lim) s.pts.shift();
    this.segs = this.segs.filter((s) => s === this.cur || s.pts.length);
  }
  /** Zusammenhängende Stücke ab der Zeit from: [[[t, Puls], …], …] */
  runs(from) {
    return this.segs.map((s) => [...s.pts, ...(s.tail ? [s.tail] : [])].map(([t, v]) => [t + s.off, v]).filter(([t]) => t >= from)).filter((r) => r.length);
  }
}

/** Pulsachse: passt sich weich an, damit die Kurve nicht springt. prev = { lo, hi } vom letzten Bild oder null, k = Anteil je Bild */
export function pulseRange(runs, prev, k = 1) {
  const v = runs.flat().map((p) => p[1]);
  if (!v.length) return prev;
  let lo = Math.min(...v), hi = Math.max(...v); const pad = Math.max((hi - lo) * 0.08, (PC.minSpan - (hi - lo)) / 2);
  lo -= pad; hi += pad;
  return prev ? { lo: prev.lo + (lo - prev.lo) * k, hi: prev.hi + (hi - prev.hi) * k } : { lo, hi };
}

/**
 * runs aus PulseTrace, range aus pulseRange, now in s; breath = { key, from, to } Beginn und Ende des Takts auf derselben Zeit oder null.
 * silent: seit Sekunden keine Herzschläge, dann keine große Zahl.
 */
export function pulseCurveSvg({ runs, range, now, breath = null, silent = false }) {
  const T0 = now - PC.past, T1 = now + PC.ahead, X = (t) => L + ((t - T0) / (T1 - T0)) * (W - L - R), f = (v) => v.toFixed(1);
  let back = '', wave = '', pulse = '';
  if (breath) {
    const { key, from, to } = breath, c = cycleS(key), { inhale } = inhaleExhale(key), Y = (t) => W0 - fillAt(key, t - from) * WH;
    const line = (a, b) => { const n = Math.max(1, Math.ceil((b - a) / 0.4)), o = []; for (let i = 0; i <= n; i++) { const t = a + (b - a) * i / n; o.push(`${f(X(t))} ${f(Y(i === n ? t - 1e-6 : t + 1e-6))}`); } return 'M' + o.join('L'); };
    const a = Math.max(T0, from), b = Math.min(T1, to); let rise = '';
    for (let t = from + Math.floor((a - from) / c) * c; b > a && t < b - 1e-6; t += c) {
      const s = Math.max(a, t), e = Math.min(b, t + inhale);
      if (e > s) { back += `<rect class="pu-in" x="${f(X(s))}" y="${TOP - 6}" width="${f(X(e) - X(s))}" height="${W0 - TOP + 12}"/>`; rise += line(s, e); }
    }
    if (b > a) wave = `<path class="bw-l" d="${line(a, b)}"/><path class="bw-r" d="${rise}"/>${now >= from && now < to ? `<circle class="bw-d" cx="${f(X(now))}" cy="${f(Y(now))}" r="8"/>` : ''}`;
  }
  const last = runs.at(-1)?.at(-1);
  if (range) {
    const Y = (v) => BOT - ((Math.min(range.hi, Math.max(range.lo, v)) - range.lo) / (range.hi - range.lo)) * (BOT - TOP);
    for (const v of niceTicks(range.lo, range.hi, 3)) pulse += `<line class="lc-grid" x1="${L}" x2="${W - R}" y1="${f(Y(v))}" y2="${f(Y(v))}"/><text class="lc-txt" x="${L - 5}" y="${f(Y(v) + 3.5)}" text-anchor="end">${v}</text>`;
    pulse += `<path class="lc-line" fill="none" d="${runs.map((r) => 'M' + r.map(([t, v]) => `${f(X(t))} ${f(Y(v))}`).join('L')).join('')}"/>`;
    if (last && !silent) pulse += `<circle class="lc-dot" cx="${f(X(last[0]))}" cy="${f(Y(last[1]))}" r="5"/>`;
  }
  if (!last) pulse += `<text class="pu-u" x="${W / 2}" y="${(TOP + BOT) / 2}" text-anchor="middle">warte auf Herzschläge …</text>`;
  return `<svg class="pu m-hr" viewBox="0 0 ${W} ${H}" aria-hidden="true">${back}<text class="pu-u" x="${L}" y="42">Puls <tspan class="pu-v">${last && !silent ? Math.round(last[1]) : '–'}</tspan> /min</text>${pulse}${wave}</svg>`;
}
