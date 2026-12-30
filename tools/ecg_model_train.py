#!/usr/bin/env python3
"""Lernt die Bäume in docs/analysis/ectomodel.js und schreibt sie zwischen TREES-ANFANG und TREES-ENDE.
Aufruf:  python3 tools/ecg_model_train.py REPO DATEN ARBEIT [--export] [--pruefung]
  REPO     Ordner mit docs/analysis/{ecgrhythm,ectomodel}.js und tools/ecg_rhythm_eval.mjs (lädt die Aufnahmen mit --laden)
  DATEN    PhysioNet-Dateien (mitdb, svdb, incartdb, fantasia, nsrdb, afdb), ARBEIT: Zwischendateien
  --export   Merkmale neu berechnen (3 min), nötig nach jeder Änderung an Zackensuche oder Merkmalen
  --pruefung Sammlung weggelassen und nach Personen getrennt; schreibt je Sammlung ARBEIT/lodo_*.js zum Messen mit dem Prüfwerkzeug
Einstellungen: je Person höchstens 300 N je Datei; V und S je Person und Datei auf Gewicht 60 gedeckelt; Zusatzableitungen halb gewichtet.
Braucht numpy und lightgbm. Fester Startwert, daher wiederholbar."""
import sys, os, json, csv, subprocess, tempfile, re
from concurrent.futures import ThreadPoolExecutor
import numpy as np, lightgbm as lgb
REPO, DATEN, ARBEIT = map(os.path.abspath, sys.argv[1:4]); os.makedirs(ARBEIT, exist_ok=True)
BASIS = ['DS1', 'DS2', 'svdb', 'incartdb', 'fantasia', 'nsrdb', 'afdb']
ZUSATZ = [('DS1', '1'), ('DS2', '1'), ('svdb', '1'), ('incartdb', 'I'), ('incartdb', 'V5'), ('incartdb', 'V2')]
JOBS = [(s, '', '300') for s in BASIS] + [(s, l, '300') for s, l in ZUSATZ] + [(s, '', '30') for s in BASIS]
TAG = lambda j: j[0] + ('_' + j[1] if j[1] else '') + ('_30' if j[2] == '30' else '')
EXPORT = r"""
// node export.mjs ORDNER ZIEL SET [Ableitung] [Fensterlänge]
import fs from 'node:fs'; import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [repo, dir, dest, set, lead = '', WL = '300'] = process.argv.slice(2), E = await import(pathToFileURL(`${repo}/docs/analysis/ecgrhythm.js`)), { features, NAMES } = await import(pathToFileURL(`${repo}/docs/analysis/ectomodel.js`)), LEN = +WL, FS = 130, STEP = LEN < 100 ? 2 : 1, MAX_S = 7200;
const mit = { DS1: '101 106 108 109 112 114 115 116 118 119 122 124 201 203 205 207 208 209 215 220 223 230', DS2: '100 103 105 111 113 117 121 123 200 202 210 212 213 214 219 221 222 228 231 232 233 234' };
const db = mit[set] ? 'mitdb' : set, recs = mit[set] ? mit[set].split(' ') : fs.readdirSync(dir).filter((f) => f.startsWith(db + '_') && f.endsWith('.dat')).map((f) => f.slice(db.length + 1, -4)).sort();
const src = fs.readFileSync(`${repo}/tools/ecg_rhythm_eval.mjs`, 'utf8'), cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));
let helper = cut('const BEAT =', '/** Muster aus').replace('const pick = Math.max(0, ch.findIndex((c) => /^(MLII|II|ECG|ECG1)$/.test(c[c.length - 1])))', 'const pick = LEAD === "" ? Math.max(0, ch.findIndex((c) => /^(MLII|II|ECG|ECG1)$/.test(c[c.length - 1]))) : (/^\\d$/.test(LEAD) ? +LEAD : ch.findIndex((c) => c[c.length - 1] === LEAD))');
const H = new Function('fs', 'path', 'dir', 'db', 'MAX_S', 'FS', 'LEAD', helper + ';return {ann,signal,cls,BEAT};')(fs, path, dir, db, MAX_S, FS, lead);
const rows = [], meta = []; let miss = {}, hours = {};
for (const r of recs) {
  let person = `${db}_${r}`; if (r === '202') person = 'mitdb_201';
  if (db === 'incartdb') person = 'incart_' + fs.readFileSync(path.join(dir, `${db}_${r}.hea`), 'latin1').match(/# patient (\d+)/)[1];
  const { x, hz } = H.signal(r), all = H.ann(path.join(dir, `${db}_${r}.${db === 'fantasia' ? 'ecg' : 'atr'}`));
  const beats = (db === 'afdb' ? H.ann(path.join(dir, `afdb_${r}.qrs`)) : all).filter((b) => H.BEAT.has(b.a)).map((b) => ({ t: b.t / hz, c: H.cls(b.a) })), rh = all.filter((b) => b.aux?.startsWith('(')).map((b) => ({ t: b.t / hz, aux: b.aux }));
  for (let s = 0; s + LEN * FS <= x.length; s += LEN * FS * STEP) {
    const t0 = s / FS, seg = x.subarray(s, s + LEN * FS);
    if (rh.some((h, k) => /VFL/.test(h.aux) && h.t < t0 + LEN && (rh[k + 1]?.t ?? Infinity) > t0)) continue;
    const S = E.prepare({ ecg_uV: seg }, FS, FS), Q = E.findQrs(S), N = Q.length >= E.ER.minBeats ? E.normalBeat(S, Q) : null; if (!N) continue;
    const mask = E.noiseMask(S, Q, N), B = E.classify(S, Q, N, mask), X = features(S, N, B), c0 = B.map((b) => b.c); E.patterns(S, B, N, mask);
    const noisy = (t) => mask.some((m) => t > m.a - 0.2 && t < m.b + 0.2);
    hours[r] = (hours[r] || 0) + LEN;
    const lab = B.map((b) => (b.t > 1.2 && b.t < LEN - 1.2 && !noisy(b.t) ? 4 : 5)), hit = new Set(); let j = 0; // 4: erkannt ohne Gegenstück, 5: nicht gewertet
    for (const b of beats) {
      const t = b.t - t0; if (t < (LEN < 100 ? 0 : 1) || t >= LEN - (LEN < 100 ? 0 : 1) || noisy(t)) continue;
      while (j < B.length && B[j].t < t - 0.15) j++;
      let best = null; for (let k = j; k < B.length && B[k].t <= t + 0.15; k++) if (!hit.has(k) && (best == null || Math.abs(B[k].t - t) < Math.abs(B[best].t - t))) best = k;
      if (best == null) { (miss[r] ??= {})[b.c] = (miss[r]?.[b.c] || 0) + 1; continue; }
      hit.add(best); lab[best] = { N: 0, S: 1, V: 2, F: 3 }[b.c];
    }
    const afAt = (t) => { let a = ''; for (const h of rh) { if (h.t > t) break; a = h.aux; } return /AFIB|AFL/.test(a) ? 1 : 0; };
    B.forEach((b, k) => { rows.push(X[k]); meta.push([r, person, Math.round(s / FS / LEN), k, (t0 + b.t).toFixed(3), lab[k] === 5 && !noisy(b.t) && LEN < 100 ? 5 : lab[k], c0[k], b.c, afAt(t0 + b.t)].join(',')); });
  }
}
fs.mkdirSync(dest, { recursive: true }); const tag = set + (lead ? '_' + lead : '') + (LEN === 300 ? '' : '_' + LEN);
fs.writeFileSync(`${dest}/${tag}.csv`, 'rec,person,seg,k,t,lab,r0,r1,af\n' + meta.join('\n')); fs.writeFileSync(`${dest}/${tag}.f32`, Buffer.from(new Float32Array(rows.flat()).buffer));
fs.writeFileSync(`${dest}/${tag}.json`, JSON.stringify({ names: NAMES, miss, hours })); console.log(tag, rows.length);
"""
if '--export' in sys.argv:
    f = os.path.join(ARBEIT, 'export.mjs'); open(f, 'w').write(EXPORT)
    run = lambda j: subprocess.run(['node', '--max-old-space-size=4000', f, REPO, DATEN, ARBEIT, *j], check=True)
    with ThreadPoolExecutor(4) as ex: list(ex.map(run, JOBS))
