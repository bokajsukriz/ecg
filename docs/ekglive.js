// Laufende EKG-Aufnahme: Rechnung für die Markierungen (im Worker) und die Kurve auf dem Bildschirm (Canvas, wie am Monitor von links nach rechts).
import { ecgRhythm } from './analysis/ecgrhythm.js';
import { mean } from './analysis/num.js';

export const LR = { fs: 130, winS: 30, firstS: 8, stepS: 1, edgeS: 0.7, veryFast: 150, fastS: 30, quiet: false, moveS: 2, moveBad: 0.5 };

/** quiet: Messungen in Bewegung. Bewegte Stellen nur markieren, wenn das EKG in moveS Sekunden davor und danach ungestört ist; sie tragen move: true */
/** Fortlaufende Einordnung der Schläge. push() → null oder { learning, beats: [[Nummer des Werts, Klasse]], spots, hr, quality, veryFast } */
export class LiveRhythm {
  constructor(o = {}) { this.o = { ...LR, ...o }; this.pk = []; this.end = 0; this.next = null; this.done = -1; this.moved = new Set(); this.fastFrom = null; this.pend = []; this.seen = new Set(); }
  motion(on) { if (on) this.moved.add(Math.floor(this.end / this.o.fs)); }
  push(seq, s) {
    const { fs, winS, firstS, stepS } = this.o;
    this.start ??= seq; this.pk.push([seq, s]); this.end = seq + s.length;
    while (this.pk.length > 1 && this.pk[1][0] <= this.end - winS * fs) this.pk.shift();
    this.next ??= this.start + firstS * fs;
    if (this.end < this.next) return null;
    this.next = this.end + stepS * fs;
    return this.run();
  }
  /** Ansicht mitten in der Messung geöffnet: die letzten Pakete auf einmal, nur eine Rechnung. after: bis hier schon gemeldet */
  fill({ packets, moved = [], after = -1 }) {
    this.done = after; if (!packets.length) return null;
    const { fs, firstS, stepS } = this.o; this.pk = packets.slice(); this.start = packets[0][0]; const l = packets.at(-1); this.end = l[0] + l[1].length;
    for (const k of moved) this.moved.add(k);
    this.next = this.start + firstS * fs; if (this.end < this.next) return null;
    this.next = this.end + stepS * fs; return this.run();
  }
  /** In Bewegung nur markieren, wo das EKG auch rundherum (moveS) sauber ist: bewegt und Störung in der Nähe → nicht beurteilt. bad: Störungen, s ab Aufnahmebeginn */
  moving(p0, p1 = p0) { for (let k = Math.floor(p0 / this.o.fs) - 1; k <= Math.floor(p1 / this.o.fs) + 1; k++) if (this.moved.has(k)) return true; return false; }
  /** Klasse für die Anzeige. Frühe Schläge mit normaler Form sind in Bewegung nicht verlässlich zu erkennen und bleiben dort ohne Zeichen */
  cls(a, b) { const p = a + b.p; return this.shaky(p) ? 'X' : b.c === 'S' && this.o.quiet && this.moving(p) ? 'N' : b.c; }
  shaky(p0, p1 = p0) { const { fs, quiet, moveS, moveBad } = this.o; return quiet && this.moving(p0, p1) && this.bad.reduce((n, m) => n + Math.max(0, Math.min(m.b, p1 / fs + moveS) - Math.max(m.a, p0 / fs - moveS)), 0) > moveBad; }
  run() {
    const { fs } = this.o, edgeS = this.o.quiet ? this.o.moveS + 0.2 : this.o.edgeS, moved = this.moving(this.end - fs, this.end), a = this.pk[0][0], x = [], t = [];
    for (const [q, s] of this.pk) for (let i = 0; i < s.length; i++) { x.push(s[i]); t.push((q - a + i) / fs); }
    const s0 = Math.floor(a / fs), R = ecgRhythm({ ecg_uV: x, time_s: t }, fs, fs, { moving: new Set([...this.moved].map((k) => k - s0)) });
    const recent = (this.end - a) / fs - 4;
    if (!R) return { learning: false, beats: [], spots: [], hr: null, quality: 'unruhig', veryFast: false, moved };
    this.bad = R.mask.map((m) => ({ a: m.a + a / fs, b: m.b + a / fs }));
    const bad = R.mask.reduce((p, m) => p + Math.max(0, m.b - Math.max(m.a, recent)), 0), quality = bad > 1.2 ? 'unruhig' : 'gut';
    // Schläge am Rand des Fensters sind noch nicht sicher: Filterrand, und der Abstand zum nächsten fehlt
    const lim = this.end - edgeS * fs, beats = [], spots = [], B = R.beats;
    for (let k = 1; k < B.length - 1; k++) {
      const p = a + B[k].p; if (B[k + 1].p + a > lim) break;
      if (p <= this.done + 0.12 * fs) continue;
      this.done = p; beats.push([p, this.cls(a, B[k])]);
    }
    const first = beats[0]?.[0] ?? Infinity;
    for (const e of R.events) {
      const p0 = a + B[e.i0].p, p1 = a + B[e.i1].p; if (p1 < first || p1 > this.done || this.shaky(p0, p1)) continue;
      const move = this.o.quiet && this.moving(p0, p1);
      const E = 'extra paar serie'.includes(e.type);
      if (E && move && !e.wide) continue;
      if (!E && !['pause', 'auslasser'].includes(e.type)) continue;
      // Eine Folge früher Schläge kann über zwei Durchläufe wachsen: dieselbe Stelle, nur mit mehr Schlägen
      spots.push({ p: p0, p1, type: e.type, n: e.n, s: e.s, wide: e.wide, move, snip: this.strip(R, a, B[e.i0].p) });
    }
    for (const [type, step] of [['bigeminus', 2], ['trigeminus', 3]]) for (const e of R.events) if (e.type === type) for (let k = e.i0; k <= e.i1; k += step) { const p = a + B[k].p; if (p >= first && p <= this.done && 'VS'.includes(this.cls(a, B[k]))) spots.push({ p, p1: p, type: 'extra', n: 1, wide: B[k].c === 'V', move: this.o.quiet && this.moving(p), snip: this.strip(R, a, B[k].p) }); }
    const d = B.slice(-10).filter((b, k, l) => k && b.dt && b.c !== 'X' && l[k - 1].c !== 'X').map((b) => b.dt), hr = d.length >= 4 && quality === 'gut' ? 60 / mean(d) : null;
    this.fastFrom = hr > this.o.veryFast ? this.fastFrom ?? this.end : null;
    return { learning: false, beats, spots: spots.sort((p, q) => p.p - q.p), hr, quality, veryFast: this.fastFrom != null && (this.end - this.fastFrom) / fs >= this.o.fastS, moved };
  }
  /** 4 s um eine Stelle für das stehende Bild */
  strip(R, a, p) {
    const f = R.fs, k0 = Math.max(0, p - 2 * f), k1 = Math.min(R.S.n, p + 2 * f);
    return { fs: f, t0: (a + k0) / f, v: Array.from(R.S.xm.subarray(k0, k1), (v) => (Number.isFinite(v) ? Math.round(v) : null)), marks: R.beats.filter((b) => b.p >= k0 && b.p < k1 && !'NX'.includes(this.cls(a, b))).map((b) => [b.p - k0, b.c]) };
  }
}

