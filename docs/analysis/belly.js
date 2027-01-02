// Handy auf dem Bauch: Atemzüge aus der Kippung des Handys (Beschleunigungssensor, Lage zur Schwerkraft).
// Reine Rechnung ohne Browser-Bezug. Reines Heben um 1 cm ergibt bei 6 Atemzügen/min nur 0,2 mg, 1° Kippen dagegen 17 mg: Gemessen wird also die Kippung.
// Sie zeigt Takt und Dauer, aber weder die Atemtiefe in Litern noch, ob Bauch oder Brust arbeitet. Das Vorzeichen ist unbekannt (je nach Lage
// des Handys); gewählt wird die Richtung, die besser zur Vorgabe passt. Die Grenzwerte stammen aus nachgebildeten Signalen, nicht aus echten Messungen.
export const BELLY = {
  fs: 10,          // Messwerte pro Sekunde (die App mittelt schon beim Aufnehmen)
  gapS: 1,         // längere Lücken machen die Atemzüge darin unbrauchbar
  moveDeg: 12,     // so weit weg von der üblichen Lage: Handy verrutscht oder aufgestanden
  moveG: 0.6,      // m/s² neben der Schwerkraft: bewegt
  minDeg: 0.25,    // kleinerer Ausschlag je Atemzug ist nicht mehr sicher
  tol: 0.15,       // „im Takt“: Beginn von Ein- und Ausatmen höchstens so viel Anteil des Atemzugs neben der Vorgabe
  usable: 0.6,     // Anteil brauchbarer Atemzüge, ab dem es ein Ergebnis gibt
  tipS: 0.8,       // so viel kürzer ausgeatmet (s, und 12 %) ergibt den Tipp
  even: 0.25,      // Streuung des Ausschlags (Variationskoeffizient) bis hierhin „gleichmäßig“
  curveS: 40,
};
const RAD = 180 / Math.PI;
const median = (x) => { const s = [...x].sort((a, b) => a - b), n = s.length; return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : NaN; };
const quant = (x, p) => [...x].sort((a, b) => a - b)[Math.floor(p * (x.length - 1))];
/** Tiefpass vor und zurück, ohne Zeitversatz */
function smooth(x, f, fs) {
  const a = 1 - Math.exp(-2 * Math.PI * f / fs), y = Float64Array.from(x), n = y.length;
  for (let r = 0; r < 2; r++) {
    for (let i = 1, s = y[0]; i < n; i++) y[i] = s += a * (y[i] - s);
    for (let i = n - 2, s = y[n - 1]; i >= 0; i--) y[i] = s += a * (y[i] - s);
  }
  return y;
}
/** Gleitendes Mittel über ±h Werte, am Rand entsprechend kürzer */
function rolling(x, h) {
  const n = x.length, c = new Float64Array(n + 1), out = new Float64Array(n);
  for (let i = 0; i < n; i++) c[i + 1] = c[i] + x[i];
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - h), b = Math.min(n, i + h + 1); out[i] = (c[b] - c[a]) / (b - a); }
  return out;
}
/** Vorgabe (0 bis 1) zum Zeitpunkt x im Atemzug, wie die Atemkurve der App */
export const targetAt = (x, inS, outS) => (x < inS ? (1 - Math.cos(Math.PI * x / inS)) / 2 : (1 + Math.cos(Math.PI * (x - inS) / outS)) / 2);

