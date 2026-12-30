// Prüft die laufende EKG-Ansicht (docs/ekglive.js) beim Gehen und Laufen: Fehlalarme an echten Aufnahmen, Trefferquote an MIT-BIH mit zugemischter Bewegungsstörung.
// Aufruf: node tools/ecg_motion_eval.mjs ORDNER [--pruefung] [--teil=sit|walk|run|wrist|mix0|mix1|mix2] [--je]   (ORDNER außerhalb des Repositorys; Aufnahmen werden bei Bedarf von PhysioNet geladen)
// Ergebnisse: doku/RHYTHMUS.md. ptt = pulse-transit-time-ppg (22 Gesunde; Sitzen, Gehen, Laufen), wrist = Wrist PPG During Exercise (Laufband)
import fs from 'node:fs'; import path from 'node:path';
import { LiveRhythm } from '../docs/ekglive.js';
const dir = process.argv[2], JE = process.argv.includes('--je'), BASE = 'https://physionet-open.s3.amazonaws.com/', FS = 130;
if (!dir) { console.error('Ordner fehlt'); process.exit(1); } fs.mkdirSync(dir, { recursive: true });
const get = async (db, ver, f) => { const p = path.join(dir, `${db}_${f}`); if (!fs.existsSync(p)) { const x = await fetch(`${BASE}${db}/${ver}/${f}`); if (!x.ok) return null; fs.writeFileSync(p, Buffer.from(await x.arrayBuffer())); } return fs.readFileSync(p); };
const VSET = new Set([5, 10, 41]), SSET = new Set([4, 7, 8, 9]), BEAT = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 25, 34, 35, 38, 41]);
function ann(b) {
  const out = []; let t = 0, i = 0;
  while (i + 1 < b.length) { const w = b.readUInt16LE(i), a = w >> 10, n = w & 1023; i += 2; if (!a && !n) break; if (a === 59) { t += (b.readUInt16LE(i) << 16) + b.readUInt16LE(i + 2); i += 4; } else if (a === 63) i += n + (n & 1); else if (a < 60) { t += n; if (BEAT.has(a)) out.push({ t, c: VSET.has(a) ? 'V' : SSET.has(a) ? 'S' : 'N' }); } }
  return out;
}
/** Kanal ch auf 130 Hz, zwischengespeichert; val: Rohwert → µV */
async function load(db, ver, r, ch = 0) {
  const o = path.join(dir, `${db}_${r}.json`); if (fs.existsSync(o)) { const j = JSON.parse(fs.readFileSync(o)); return { x: Float64Array.from(j.x), beats: j.beats }; }
  const hb = await get(db, ver, `${r}.hea`); if (!hb) return null; const h = hb.toString('latin1').split('\n'), [, nc, hz] = h[0].split(' ').map(Number), l = h[1 + ch].split(/\s+/), gain = parseFloat(l[2]), b = await get(db, ver, `${r}.dat`), an = ann(await get(db, ver, `${r}.atr`));
  const s212 = l[1].startsWith('212'), raw = s212 ? (i) => { const k = i * nc + ch, q = 3 * (k >> 1), y = k & 1 ? b[q + 2] | ((b[q + 1] & 0xf0) << 4) : b[q] | ((b[q + 1] & 15) << 8); return y > 2047 ? y - 4096 : y; } : (i) => b.readInt16LE(2 * (i * nc + ch));
  const n0 = Math.floor(b.length / (s212 ? 1.5 : 2) / nc), n = Math.floor(n0 * FS / hz) - 1, f = db === 'pulse-transit-time-ppg' ? 1 / gain : 1000 / gain; // ptt: Einheit laut Kopf mV, die Ausschläge passen nur zu µV
  const x = Float64Array.from({ length: n }, (_, i) => { let s = 0, c = 0; for (let k = Math.floor(i * hz / FS); k < Math.floor((i + 1) * hz / FS); k++) { s += raw(k); c++; } return Math.round(10 * f * s / c) / 10; });
  const beats = an.map((a) => ({ t: a.t / hz, c: a.c })); fs.writeFileSync(o, JSON.stringify({ x: Array.from(x), beats })); if (db !== 'mitdb') fs.rmSync(path.join(dir, `${db}_${r}.dat`)); return { x, beats };
}
/** Wie in der App: Pakete zu 73 Werten, jede Sekunde eine Rechnung */
export function live(x, moving, opts = { quiet: true }) {
  const L = new LiveRhythm(opts), beats = [], spots = []; let unruhig = 0, runs = 0, sec = -1;
  for (let i = 0; i + 73 <= x.length; i += 73) {
    if (moving && Math.floor(i / FS) !== sec) { sec = Math.floor(i / FS); L.motion(true); }
    const r = L.push(i, Array.from(x.subarray(i, i + 73))); if (!r) continue; runs++; if (r.quality !== 'gut') unruhig++; beats.push(...r.beats); for (const s of r.spots) { const l = spots.at(-1); if (l && s.p <= l.p1 && s.p1 >= l.p) spots[spots.length - 1] = s; else spots.push(s); }
  }
  return { beats, spots, unruhig: unruhig / runs };
}
const med = (a) => { const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; };
/** Laut Kommentar wirklich früh (unter 90 % des üblichen Abstands)? Damit zählen echte Extraschläge der Gesunden nicht als Fehlalarm */
function truthEarly(B) { const d = B.map((b, k) => (k ? b.t - B[k - 1].t : NaN)); return (t) => { let k = 0; while (k < B.length && B[k].t < t - 0.15) k++; if (k >= B.length || B[k].t > t + 0.15 || !k) return false; return d[k] < 0.9 * med(d.slice(Math.max(1, k - 10), k + 11)); }; }
const add = (T, o) => { for (const k in o) T[k] = (T[k] || 0) + o[k]; };
const pc = (a, b) => (b ? (100 * a / b).toFixed(1) + ' %' : '–');
async function falseAlarms(name, db, ver, recs, moving) {
  const T = {};
  for (const r of recs) {
    const d = await load(db, ver, r); if (!d) continue; const R = live(d.x, moving), early = truthEarly(d.beats), o = { h: d.x.length / FS / 3600, n: R.beats.length, x: 0, faV: 0, faS: 0, ok: 0, spots: 0, pause: 0, unr: R.unruhig, rec: 1 };
    for (const [p, c] of R.beats) { if (c === 'X' || c === 'U') o.x++; else if (c === 'V' || c === 'S') { if (early(p / FS)) o.ok++; else o['fa' + c]++; } }
    for (const s of R.spots) if (['pause', 'auslasser'].includes(s.type)) o.pause++; else if (!early(s.p / FS)) o.spots++;
    add(T, o); if (JE) console.log('  ', r, JSON.stringify({ ...o, h: +o.h.toFixed(3), unr: +o.unr.toFixed(2) }));
  }
  console.log(`${name}: ${T.rec} Aufnahmen, ${T.h.toFixed(1)} h, eingeordnet ${pc(T.n - T.x, T.n)} der Schläge; falsch markiert V ${T.faV}, S ${T.faS} (${((T.faV + T.faS) / T.h).toFixed(1)}/h), Stellen ${T.spots}, Pausen ${T.pause}; echte frühe ${T.ok}; Anzeige „unruhig“ ${pc(T.unr, T.rec)}`);
}
/** Bewegungsstörung = Geh-EKG ohne die mittlere Herzaktion, im Verhältnis zur Höhe der R-Zacke */
function noiseOf(d) {
  const x = d.x, L = 40, R = 65, P = d.beats.map((b) => Math.round(b.t * FS)).filter((p) => p > L + 2 && p + R + 2 < x.length), y = Float64Array.from(x);
  const tpl = Array.from({ length: L + R }, (_, j) => med(P.map((p) => x[p - L + j] - (x[p - L] + x[p + R]) / 2))), amp = Math.max(...tpl) - Math.min(...tpl);
  for (const p of P) { let b = 0, e = Infinity; for (let s = -3; s <= 3; s++) { let q = 0; for (let j = 25; j < 55; j++) q += (x[p + s - L + j] - (x[p - L] + x[p + R]) / 2 - tpl[j]) ** 2; if (q < e) { e = q; b = s; } } for (let j = 0; j < L + R; j++) { const w = Math.min(1, j / 8, (L + R - 1 - j) / 8); y[p + b - L + j] -= w * tpl[j]; } }
  const m = med(y.slice(0, 5000)); return y.map((v) => (v - m) / amp);
}
async function mixed(name, recs, N, gain) {
  const T = { V: [0, 0, 0], S: [0, 0, 0], X: 0, n: 0, fa: { V: 0, S: 0 } };
  for (const [i, r] of recs.entries()) {
    const d = await load('mitdb', '1.0.0', r); if (!d) continue; const len = 600 * FS, x = d.x.slice(0, len), B = d.beats.filter((b) => b.t > 10 && b.t < 590), amp = med(d.beats.slice(5, 100).map((b) => { const p = Math.round(b.t * FS), w = d.x.subarray(p - 10, p + 11); return Math.max(...w) - Math.min(...w); }));
    if (N) { const nz = N[i % N.length]; for (let k = 0; k < len; k++) x[k] += gain * amp * nz[k % nz.length]; }
    const R = live(x, !!N), hit = new Set();
    for (const b of B) { const k = R.beats.findIndex(([p], j) => !hit.has(j) && Math.abs(p / FS - b.t) < 0.15); T.n++; if (k >= 0) hit.add(k); const c = k < 0 ? '-' : R.beats[k][1]; if (c === 'X') T.X++; if (b.c !== 'N') { T[b.c][1]++; if ('VS'.includes(c)) T[b.c][0]++; if (c === 'X') T[b.c][2]++; } else if ('VS'.includes(c)) T.fa[c]++; }
  }
  const q = T.V[0] + T.S[0], f = T.fa.V + T.fa.S; console.log(`${name}: breitere gefunden ${T.V[0]} von ${T.V[1]} (${pc(T.V[0], T.V[1])}, gestört ${T.V[2]}), normal geformte ${T.S[0]} von ${T.S[1]} (${pc(T.S[0], T.S[1])}); falsch V ${T.fa.V} S ${T.fa.S}, richtig ${pc(q, q + f)}; gestört ${pc(T.X, T.n)}`);
}
const teil = process.argv.find((a) => a.startsWith('--teil='))?.slice(7), on = (k) => !teil || teil === k;
const P = (a, b, k) => Array.from({ length: b - a + 1 }, (_, i) => `s${a + i}_${k}`), PT = ['pulse-transit-time-ppg', '1.1.0'];
const DS1 = '101 106 108 109 112 114 115 116 118 119 122 124 201 203 205 207 208 209 215 220 223 230'.split(' '), DS2 = '100 103 105 111 113 117 121 123 200 202 210 212 213 214 219 221 222 228 231 232 233 234'.split(' ');
const test = process.argv.includes('--pruefung'), [a, b, DS, dn] = test ? [12, 22, DS2, 'DS2'] : [1, 11, DS1, 'DS1']; // Personen 1–11 und DS1 zum Einstellen, der Rest zur Prüfung
for (const [k, n] of [['sit', 'Sitzen'], ['walk', 'Gehen'], ['run', 'Laufen']]) if (on(k)) await falseAlarms(n, ...PT, P(a, b, k), k !== 'sit');
if (test && on('wrist')) await falseAlarms('Laufband, Gehen (wrist)', 'wrist', '1.0.0', P(1, 9, 'walk'), true);
if (!teil || teil.startsWith('mix')) {
  const N = []; for (const r of P(a, b, 'walk')) { const d = await load(...PT, r); if (d) N.push(noiseOf(d)); }
  for (const [g, n] of [[0, 'ohne Störung'], [1, 'mit Gehstörung'], [2, 'mit doppelter Gehstörung']]) if (on(`mix${g}`)) await mixed(`${dn} ${n}`, DS, g ? N : null, g);
}