// ------------------------------------------------------------------ Kurve
export const SCREEN = { lagS: 0.9, mmPx: 4.6, gapS: 0.35, frame: 60, zero: 0.65 };
/**
 * EKG-Kurve auf zwei übereinanderliegenden Canvas (Raster, Kurve). Die Pakete des Gurts kommen etwa alle 0,6 s; gezeigt wird mit 0,9 s Abstand, damit
 * die Kurve gleichmäßig läuft. Fehlende Werte bleiben leer. Sichtbarer Hochpass: ein einfaches Filter gegen das Wandern der Nulllinie.
 */
export class EkgScreen {
  constructor(grid, cv, { speed = 1 } = {}) {
    this.grid = grid; this.cv = cv; this.speed = speed; this.fs = LR.fs; this.n = this.fs * 40; this.ring = new Float32Array(this.n).fill(NaN); this.end = 0; this.pos = null; this.marks = []; this.felt = [];
    this.mmS = 25; this.lp = null; this.last = 0; this.raf = 0; this.gain = 10; this.on = false;
  }
  push(seq, s) {
    if (seq - this.end > this.fs) this.lp = null;
    for (let k = Math.max(this.end, seq - this.n); k < seq; k++) this.ring[k % this.n] = NaN;
    for (let i = 0; i < s.length; i++) { this.lp ??= s[i]; this.lp += (s[i] - this.lp) * 0.02; this.ring[(seq + i) % this.n] = s[i] - this.lp; }
    this.end = seq + s.length;
  }
  addMarks(l) { this.marks.push(...l.filter(([, c]) => c !== 'N')); if (this.marks.length > 200) this.marks.splice(0, 100); }
  start() { if (this.on) return; this.on = true; this.size(); this.raf = requestAnimationFrame((t) => this.tick(t)); }
  stop() { this.on = false; cancelAnimationFrame(this.raf); }
  /** Größe und Farben übernehmen, Raster zeichnen */
  size() {
    const w = this.cv.clientWidth, h = this.cv.clientHeight, r = Math.min(2, globalThis.devicePixelRatio || 1); if (!w || !h) return;
    const c = getComputedStyle(this.cv), col = (k) => c.getPropertyValue(k).trim();
    Object.assign(this, { w, h, r, mm: SCREEN.mmPx * Math.max(1, h / 190), up: 5 * Math.round(h / (SCREEN.mmPx * Math.max(1, h / 190)) * SCREEN.zero / 5), col: { line: col('--ek-l'), g5: col('--ek-g5'), g1: col('--ek-g1'), mark: col('--ek-m'), gap: col('--ek-gap'), felt: col('--ek-f') } });
    for (const x of [this.grid, this.cv]) { x.width = Math.round(w * r); x.height = Math.round(h * r); }
    const g = this.grid.getContext('2d'); g.scale(r, r);
    const lines = (step, color, lw) => { g.beginPath(); g.strokeStyle = color; g.lineWidth = lw; for (let x = 0; x <= w; x += step * this.mm) { g.moveTo(x, 0); g.lineTo(x, h); } for (let y = (this.up % step) * this.mm; y <= h; y += step * this.mm) { g.moveTo(0, y); g.lineTo(w, y); } g.stroke(); };
    lines(1, this.col.g1, 0.5); lines(5, this.col.g5, 1);
    // Eichzacke: 1 mV hoch, 0,2 s breit
    const y0 = this.up * this.mm, y1 = y0 - this.gain * this.mm, x = 2 * this.mm; g.beginPath(); g.strokeStyle = this.col.line; g.globalAlpha = 0.45; g.lineWidth = 1.5; g.moveTo(x - this.mm, y0); g.lineTo(x, y0); g.lineTo(x, y1); g.lineTo(x + 0.2 * this.mmS * this.mm, y1); g.lineTo(x + 0.2 * this.mmS * this.mm, y0); g.lineTo(x + (0.2 * this.mmS + 1) * this.mm, y0); g.stroke();
  }
  /** 25 oder 12,5 mm/s */
  toggleSpeed() { this.mmS = this.mmS === 25 ? 12.5 : 25; this.size(); this.draw(); return this.mmS; }
  tick(t) {
    if (!this.on) return;
    this.raf = requestAnimationFrame((x) => this.tick(x));
    if (t - this.last < SCREEN.frame) return;
    const dt = Math.min(0.5, (t - (this.last || t)) / 1000) * this.speed; this.last = t;
    if (this.cv.clientWidth !== this.w) this.size();
    const goal = this.end - SCREEN.lagS * this.fs * this.speed;
    // gleichmäßig weiter, Abweichungen weich ausgleichen; nach einer Pause springen statt nachspielen; ohne Daten bleibt die Kurve am Ende stehen
    this.pos = this.pos == null || Math.abs(goal - this.pos) > 3 * this.fs * this.speed ? goal : Math.min(this.end, this.pos + dt * this.fs + Math.max(-dt * this.fs * 0.6, (goal - this.pos) * 0.05));
    this.draw();
  }
  draw() {
    const { w, h, r, mm, ring, fs, n } = this, g = this.cv.getContext('2d'); if (!w || this.pos == null || this.pos < 1) return;
    const pps = this.mmS * mm / fs, W = Math.floor(w / pps), head = Math.floor(this.pos), from = Math.max(0, head - W + Math.round(SCREEN.gapS * fs)), y0 = this.up * mm, X = (k) => (k % W) * pps, Y = (v) => Math.max(1, Math.min(h - 1, y0 - v / 1000 * this.gain * mm));
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
    g.fillStyle = this.col.gap; for (let k = from; k <= head; k++) if (Number.isNaN(ring[k % n])) g.fillRect(X(k), 0, pps + 0.5, h);
    g.beginPath(); g.strokeStyle = this.col.line; g.lineWidth = 1.8; g.lineJoin = 'round'; let pen = false;
    for (let k = from; k <= head; k++) { const v = ring[k % n]; if (Number.isNaN(v) || k % W === 0) pen = false; if (Number.isNaN(v)) continue; if (pen) g.lineTo(X(k), Y(v)); else g.moveTo(X(k), Y(v)); pen = true; }
    g.stroke();
    for (const [p, c] of this.marks) {
      if (p < from || p > head || c === 'X') continue; const x = X(p), y = 4;
      g.beginPath(); g.strokeStyle = g.fillStyle = this.col.mark; g.lineWidth = 1.6;
      if (c === 'U') g.arc(x, y + 5, 3.5, 0, 7); else { g.moveTo(x - 6, y); g.lineTo(x + 6, y); g.lineTo(x, y + 10); g.closePath(); }
      if (c === 'V') g.fill(); else g.stroke();
    }
    g.fillStyle = this.col.felt; for (const p of this.felt) if (p >= from && p <= head) g.fillRect(X(p) - 1.5, 0, 3, h);
    g.beginPath(); g.arc(X(head), Y(ring[head % n] || 0), 3.5, 0, 7); g.fillStyle = this.col.line; g.fill();
  }
}