/** samples: { t, x, y, z } (s, m/s²) auf ein gleichmäßiges Raster ab t0; fehlende Stellen werden überbrückt und als Lücke markiert */
function grid(S, t0, t1) {
  const n = Math.floor((t1 - t0) * BELLY.fs) + 1, out = [0, 1, 2].map(() => new Float64Array(n)), bad = new Uint8Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = t0 + i / BELLY.fs;
    while (j < S.t.length - 2 && S.t[j + 1] < t) j++;
    const a = S.t[j], b = S.t[j + 1], w = Math.min(1, Math.max(0, (t - a) / (b - a || 1)));
    [S.x, S.y, S.z].forEach((v, k) => { out[k][i] = v[j] + w * (v[j + 1] - v[j]); });
    if (b - a > BELLY.gapS || t < a - BELLY.gapS || t > b + BELLY.gapS) bad[i] = 1;
  }
  return { n, v: out, bad };
}
/** Einheitsvektoren der Schwerkraft, bewegte Stellen in bad eintragen */
function posture({ n, v, bad }) {
  const len = new Float64Array(n), mid = [0, 1, 2].map((k) => median(v[k])), m = Math.hypot(...mid) || 1;
  for (let i = 0; i < n; i++) len[i] = Math.hypot(v[0][i], v[1][i], v[2][i]) || 1;
  const g = median(len), moved = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const c = (v[0][i] * mid[0] + v[1][i] * mid[1] + v[2][i] * mid[2]) / (len[i] * m);
    if (Math.abs(len[i] - g) > BELLY.moveG || Math.acos(Math.max(-1, Math.min(1, c))) * RAD > BELLY.moveDeg) moved[i] = 1;
  }
  for (let i = 0; i < n; i++) if (moved[i]) for (let k = Math.max(0, i - BELLY.fs); k < Math.min(n, i + BELLY.fs); k++) bad[k] = 1; // 1 s davor und danach
  const u = v.map((a) => a.map((x, i) => x / len[i]));
  // Unbrauchbares durch den letzten guten Wert ersetzen, damit es nicht in die Nachbarschaft ausstrahlt
  for (const a of u) { let last = a[bad.indexOf(0)] ?? 0; for (let i = 0; i < n; i++) if (bad[i]) a[i] = last; else last = a[i]; }
  return u;
}
/** Kippung (Grad) in der Richtung der stärksten Bewegung; Vorzeichen nach der Vorgabe */
function tilt(u, bad, cycle, aim) {
  const c = u.map((a) => { const s = smooth(a, 1, BELLY.fs), m = rolling(s, Math.round(1.5 * cycle * BELLY.fs)); return s.map((x, i) => x - m[i]); });
  const n = c[0].length; let w = [0.3, 1, 0.5];
  for (let r = 0; r < 40; r++) {
    const q = [0, 0, 0];
    for (let i = 0; i < n; i += 2) { if (bad[i]) continue; const p = w[0] * c[0][i] + w[1] * c[1][i] + w[2] * c[2][i]; for (let k = 0; k < 3; k++) q[k] += p * c[k][i]; }
    const l = Math.hypot(...q); if (!l) break;
    w = q.map((x) => x / l);
  }
  const y = Float64Array.from(c[0], (_, i) => (w[0] * c[0][i] + w[1] * c[1][i] + w[2] * c[2][i]) * RAD);
  let fit = 0; for (let i = 0; i < n; i++) if (!bad[i]) fit += y[i] * (aim(i) - 0.5);
  return fit < 0 ? y.map((x) => -x) : y;
}
/** Atemzüge: [{ a: Beginn Einatmen, b: Beginn Ausatmen, c: Ende, deg }] in Rasterschritten */
function breathsOf(y) {
  const H = Math.max(BELLY.minDeg / 2, 0.4 * (quant(y, 0.93) - quant(y, 0.07))), ev = [];
  let dir = 0, hi = 0, lo = 0;
  for (let i = 1; i < y.length; i++) {
    if (y[i] > y[hi]) hi = i;
    if (y[i] < y[lo]) lo = i;
    if (dir >= 0 && y[hi] - y[i] > H) { ev.push([1, hi]); dir = -1; lo = i; } else if (dir <= 0 && y[i] - y[lo] > H) { ev.push([-1, lo]); dir = 1; hi = i; }
  }
  // Ende der Aufnahme: Nach dem letzten Ausatmen kommt kein Einatmen mehr, das den Umkehrpunkt bestätigt
  const open = dir < 0; if (open) ev.push([-1, lo]);
  // Umkehrpunkte sind flach und dadurch unscharf: gemessen wird bei 6 % des Hubs, der Rest nach der Form einer Kosinus-Welle ergänzt (16 % der Dauer)
  const EDGE = 0.06, REST = Math.acos(1 - 2 * EDGE) / Math.PI, turn = (from, to) => {
    const lim = y[from] + EDGE * (y[to] - y[from]), s = Math.sign(y[to] - y[from]); let i = to;
    while (i > from && (y[i] - lim) * s > 0) i--;
    return Math.max(from - BELLY.fs, i - (to - i) * REST / (1 - REST)); // nie weit vor den Umkehrpunkt
  };
  const T = ev.map(([k, i], j) => ({ k, i, t: j + 1 < ev.length ? turn(i, ev[j + 1][1]) : i })), out = [];
  for (let j = 0; j + 2 < T.length; j++) if (T[j].k < 0) out.push({ a: T[j].t, b: T[j + 1].t, c: open && j + 3 === T.length ? null : T[j + 2].t, deg: y[T[j + 1].i] - (y[T[j].i] + y[T[j + 2].i]) / 2 });
  return out;
}

const s1 = (v) => (Math.round(v * 10) / 10).toFixed(1).replace('.', ',');
/**
 * S: { t, x, y, z }, cue: { start, inhale, exhale, end } (s auf derselben Uhr).
 * → { ok, why, n, on, usable, breaths: je Atemzug der Vorgabe { state: 'takt' | 'daneben' | 'unklar', in_s, out_s, deg }, inhale_s, exhale_s, target, deg, even, tip, curve }
 */
