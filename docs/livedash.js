// Live-Dashboard: laufende Werte (Puls, RMSSD, DFA α1, Stressindex), Alarm und der Zwischenspeicher für „Capture“.
// Reine Funktionen und Klassen ohne Browser-Bezug, damit sie getestet werden können. Nur Anzeige: Der Bericht nach einer
// Aufnahme rechnet weiter mit der vollständigen Fehlerkorrektur (kardio_report.py bzw. analysis/auswertung.js).
import { LiveFilter, LiveRmssd, alphaAlertStep, LIVE } from './live.js';
import { dfaAlpha1, detrendRr, baevsky } from './analysis/hrv.js';

export const DASH = {
  hrWin: 10, hrStep: 2, hrFirst: 6,
  rmssdWin: LIVE.rmssdWin, // Rechnung: LiveRmssd in live.js
  alphaWin: 120, alphaStep: 20, alphaFirst: 120, alphaMin: 50,
  siWin: 300, siStep: 10, siFirst: 300, siMin: 100, // Stressindex nur mit vollem 5-min-Fenster: kürzere Fenster ergeben deutlich höhere Werte
  maxReplacedPct: 3, siUnsurePct: 5, pulseGap: 60,
  keepS: 1800, // längster Verlauf („alles“)
  bufferS: 900, // Zwischenspeicher für Capture
  captureMinS: 60,
  /**
   * Bewegung: ab so vielen bewegten Sekunden im eigenen Zeitfenster gilt ein Wert als unsicher, also auch noch nach der Bewegung, bis sie aus dem
   * Fenster gefallen ist. Nur RMSSD und Stressindex: Beide sind Ruhewerte, und schon wenige Fehlschläge oder ein Pulssprung verändern sie stark.
   * Puls (Mittel über 10 s) und α1 (für Belastung gedacht) bleiben gültig; bei ihnen zählt nur, ob das Signal selbst gestört ist.
   * Die Sekunden sind Annahmen: Ein kurzer Ruck zählt nicht, einmal Umdrehen oder Aufstehen schon.
   */
  moveS: { rmssd: 4, si: 8 },
};
const MOVED = 2; // Kennzeichen eines Punktes: 1 = Störungen, 2 = Bewegung

/**
 * Welche Werte und Verläufe die Live-Anzeige je Messart zeigt (protocol wie in app.js: ruhe, frei, stehtest, uebung, gehen,
 * aktivitaet; live = Reiter „Live“). tiles: Kacheln, time: Zeitkachel steht zwischen ihnen, hrLine: Pulsgrenze als Linie im Pulsverlauf,
 * all: alle Kacheln zeigen ihre Kurve gleichzeitig. Stressindex nur in Ruhe: Baevsky gilt für ruhende Kurzzeitmessungen in gleichbleibender Lage; beim Gehen, in der
 * Erholung, beim Wechsel Liegen→Stehen und bei getaktetem Atmen ist das 5-min-Fenster nicht vergleichbar.
 * RMSSD beim Gehen weggelassen: Bewegung stört ihn, und er wird dort nicht gedeutet.
 */
export function dashConfig(protocol) {
  switch (protocol) {
    case 'gehen': case 'aktivitaet': return { tiles: ['hr', 'alpha'], time: true, hrLine: true };
    case 'ekg': return { tiles: [], time: false, hrLine: false }; // eigene Ansicht mit laufendem EKG
    case 'uebung': return { tiles: [], time: false, hrLine: false }; // eigene Kacheln unter dem Atembild
    case 'stehtest': return { tiles: ['hr', 'rmssd'], time: false, hrLine: false };
    case 'live': return { tiles: ['hr', 'rmssd', 'alpha', 'si'], time: false, hrLine: false, all: true };
    default: return { tiles: ['hr', 'rmssd', 'alpha', 'si'], time: false, hrLine: false };
  }
}

/** Kurvenpunkt aus einem Live-RMSSD-Ereignis: [T, letzte 60 s, Kennzeichen, Sitzung, Kennzeichen]; Kennzeichen 0 = gültig, 1 = Störungen, 2 = Bewegung */
export function rmssdPoint(e, moved) {
  const flag = (x) => (moved ? MOVED : x && !x.valid ? 1 : 0);
  return [e.T, e.last60?.value ?? null, flag(e.last60), e.session?.value ?? null, flag(e.session)];
}