Xs, person, lab, af, SET, rule, extra = [], [], [], [], [], [], {}
for j in JOBS:
    t = TAG(j); a = list(csv.reader(open(f'{ARBEIT}/{t}.csv')))[1:]; extra[t] = json.load(open(f'{ARBEIT}/{t}.json'))
    Xs.append(np.fromfile(f'{ARBEIT}/{t}.f32', np.float32).reshape(len(a), -1)); person += [r[1] for r in a]; lab += [int(r[5]) for r in a]; af += [int(r[8]) for r in a]; rule += [(r[6], r[7]) for r in a]; SET += [t] * len(a)
X = np.concatenate(Xs); del Xs; person, lab, af, SET, rule = map(np.array, (person, lab, af, SET, rule)); names = extra['DS1']['names']
y = np.where(lab == 4, 0, lab); isX = (rule == 'X').any(1); DB = np.array([s.split('_')[0] for s in SET]); DB[np.isin(DB, ['DS1', 'DS2'])] = 'mitdb'
rest = X[:, names.index('rest')]; rng = np.random.RandomState(0)
# afdb hat keine Schlagklassen: nur Schläge im Vorhofflimmern mit üblicher Form als Gegenbeispiel für S
ok = (y <= 2) & ~isX & ~((DB == 'afdb') & ((af == 0) | (rest > 0.6))); w = np.zeros(len(y))
code = np.unique(person, return_inverse=True)[1] * 100 + np.unique(SET, return_inverse=True)[1]
for c in (0, 1, 2):
    i = np.where(ok & (y == c))[0]; _, inv, n = np.unique(code[i], return_inverse=True, return_counts=True)
    p = np.minimum(1, (300 if c == 0 else 180) / n[inv]); k = rng.random(len(i)) < p; w[i[k]] = 1 if c == 0 else (np.minimum(1, 60 / n[inv]) / p)[k]