export function bellyResult(S, { start, inhale, exhale, end }) {
  const C = inhale + exhale, n = Math.floor((end - start) / C + 0.02), target = { in: inhale, out: exhale };
  const none = (why) => ({ ok: false, why, n: Math.max(0, n), on: 0, usable: 0, breaths: Array.from({ length: Math.max(0, n) }, () => ({ state: 'unklar' })), target, tip: null, curve: null });
  if (n < 3) return none('Die Übung war zu kurz.');
  const t = S?.t || [];
  if (t.length < 20 || Math.min(t.at(-1), end) - Math.max(t[0], start) < 3 * C) return none('Vom Handy kamen zu wenige Messwerte.');
  const t0 = start - Math.min(C, Math.max(0, start - t[0])), G = grid(S, t0, end + C / 2), bad = G.bad, at = (i) => t0 + i / BELLY.fs;
  const aim = (i) => { const x = at(i) - start; return x < 0 || x >= n * C ? 0.5 : targetAt(x % C, inhale, exhale); };
  if (bad.every(Boolean)) return none('Vom Handy kamen zu wenige Messwerte.');
  const u = posture(G), y = tilt(u, bad, C, aim), B = breathsOf(y).map((b) => ({ a: at(b.a), b: at(b.b), c: b.c == null ? null : at(b.c), deg: b.deg }));
  const breaths = [], tol = BELLY.tol * C;
  let moved = 0, weak = 0;
  for (let k = 0; k < n; k++) {
    const c0 = start + k * C, i0 = Math.round((c0 - t0) * BELLY.fs), i1 = Math.round((c0 + C - t0) * BELLY.fs);
    if (bad.subarray(Math.max(0, i0), i1).some(Boolean)) { breaths.push({ state: 'unklar' }); moved++; continue; }
    const seg = y.subarray(Math.max(0, i0), i1);
    if (Math.max(...seg) - Math.min(...seg) < BELLY.minDeg) { breaths.push({ state: 'unklar' }); weak++; continue; }
    const own = B.filter((b) => b.b >= c0 && b.b < c0 + C), b = own.sort((p, q) => Math.abs(p.b - c0 - inhale) - Math.abs(q.b - c0 - inhale))[0];
    if (!b) { breaths.push({ state: 'daneben' }); continue; }
    const on = own.length === 1 && Math.abs(b.b - c0 - inhale) <= tol && Math.abs(b.a - c0) <= tol;
    breaths.push({ state: on ? 'takt' : 'daneben', in_s: b.b - b.a, out_s: b.c == null ? null : b.c - b.b, deg: b.deg });
  }
  const usable = breaths.filter((b) => b.state !== 'unklar').length, on = breaths.filter((b) => b.state === 'takt'), seen = breaths.filter((b) => b.deg != null);
  if (usable < BELLY.usable * n) return { ...none(weak > moved ? 'Die Bewegung war zu schwach. Leg das Handy etwas näher an den Nabel oder an die Rippen.' : 'Das Handy ist verrutscht oder wurde bewegt.'), breaths, usable };
  const degs = seen.map((b) => b.deg), mean = degs.reduce((a, b) => a + b, 0) / (degs.length || 1);
  const even = degs.length >= 3 ? Math.sqrt(degs.reduce((a, b) => a + (b - mean) ** 2, 0) / degs.length) / mean <= BELLY.even : null;
  const some = on.length >= 3 ? on : [], exhale_s = some.length ? median(some.map((b) => b.out_s).filter((v) => v != null)) : null, inhale_s = some.length ? median(some.map((b) => b.in_s)) : null;
  const tip = exhale_s != null && exhale - exhale_s >= Math.max(BELLY.tipS, 0.12 * exhale) ? `Lass das Ausatmen etwas länger laufen, bis der nächste Ton kommt. Es dauerte ${s1(exhale_s)} statt ${s1(exhale).replace(',0', '')} Sekunden.` : null;
  return { ok: true, why: null, n, on: on.length, usable, breaths: breaths.map((b) => (b.deg == null ? b : { ...b, in_s: +b.in_s.toFixed(2), out_s: b.out_s == null ? null : +b.out_s.toFixed(2), deg: +b.deg.toFixed(2) })), inhale_s, exhale_s, target, deg: median(degs), even, tip, curve: curveOf(y, bad, breaths, { start, C, n, t0, aim }) };
}
/** Ausschnitt für die Grafik: die Stelle ab der Mitte, an der die meisten Atemzüge brauchbar sind; y und Vorgabe 0 bis 1 */
function curveOf(y, bad, breaths, { start, C, n, t0, aim }) {
  const m = Math.min(n, Math.max(3, Math.round(BELLY.curveS / C)));
  let best = 0, score = -1;
  for (let k = 0; k + m <= n; k++) { const g = breaths.slice(k, k + m).filter((b) => b.state !== 'unklar').length - Math.abs(k + m / 2 - n / 2) / n; if (g > score) { score = g; best = k; } }
  const from = start + best * C, i0 = Math.max(0, Math.round((from - t0) * BELLY.fs)), i1 = Math.min(y.length - 1, Math.round((from + m * C - t0) * BELLY.fs)), cut = y.subarray(i0, i1 + 1);
  const lo = Math.min(...cut), hi = Math.max(...cut), pts = [];
  for (let i = i0; i <= i1; i += 2) pts.push([+((i - i0) / BELLY.fs).toFixed(1), bad[i] ? null : +((y[i] - lo) / (hi - lo || 1)).toFixed(3), +aim(Math.min(i, i1 - 1)).toFixed(3)]);
  return { from: from - start, pts };
}
