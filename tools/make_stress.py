#!/usr/bin/env python3
"""Erzeugt zusätzliche, rein synthetische Härtefälle (zufällige Puls-/Atemparameter, Extraschläge,
Messfehler, unruhiger Start, geschätzte Abtastrate 129,75 Hz) für den erweiterten Paritätstest in CI.

Aufruf: python tools/make_stress.py ZIELORDNER
        python tools/make_expected.py ZIELORDNER/*.zip > ZIELORDNER/expected_values.json
        HRV_EXTRA_DIR=ZIELORDNER npx vitest run tests/parity
"""
import sys, json, zipfile, io, numpy as np
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.makedirs(sys.argv[1], exist_ok=True)
import make_synthetic as ms
out = sys.argv[1]
REST = dict(hr=62, breath=12, rsa=45, mayer=15, noise=8)
cases = []
for seed in range(10, 22):
    rng = np.random.default_rng(seed)
    hr = float(rng.uniform(48, 95)); br = float(rng.uniform(5, 20)); rsa = float(rng.uniform(5, 80)); noise = float(rng.uniform(3, 30))
    p = dict(hr=hr, breath=br, rsa=rsa, mayer=float(rng.uniform(0, 40)), noise=noise)
    ev = [(float(t), str(rng.choice(['pac', 'pvc']))) for t in sorted(rng.uniform(20, 280, size=int(rng.integers(0, 8))))]
    rr, k = ms.make_rr(301, [(0, p)], seed=seed, events=ev)
    # zufällige Messfehler
    for _ in range(int(rng.integers(0, 4))):
        i = int(rng.integers(10, len(rr) - 10))
        if rng.random() < 0.5: rr = np.r_[rr[:i], rr[i] + rr[i + 1], rr[i + 2:]]; k = k[:i] + ['normal'] + k[i + 2:]
        else: rr = np.r_[rr[:i], rr[i] * 0.4, rr[i] * 0.6, rr[i + 1:]]; k = k[:i] + ['normal', 'normal'] + k[i + 1:]
    tt, e = ms.make_ecg(rr, k, lambda t, b=br: b, 300, seed=seed, start_drift=bool(seed % 3 == 0))
    fs_est = 129.75 if seed % 2 else None
    meta = ms.base_meta(f"stress-{seed}", "2027-02-01T08:00:00Z", 300, protocol="ruhe", settle_seconds=int(rng.choice([0, 30, 60])), posture="liegend")
    if fs_est: meta["ecg_sampling_rate_estimated_hz"] = fs_est
    ms.write_zip(f"{out}/stress_{seed}.zip", meta, rr, tt, e)
print("ok")