w *= np.where(np.isin(SET, [t + e for t in BASIS for e in ('',)]), 1, 0.5)
P = dict(objective='multiclass', num_class=3, learning_rate=0.1, num_leaves=15, min_data_in_leaf=60, feature_fraction=0.5, bagging_fraction=0.7, bagging_freq=1, lambda_l2=5, verbose=-1, num_threads=4, seed=1, deterministic=True, force_col_wise=True, max_bin=63, use_missing=False)
def fit(tr): i = np.where(tr & (w > 0))[0]; return lgb.train(P, lgb.Dataset(X[i], y[i], weight=w[i]), 60)
def trees(m):
    out = []
    def walk(n, a):
        if 'leaf_value' in n: a += [-1, float('%.3g' % n['leaf_value'])]
        else: a += [n['split_feature'], float('%.5g' % n['threshold'])]; walk(n['left_child'], a); walk(n['right_child'], a)
    for t in m.dump_model()['tree_info']: a = []; walk(t['tree_structure'], a); out.append(a)
    return json.dumps(out, separators=(',', ':'))
JS = f'{REPO}/docs/analysis/ectomodel.js'
def write(m, file):
    s = open(JS).read(); a = s.index('/* TREES-ANFANG */'); e = s.index('/* TREES-ENDE */'); open(file, 'w').write(s[:a] + '/* TREES-ANFANG */\nconst TREES = ' + trees(m) + ';\n' + s[e:])
if '--pruefung' in sys.argv:
    G = {'mitdb': DB == 'mitdb', 'svdb': DB == 'svdb', 'incartdb': DB == 'incartdb', 'gesund': np.isin(DB, ['fantasia', 'nsrdb']), 'afdb': DB == 'afdb'}; ol = np.zeros((len(y), 3)); op = ol.copy()
    for g, te in G.items(): m = fit(~te); ol[te] = m.predict(X[te]); write(m, f'{ARBEIT}/lodo_{g}.js')
    fold = {}; r = np.random.RandomState(5)
    for d in np.unique(DB): q = np.unique(person[DB == d]); fold.update({p: i % 5 for i, p in enumerate(q[r.permutation(len(q))])})
    f = np.array([fold[p] for p in person])
    for i in range(5): op[f == i] = fit(f != i).predict(X[f == i])
    np.save(f'{ARBEIT}/lodo.npy', ol); np.save(f'{ARBEIT}/personen.npy', op)
    KL = {'S': 1, 'V': 2}; TH = {1: (0.7, 0.1), 2: (0.7, 0.3)}; r0 = np.array([KL.get(c, 0) for c in rule[:, 0]]); r1 = np.array([KL.get(c, 0) for c in rule[:, 1]])
    def hybrid(p):
        ist = {c: p[:, c] > np.where(r1 == c, TH[c][1], TH[c][0]) for c in (1, 2)}; q = np.where(ist[1], 1, 0); q[ist[2] & ((p[:, 2] >= p[:, 1]) | ~ist[1])] = 2; q[isX] = 0; return q
    for name, q in (('Regeln', r1), ('Hybrid, Sammlung weggelassen', hybrid(ol)), ('Hybrid, Personen getrennt', hybrid(op))):
        print(name)
        for t in BASIS[:6]:
            s = SET == t; o = []
            for c in (2, 1): miss = sum(v.get(' SV'[c], 0) for v in extra[t]['miss'].values()); tp = ((q == c) & (lab == c) & s).sum(); fn = ((q != c) & (lab == c) & s).sum() + miss; fp = ((q == c) & np.isin(lab, [0, 1, 2, 4]) & (lab != c) & s).sum(); o.append(f"{'.SV'[c]} {100 * tp / (tp + fn):.1f}/{100 * tp / max(1, tp + fp):.1f} ({fp / (sum(extra[t]['hours'].values()) / 3600):.1f} falsch je h)")
            print(f'  {t:9s}', '  '.join(o))
m = fit(np.ones(len(y), bool)); write(m, JS)
# Gegenprobe Python gegen JS
i = np.linspace(0, len(y) - 1, 3000).astype(int); np.savetxt(f'{ARBEIT}/probe.csv', X[i].astype(np.float64), delimiter=',', fmt='%.17g')
out = subprocess.run(['node', '--input-type=module', '-e', f"import fs from 'node:fs';import {{predict}} from 'file://{JS}';console.log(JSON.stringify(fs.readFileSync('{ARBEIT}/probe.csv','utf8').trim().split('\\n').map(l=>predict(l.split(',').map(Number)))))"], capture_output=True, text=True, check=True)
print('größter Unterschied Python/JS', np.abs(np.array(json.loads(out.stdout)) - m.predict(X[i])).max(), '| ectomodel.js', os.path.getsize(JS), 'Byte')