const mean = (a) => a.reduce((p, q) => p + q, 0) / a.length;

/**
 * Laufende Werte aus den RR-Abständen. Zeitachse T = Summe der RR-Abstände seit dem Start (Gurtzeit, s).
 * Reihen: hr, rmssd (rmssdPoint), alpha, si als [T, Wert | null] (null = ungültiges Fenster). rm.state: Live-RMSSD „Sitzung“ seit dem Verbinden
 * bzw. seit der letzten Lücke und „letzte 60 s“.
 */
export class LiveDash {
  constructor(opts = {}) {
    this.o = { alphaThreshold: 0.75, hrLimit: null, alarm: false, ...opts };
    this.f = new LiveFilter(); this.beats = []; this.rm = new LiveRmssd();
    this.s = { hr: [], rmssd: [], alpha: [], si: [] };
    this.next = { hr: DASH.hrFirst, alpha: DASH.alphaFirst, si: DASH.siFirst };
    this.al = { belowRun: 0, lastAlertT: -Infinity }; this.pulseT = -Infinity;
    this.moves = []; this.gaps = 0; this.lastQ = { n: 0, pct: 0 };
  }
  set(o) { Object.assign(this.o, o); }
  get T() { return this.f.cum / 1000; }
  /** Verbindung war weg: Lücke in den Verläufen markieren, Fehlerfilter und Fenster beginnen neu */
  gap() {
    this.gaps++;
    const T = this.T;
    for (const k of Object.keys(this.s)) this.s[k].push([T, null]);
    this.f = new LiveFilter(); this.f.cum = T * 1000; this.beats = []; this.rm = new LiveRmssd({ sections: [T], base: T });
    this.next = { hr: T + DASH.hrFirst, alpha: T + DASH.alphaFirst, si: T + DASH.siFirst };
    this.al.belowRun = 0;
  }
  /** Eine Sekunde mit (true) oder ohne Bewegung laut Beschleunigungssensor; ohne Sensor nie aufgerufen, dann gilt nichts als bewegt */
  motion(moving) {
    if (moving) this.moves.push(this.T);
    const lim = this.T - DASH.siWin;
    while (this.moves.length && this.moves[0] <= lim) this.moves.shift();
  }
  /** Steckt im Zeitfenster des Werts, das bei T endet, zu viel Bewegung? t0: Startpunkt des Abschnitts, davor zählt nichts (Einschwingen) */
  moved(k, T = this.T, t0 = -Infinity) {
    const need = DASH.moveS[k]; if (!need) return false;
    const from = Math.max(T - DASH[`${k}Win`], t0);
    return this.moves.reduce((n, t) => n + (t > from && t <= T ? 1 : 0), 0) >= need;
  }
  _win(a, b) {
    const sel = this.beats.filter((x) => x.t > a && x.t <= b), nRep = sel.filter((x) => x.replaced).length;
    return { sel, n: sel.length, pct: sel.length ? (100 * nRep) / sel.length : 0 };
  }
  /** rrList in ms; gibt Alarm-Ereignisse zurück: { type: 'alpha' | 'pulse', T, value } */
  feed(rrList) {
    const ev = [];
    for (const rr of rrList) { const done = this.f.push(rr); this.beats.push(...done); this.rm.add(done); }
    const end = this.T; // der letzte Abstand ist noch offen
    while (end > this.next.hr) { const e = this._hr(this.next.hr); if (e) ev.push(e); this.next.hr += DASH.hrStep; }
    for (const e of this.rm.poll(end)) if (e.type === 'rmssd') this.s.rmssd.push(rmssdPoint(e, this.moved('rmssd', e.T, e.t0)));
    while (end > this.next.alpha) { const e = this._alpha(this.next.alpha); if (e) ev.push(e); this.next.alpha += DASH.alphaStep; }
    while (end > this.next.si) { this._si(this.next.si); this.next.si += DASH.siStep; }
    const keepFrom = end - DASH.siWin - 30;
    if (this.beats.length > 800 && this.beats[0].t < keepFrom) this.beats = this.beats.filter((x) => x.t >= keepFrom);
    const lim = end - DASH.keepS;
    for (const k of Object.keys(this.s)) { const a = this.s[k]; let i = 0; while (i < a.length && a[i][0] < lim) i++; if (i > 200) this.s[k] = a.slice(i); }
    return ev;
  }
  _hr(T) {
    const w = this._win(T - DASH.hrWin, T);
    if (w.n < 3) { this.s.hr.push([T, null]); return null; }
    const v = 60000 / mean(w.sel.map((x) => x.rr));
    this.s.hr.push([T, v]);
    if (this.o.alarm && this.o.hrLimit && v > this.o.hrLimit && T - this.pulseT >= DASH.pulseGap) { this.pulseT = T; return { type: 'pulse', T, value: v }; }
    return null;
  }
  _alpha(T) {
    const w = this._win(T - DASH.alphaWin, T);
    let v = w.n >= DASH.alphaMin ? dfaAlpha1(detrendRr(Float64Array.from(w.sel, (x) => x.rr))) : null;
    const valid = v != null && Number.isFinite(v) && w.pct <= DASH.maxReplacedPct;
    if (!valid) v = null;
    this.s.alpha.push([T, v]);
    if (!this.o.alarm) { this.al.belowRun = 0; return null; }
    const hit = alphaAlertStep(this.al, { T, value: v, valid }, { alphaThreshold: this.o.alphaThreshold, alphaAlert: true });
    return hit ? { type: 'alpha', T, value: v } : null;
  }
  _si(T) {
    const w = this._win(T - DASH.siWin, T);
    if (w.n < DASH.siMin) { this.s.si.push([T, null]); return; }
    // wie im Bericht ab 3.4.0: nicht trendbereinigte RR-Folge (die Trendbereinigung verdoppelt den Index)
    const si = baevsky(Float64Array.from(w.sel, (x) => x.rr)).si;
    this.s.si.push([T, Number.isFinite(si) ? si : null, this.moved('si', T) ? MOVED : w.pct > DASH.siUnsurePct ? 1 : 0]);
  }
  last(k) { const a = this.s[k]; for (let i = a.length - 1; i >= 0; i--) if (a[i][1] != null) return a[i]; return null; }
  /** Mittel der gültigen Punkte der letzten sec Sekunden; null ohne Punkte */
  avg(k, sec) {
    const lim = this.T - sec, v = this.s[k].filter(([t, x]) => x != null && t > lim).map(([, x]) => x);
    return v.length ? mean(v) : null;
  }
  range(k, sec) {
    const lim = this.T - sec, v = this.s[k].filter(([t, x]) => x != null && t > lim).map(([, x]) => x);
    return v.length ? { min: Math.min(...v), max: Math.max(...v) } : null;
  }
  /** Änderung des Pulses gegenüber vor 60 s */
  hrTrend() {
    const cur = this.last('hr'); if (!cur) return null;
    const old = this.s.hr.filter(([t, x]) => x != null && t <= cur[0] - 60 && t > cur[0] - 70).at(-1);
    return old ? cur[1] - old[1] : null;
  }
  /** Anteil ersetzter Schläge in den letzten 5 Minuten */
  quality() { const w = this._win(this.T - 300, this.T); return { n: w.n, pct: w.pct }; }
  /** Punkte der letzten sec Sekunden (für das Diagramm) */
  points(k, sec) { const lim = this.T - sec; return this.s[k].filter(([t]) => t > lim); }
  isUnsure(k) { const l = this.last(k); return !!(l && l[2]); }
}

