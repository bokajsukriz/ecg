// Beschleunigungssensor des Brustgurts: Aufstehen im Stehtest (Lage des Rumpfes zur Schwerkraft) und Bewegung in „Live“.
// Reine Rechnung ohne Browser-Bezug. Der Gurt sitzt am Rumpf: Liegen → Stehen dreht ihn um etwa 90° gegenüber der Schwerkraft.
// Die Achsen des Gurts werden nicht vorausgesetzt: verglichen wird nur der Winkel zur Lage vor dem Aufstehen.
export const MOTION = { fs: 25, blockS: 0.5, refS: 20, deg: 45, holdS: 3, startDeg: 12 };

const unit = (v) => { const n = Math.hypot(v[0], v[1], v[2]); return n > 0 ? [v[0] / n, v[1] / n, v[2] / n] : null; };
const angle = (a, b) => (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI;

export class StandDetector {
  constructor(o = {}) {
    this.o = { ...MOTION, ...o };
    this.perBlock = Math.round(this.o.fs * this.o.blockS);
    this.n = 0; this.acc = [0, 0, 0]; this.k = 0; this.blocks = []; // { t0, t1, u }
    this.ref = null; this.armed = false; this.hit = null;
  }
  /** Zeit (s) des letzten Samples, nach der Abtastrate gezählt */
  get t() { return this.n / this.o.fs; }
  /** samples: Folge von [x, y, z] (mG, beliebige Einheit) */
  push(samples) {
    for (const s of samples) {
      this.acc[0] += s[0]; this.acc[1] += s[1]; this.acc[2] += s[2]; this.k++; this.n++;
      if (this.k >= this.perBlock) {
        const u = unit(this.acc), t1 = this.n / this.o.fs;
        if (u) this.blocks.push({ t0: t1 - this.o.blockS, t1, u });
        this.acc = [0, 0, 0]; this.k = 0;
        if (this.blocks.length > 400) this.blocks.splice(0, this.blocks.length - 400);
        if (this.armed && !this.hit) this._check();
      }
    }
  }
  /** Ab jetzt zählt Bewegung: die Lage der letzten refS Sekunden ist die Ausgangslage */
  arm() {
    if (this.armed) return;
    const from = this.t - this.o.refS, sel = this.blocks.filter((b) => b.t0 >= from);
    if (!sel.length) return; // noch keine Daten: später noch einmal versuchen
    this.ref = unit(sel.reduce((a, b) => [a[0] + b.u[0], a[1] + b.u[1], a[2] + b.u[2]], [0, 0, 0]));
    this.armed = !!this.ref; this.armT = this.t;
  }
  _check() {
    const need = Math.round(this.o.holdS / this.o.blockS), b = this.blocks;
    if (b.length < need) return;
    const tail = b.slice(-need);
    if (!tail.every((x) => angle(x.u, this.ref) >= this.o.deg)) return;
    // Beginn: zurück, solange die Lage von der Ausgangslage abweicht
    let i = b.length - need;
    while (i > 0 && b[i - 1].t0 >= this.armT - this.o.blockS && angle(b[i - 1].u, this.ref) > this.o.startDeg) i--;
    this.hit = { t0: b[i].t0, t: this.t };
  }
  get triggered() { return !!this.hit; }
  /** Sekunden zwischen Beginn der Bewegung und dem letzten Sample */
  onsetAgo() { return this.hit ? Math.max(0, this.t - this.hit.t0) : null; }
}

/**
 * Bewegung ja/nein je Sekunde: Streuung der Beschleunigung um ihr Sekundenmittel, über alle drei Achsen (mG). Die Schwerkraft fällt damit
 * heraus, ein Lagewechsel zählt trotzdem mit. mG ist eine Annahme, nicht an echten Gurtdaten geprüft: Atmung und Herzstoß sollen klar darunter
 * liegen, Gehen und Aufstehen klar darüber.
 */
export const ACTIVITY = { fs: 25, mG: 50 };
export class MotionMeter {
  constructor(o = {}) { this.o = { ...ACTIVITY, ...o }; this.buf = []; this.level = null; }
  /** samples: [x, y, z] in mG → je voller Sekunde true (Bewegung) oder false */
  push(samples) {
    const out = [], n = this.o.fs;
    for (const s of samples) {
      this.buf.push(s);
      if (this.buf.length < n) continue;
      let v = 0;
      for (let a = 0; a < 3; a++) { const m = this.buf.reduce((q, x) => q + x[a], 0) / n; v += this.buf.reduce((q, x) => q + (x[a] - m) ** 2, 0) / n; }
      this.level = Math.sqrt(v); this.buf = [];
      out.push(this.level >= this.o.mG);
    }
    return out;
  }
}
