// Prüft docs/analysis/rhythm.js an ärztlich kommentierten, frei zugänglichen Aufnahmen von PhysioNet (siehe doku/RHYTHMUS.md).
// Aufruf: node tools/rhythm_eval.mjs ORDNER [--laden]   (ORDNER außerhalb des Repositorys; --laden holt etwa 9 MB)
import fs from 'node:fs'; import path from 'node:path';
import { rhythmCheck } from '../docs/analysis/rhythm.js';
const [dir, load] = process.argv.slice(2), BASE = 'https://physionet-open.s3.amazonaws.com/', L = 300;
if (!dir) { console.error('Ordner fehlt'); process.exit(1); }
const DB = { afdb: ['atr', 'qrs'], fantasia: ['ecg'], nsrdb: ['atr'], mitdb: ['atr'] };
if (load === '--laden') {
  fs.mkdirSync(dir, { recursive: true });
  for (const [db, ext] of Object.entries(DB)) for (const r of (await (await fetch(`${BASE}${db}/1.0.0/RECORDS`)).text()).split(/\s+/).filter(Boolean)) for (const e of ext) {
    const x = await fetch(`${BASE}${db}/1.0.0/${r}.${e}`); if (x.ok) fs.writeFileSync(path.join(dir, `${db}_${r}.${e}`), Buffer.from(await x.arrayBuffer()));
  }
}
const BEAT = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 25, 30, 34, 35, 38, 41]), NORMAL = new Set([1, 2, 3, 11, 12, 13, 38]);
/** Annotationsdatei im MIT-Format → [{ t (Abtastwerte), a (Art), aux }] */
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
/** Anteil von [s, e] mit einem Rhythmus-Vermerk, der auf re passt */
const share = (rh, fs_, s, e, re) => rh.reduce((q, x, k) => q + (re.test(x.aux) ? Math.max(0, Math.min(e, (rh[k + 1]?.t ?? Infinity) / fs_) - Math.max(s, x.t / fs_)) : 0), 0) / (e - s);
const files = fs.readdirSync(dir).filter((f) => /^(afdb.*\.qrs|(fantasia|nsrdb|mitdb).*)$/.test(f)).sort(), res = {};
files.forEach((f, k) => {
  const [db, rec] = f.replace(/\..*/, '').split('_'), hz = { afdb: 250, fantasia: 250, nsrdb: 128, mitdb: 360 }[db];
  const all = ann(path.join(dir, f)), q = all.filter((x) => BEAT.has(x.a));
  const rh = (db === 'afdb' ? ann(path.join(dir, f.replace('.qrs', '.atr'))) : all).filter((x) => x.aux?.startsWith('('));
  for (let s = 60; s + L <= q.at(-1).t / hz; s += L) {
    const w = q.filter((x) => x.t / hz >= s && x.t / hz < s + L), rr = w.slice(1).map((x, i) => 1000 * (x.t - w[i].t) / hz);
    if (rr.length < 100 || rr.some((x) => x > 3500)) continue;
    const af = share(rh, hz, s, s + L, /^\((AFIB|AFL)/), extra = w.filter((x) => !NORMAL.has(x.a)).length / w.length;
    const lab = db === 'fantasia' ? (rec[2] === 'y' ? 'gesund, jung, liegend' : 'gesund, alt, liegend') : db === 'nsrdb' ? 'gesund, 24 h'
      : af > 0.998 ? 'Vorhofflimmern' : af > 0 ? null : db === 'afdb' ? 'dieselben Patienten ohne Flimmern' : extra > 0.1 ? 'über 10 % Extraschläge' : extra > 0.01 ? '1–10 % Extraschläge' : 'MIT-BIH ohne Extraschläge';
    if (!lab) continue;
    const o = ((res[k % 2 ? 'Prüfhälfte' : 'Entwicklung'] ??= {})[lab] ??= { n: 0, hit: 0, p: new Set() });
    o.n++; o.p.add(rec); if (rhythmCheck(rr)?.irregular) o.hit++;
  }
});
for (const [h, g] of Object.entries(res)) { console.log(h); for (const [l, o] of Object.entries(g)) console.log(`  ${l}: ${o.hit} von ${o.n} auffällig (${(100 * o.hit / o.n).toFixed(1)} %), ${o.p.size} Personen`); }