/**
 * Zwischenspeicher der letzten Minuten (RR und EKG) im Format der Aufnahmen. Nichts geht auf den Speicher des
 * Geräts, solange nicht „Capture“ gedrückt wird. snapshot() liefert Rohdaten, die wie eine Aufnahme gespeichert
 * werden: Zeitachse und Sample-Index beginnen bei 0.
 */
export class CaptureBuffer {
  constructor({ maxS = DASH.bufferS, fs = 130 } = {}) {
    this.maxS = maxS; this.fs = fs;
    this.frames = []; this.rr = []; this.seq = 0; this.lastTs = null; this.tCum = 0; this.rrIndex = 0;
    this.skipFirstRr = true; this.dups = 0; this.reconnectsAt = [];
    this.t0 = null;
  }
  addEcg(f, arrival) {
    const n = f.samples.length;
    let miss = 0;
    if (this.lastTs !== null) {
      if (f.ts === this.lastTs) { this.dups++; return; }
      const dt = Number(f.ts - this.lastTs);
      if (dt >= 0) { const m = Math.round(dt * this.fs / 1e9) - n; if (m > 2) miss = m; }
    }
    this.lastTs = f.ts; this.seq += miss;
    this.t0 ??= arrival;
    this.frames.push({ seq: this.seq, ts: f.ts.toString(), miss, arr: +(arrival - this.t0).toFixed(1), s: Array.from(f.samples) });
    this.seq += n;
    const old = this.seq - (this.maxS + 30) * this.fs;
    let i = 0; while (i < this.frames.length - 1 && this.frames[i].seq + this.frames[i].s.length < old) i++;
    if (i > 40) this.frames = this.frames.slice(i);
  }
  addRr(m, arrival) {
    if (this.skipFirstRr) { this.skipFirstRr = false; return; } // die erste Meldung kann RR von vor dem Start enthalten
    this.t0 ??= arrival;
    for (const raw of m.rr) {
      const ms = raw / 1.024; this.tCum += ms;
      this.rr.push([this.rrIndex++, Math.round(this.tCum), raw, ms.toFixed(2), m.hr, '0x' + m.flags.toString(16).padStart(2, '0'),
        m.contactSupported, m.contactDetected, (arrival - this.t0).toFixed(1)]);
    }
    const old = this.tCum - (this.maxS + 30) * 1000;
    let i = 0; while (i < this.rr.length - 1 && this.rr[i][1] < old) i++;
    if (i > 40) this.rr = this.rr.slice(i);
  }
  /** Verbindung wurde neu aufgebaut: ab hier ist die RR-Zeitachse nicht lückenlos */
  reconnected() { this.reconnectsAt.push({ rrIndex: this.rrIndex, seq: this.seq, tMs: this.tCum }); this.skipFirstRr = true; }
  /** verfügbare Sekunden (RR-Achse), höchstens maxS */
  seconds() {
    if (!this.rr.length) return 0;
    const r0 = this.rr[0];
    return Math.min(this.maxS, (this.tCum - (r0[1] - Number(r0[3]))) / 1000);
  }
  snapshot(sec = this.maxS) {
    const avail = this.seconds(), want = Math.min(sec, avail);
    if (want <= 0) return null;
    const cut = this.tCum - want * 1000;
    const rows = this.rr.filter((r) => r[1] - Number(r[3]) >= cut - 1);
    if (!rows.length) return null;
    const start = rows[0][1] - Number(rows[0][3]);
    const seconds = (this.tCum - start) / 1000;
    const rr = rows.map((r, i) => [i, Math.round(r[1] - start), r[2], r[3], r[4], r[5], r[6], r[7], r[8]]);
    // EKG: die letzten `seconds` Sekunden, ab dem ersten Datenblock, der in diesen Bereich reicht
    const endSeq = this.seq, firstSeq = endSeq - Math.round(seconds * this.fs);
    let k = 0; while (k < this.frames.length - 1 && this.frames[k].seq + this.frames[k].s.length <= firstSeq) k++;
    const base = this.frames[k]?.seq ?? 0, a0 = this.frames[k]?.arr ?? 0;
    const frames = this.frames.slice(k).map((f) => ({ ...f, seq: f.seq - base, arr: Math.max(0, +(f.arr - a0).toFixed(1)) }));
    const gaps = frames.filter((f) => f.miss > 0);
    const re = this.reconnectsAt.filter((x) => x.tMs - start >= 0);
    return {
      rr, frames, seconds, gaps: gaps.length, missingSamples: gaps.reduce((a, f) => a + f.miss, 0),
      samples: frames.reduce((a, f) => a + f.s.length, 0), duplicates: 0, reconnects: re.length,
      warnings: re.map((x) => `Neu verbunden ab RR-Index ${Math.max(0, x.rrIndex - rows[0][0])}: RR-Zeitachse (t_ms) ab hier nicht lückenlos`),
      fsEst: this._fs(frames),
    };
  }
  _fs(frames) {
    if (frames.length < 20) return null;
    const a = frames[0], b = frames.at(-1);
    const dt = Number(BigInt(b.ts) - BigInt(a.ts)) / 1e9, n = b.seq + b.s.length - (a.seq + a.s.length);
    const fs = dt > 5 ? n / dt : null;
    return fs && fs > 120 && fs < 140 ? Math.round(fs * 1000) / 1000 : null;
  }
}

export { LIVE };
