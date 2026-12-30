// Prüft docs/analysis/ecgrhythm.js an ärztlich kommentierten Aufnahmen von PhysioNet, umgerechnet auf 130 Hz, in Stücken von 5 min.
// Aufruf: node tools/ecg_rhythm_eval.mjs ORDNER [DS1|DS2|svdb|incartdb|fantasia|nsrdb|afdb|edb|ltafdb] [--laden] [--je] [--frueh]   (ORDNER außerhalb des Repositorys)
// DS1: Entwicklung, DS2: Prüfung (Aufteilung nach de Chazal 2004, ohne Schrittmacher). Ergebnisse: doku/RHYTHMUS.md.
import fs from 'node:fs'; import path from 'node:path';
import { ecgRhythm } from '../docs/analysis/ecgrhythm.js';
const args = process.argv.slice(2), [dir, set = 'DS1'] = args.filter((a) => !a.startsWith('--')), BASE = 'https://physionet-open.s3.amazonaws.com/';
if (!dir) { console.error('Ordner fehlt'); process.exit(1); }
const SETS = {
  DS1: ['mitdb', '101 106 108 109 112 114 115 116 118 119 122 124 201 203 205 207 208 209 215 220 223 230'],
  DS2: ['mitdb', '100 103 105 111 113 117 121 123 200 202 210 212 213 214 219 221 222 228 231 232 233 234'],
  edb: ['edb', null], ltafdb: ['ltafdb', null], // nur zur Schlussprüfung, nie beim Einstellen verwendet
  svdb: ['svdb', null], incartdb: ['incartdb', null], fantasia: ['fantasia', null], nsrdb: ['nsrdb', null], afdb: ['afdb', null], // afdb: nur Rhythmus kommentiert, Schläge automatisch gesetzt
};
const [db, names] = SETS[set], MAX_S = 7200, LEN = 300, FS = 130;
const recs = names ? names.split(' ') : (await (await fetch(`${BASE}${db}/1.0.0/RECORDS`)).text()).split(/\s+/).filter(Boolean);
if (args.includes('--laden')) {
  fs.mkdirSync(dir, { recursive: true });
  for (const r of recs) for (const e of ['hea', 'dat', db === 'fantasia' ? 'ecg' : 'atr', ...(db === 'afdb' ? ['qrs'] : [])]) {
    const f = path.join(dir, `${db}_${r}.${e}`); if (fs.existsSync(f)) continue;
    const x = await fetch(`${BASE}${db}/1.0.0/${r}.${e}`, e === 'dat' ? { headers: { Range: `bytes=0-${['afdb', 'ltafdb'].includes(db) ? 5999999 : 24999999}` } } : {}); if (x.ok) fs.writeFileSync(f, Buffer.from(await x.arrayBuffer()));
  }
}
const BEAT = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 25, 30, 34, 35, 38, 41]), VSET = new Set([5, 10, 41]), SSET = new Set([4, 7, 8, 9]), SKIP = new Set([6, 12, 13, 38, 30]);
const cls = (a) => (VSET.has(a) ? 'V' : SSET.has(a) ? 'S' : SKIP.has(a) ? 'F' : 'N');
function ann(file) {
  const b = fs.readFileSync(file), out = []; let t = 0, i = 0;
  while (i + 1 < b.length) {
    const w = b.readUInt16LE(i), a = w >> 10, n = w & 1023; i += 2;
    if (!a && !n) break;
    if (a === 59) { t += (b.readUInt16LE(i) << 16) + b.readUInt16LE(i + 2); i += 4; }
    else if (a === 63) { if (out.length) out.at(-1).aux = b.subarray(i, i + n).toString('latin1').replace(/\0/g, ''); i += n + (n & 1); }
    else if (a < 60) { t += n; out.push({ t, a }); }
  }
  return out;
}
/** Kanal in µV auf 130 Hz (Mittel je Zielwert bei höherer Rate, sonst linear) */
function signal(r) {
  const h = fs.readFileSync(path.join(dir, `${db}_${r}.hea`), 'latin1').split('\n'), hz = parseFloat(h[0].split(' ')[2]), nc = Number(h[0].split(' ')[1]), ch = h.slice(1, 1 + nc).map((l) => l.trim().split(/\s+/));
  const pick = Math.max(0, ch.findIndex((c) => /^(MLII|II|ECG|ECG1)$/.test(c[c.length - 1]))), gain = parseFloat(ch[pick][2]) || 200, fmt = ch[pick][1], b = fs.readFileSync(path.join(dir, `${db}_${r}.dat`));
  const per = fmt.startsWith('212') ? 1.5 : 2, n0 = Math.min(Math.floor(b.length / per / nc), Math.floor(MAX_S * hz));
  const v = fmt.startsWith('212') ? (i) => { const k = i * nc + pick, o = 3 * (k >> 1), y = k & 1 ? b[o + 2] | ((b[o + 1] & 0xf0) << 4) : b[o] | ((b[o + 1] & 15) << 8); return 1000 / gain * (y > 2047 ? y - 4096 : y); } : (i) => 1000 / gain * b.readInt16LE(2 * (i * nc + pick));
  const n = Math.floor(n0 * FS / hz) - 1;
  const x = Float64Array.from({ length: n }, (_, i) => { const p = i * hz / FS, q = (i + 1) * hz / FS; if (hz < 1.5 * FS) { const k = Math.floor(p), f = p - k; return v(k) * (1 - f) + v(k + 1) * f; } let s = 0, c = 0; for (let k = Math.floor(p); k < Math.floor(q); k++) { s += v(k); c++; } return s / c; });
  return { x, hz };
}
/** Muster aus den ärztlichen Schlagtypen: Serien ab 3, Paare, Bigeminus */
function truth(q) {
  const o = []; const E = (k) => q[k] && 'VS'.includes(q[k].c);
  for (let k = 0; k < q.length; k++) if (E(k)) { let j = k; while (E(j + 1)) j++; if (j > k) o.push({ type: j - k > 1 ? 'serie' : 'paar', wide: q[k].c === 'V', t0: q[k].t, t1: q[j].t }); k = j; }
  for (let k = 0; k < q.length; k++) if (E(k) && !E(k - 1)) { let j = k; while (q[j + 1]?.c === 'N' && E(j + 2) && !E(j + 3)) j += 2; if (j - k >= 4) o.push({ type: 'bigeminus', wide: q[k].c === 'V', t0: q[k].t, t1: q[j].t }); if (j > k) k = j; }
  return o;
}
/** Vorzeitigkeit laut Arzt: Abstand geteilt durch den Median der normalen Abstände in der Umgebung (±20 Schläge); früher S davor = in einer Folge */
const EARLY = {}, BINS = [[0.7, 'unter 70 %'], [0.8, '70–80 %'], [0.9, '80–90 %'], [Infinity, 'über 90 %']];
function early(q, k, r, c) {
  if (q[k].c !== 'S' || !k) return;
  const nn = []; for (let j = Math.max(1, k - 20); j <= Math.min(q.length - 1, k + 20); j++) if (q[j].c === 'N' && q[j - 1].c === 'N') nn.push(q[j].t - q[j - 1].t);
  nn.sort((a, b) => a - b); const run = q[k - 1].c === 'S', e = nn.length >= 5 ? (q[k].t - q[k - 1].t) / nn[nn.length >> 1] : null;
  const key = e == null ? 'kein normaler Takt daneben' : `${run ? 'in Folge ' : 'einzeln  '}${BINS.find((b) => e < b[0])[1]}`, o = (EARLY[key] ??= { n: 0, ok: 0, rec: {}, as: {} });
  o.n++; if (c === 'S' || c === 'V') o.ok++; (o.rec[r] ??= [0, 0])[1]++; if (c === 'S' || c === 'V') o.rec[r][0]++; o.as[c] = (o.as[c] || 0) + 1;
}
const T = { qrs: [0, 0, 0], V: [0, 0, 0, 0], S: [0, 0, 0, 0] }, pat = {}, irr = { af: [0, 0], sonst: [0, 0] }; let used = 0, totS = 0, ms = 0; const evN = {};
for (const r of recs) {
  if (!fs.existsSync(path.join(dir, `${db}_${r}.dat`))) continue;
  const { x, hz } = signal(r), all = ann(path.join(dir, `${db}_${r}.${db === 'fantasia' ? 'ecg' : 'atr'}`)), me = { qrs: [0, 0, 0], V: [0, 0, 0, 0], S: [0, 0, 0, 0] };
  const beats = (db === 'afdb' ? ann(path.join(dir, `afdb_${r}.qrs`)) : all).filter((b) => BEAT.has(b.a)).map((b) => ({ t: b.t / hz, c: cls(b.a) })), rh = all.filter((b) => b.aux?.startsWith('(')).map((b) => ({ t: b.t / hz, aux: b.aux }));
  for (let s = 0; s + LEN * FS <= x.length; s += LEN * FS) {
    const t0 = s / FS, seg = x.subarray(s, s + LEN * FS), a = performance.now(), R = ecgRhythm({ ecg_uV: seg }, FS, FS); ms += performance.now() - a; totS += LEN;
    if (!R) continue;
    const bad = R.mask.reduce((p, m) => p + m.b - m.a, 0); used += LEN - bad;
    const q = beats.filter((b) => b.t >= t0 + 1 && b.t < t0 + LEN - 1).map((b) => ({ ...b, t: b.t - t0 })), hit = new Set();
    const flut = rh.some((h, k) => /VFL/.test(h.aux) && h.t < t0 + LEN && (rh[k + 1]?.t ?? Infinity) > t0); if (flut) continue;
    const noisy = (t) => R.mask.some((m) => t > m.a - 0.2 && t < m.b + 0.2);
    let j = 0;
    for (const [bi, b] of q.entries()) {
      if (noisy(b.t)) continue;
      while (j < R.beats.length && R.beats[j].t < b.t - 0.15) j++;
      let best = null; for (let k = j; k < R.beats.length && R.beats[k].t <= b.t + 0.15; k++) if (!hit.has(k) && (best == null || Math.abs(R.beats[k].t - b.t) < Math.abs(R.beats[best].t - b.t))) best = k;
      if (best == null) { me.qrs[1]++; if (me[b.c]) me[b.c][1]++; early(q, bi, r, '-'); continue; }
      hit.add(best); me.qrs[0]++; const c = R.beats[best].c; early(q, bi, r, c);
      for (const K of ['V', 'S']) { if (b.c === K) me[K][c === K ? 0 : 1]++; else if (c === K && b.c !== 'F') me[K][2]++; }
      if ('VS'.includes(b.c) && 'VS'.includes(c)) me[b.c][3]++;
    }
    R.beats.forEach((b, k) => { if (!hit.has(k) && b.c !== 'X' && b.t > 1.2 && b.t < LEN - 1.2 && !noisy(b.t)) { me.qrs[2]++; if (me[b.c]) me[b.c][2]++; } });
    for (const e of R.events) evN[e.type] = (evN[e.type] || 0) + 1;
    const tr = truth(q), af = rh.length ? rh.reduce((p, h, k) => p + (/AFIB|AFL/.test(h.aux) ? Math.max(0, Math.min(t0 + LEN, rh[k + 1]?.t ?? Infinity) - Math.max(t0, h.t)) : 0), 0) / LEN : 0, isI = R.events.some((e) => e.type === 'unregelmaessig');
    const g = af > 0.99 ? irr.af : af === 0 ? irr.sonst : null; if (g) { g[1]++; if (isI) { g[0]++; if (args.includes('--je') && g === irr.sonst) console.log('  unregelmäßig ohne AF:', r, t0); } }
    for (const type of ['serie', 'paar', 'bigeminus']) for (const wide of [true, false]) {
      const key = `${type} ${wide ? 'breit' : 'schmal'}`, o = (pat[key] ??= [0, 0, 0]), hits = (e, h, l = 0.2) => e.t0 < h.t1 + l && e.t1 > h.t0 - l;
      const mine = R.events.filter((e) => e.type === type && e.wide === wide), theirs = tr.filter((e) => e.type === type && e.wide === wide && !noisy(e.t0) && !noisy(e.t1));
      const say = (w, e) => { if (process.env.EV === type && wide) console.log('  ', w, r, (t0 + e.t0).toFixed(1), 'n', e.n, Math.round(e.rate), 'App', R.beats.filter((b) => b.t > e.t0 - 1.5 && b.t < e.t1 + 1.5).map((b) => b.c).join(''), 'Arzt', q.filter((b) => b.t > e.t0 - 1.5 && b.t < e.t1 + 1.5).map((b) => b.c).join('')); };
      for (const e of theirs) if (mine.some((h) => hits(e, h))) o[0]++; else { o[1]++; say('fehlt', e); }
      for (const h of mine) if (!tr.some((e) => e.type === type && hits(e, h))) { o[2]++; say('zuviel', h); }
    }
  }
  for (const k of Object.keys(T)) me[k].forEach((v, i) => { T[k][i] += v; });
  if (args.includes('--je')) console.log(r, 'QRS', me.qrs.join('/'), ' V', me.V.join('/'), ' S', me.S.join('/'));
}
const p = (a, b) => (a + b ? (100 * a / (a + b)).toFixed(1) + ' %' : '–');
console.log(set, `${(totS / 3600).toFixed(1)} h, auswertbar ${p(used, totS - used)}, ${(ms / (totS / LEN)).toFixed(0)} ms je 5 min`);
for (const [k, v] of Object.entries(T)) console.log(`${k}: erkannt ${v[0]} von ${v[0] + v[1]} (${p(v[0], v[1])}), falsch ${v[2]} (PPV ${p(v[0], v[2])})${v[3] != null ? `, als irgendein Extraschlag ${p(v[3], v[0] + v[1] - v[3])}` : ''}`);
for (const [k, v] of Object.entries(pat)) console.log(`${k}: ${v[0]} von ${v[0] + v[1]} (${p(v[0], v[1])}), ohne Gegenstück ${v[2]} (PPV ${p(v[0], v[2])})`);
console.log(`unregelmäßig: bei Vorhofflimmern ${irr.af.join(' von ')}, sonst ${irr.sonst.join(' von ')}; Ereignisse`, JSON.stringify(evN));
if (args.includes('--frueh')) for (const [k, o] of Object.entries(EARLY).sort()) console.log(`früh laut Arzt, ${k}: ${o.ok} von ${o.n} (${p(o.ok, o.n - o.ok)}), eingeordnet als ${JSON.stringify(o.as)}; meiste: ${Object.entries(o.rec).sort((a, b) => b[1][1] - a[1][1]).slice(0, 5).map(([r, v]) => `${r} ${v.join('/')}`).join(', ')}`);
