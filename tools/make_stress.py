#!/usr/bin/env python3
"""Erzeugt zusätzliche, rein synthetische Härtefälle (zufällige Puls-/Atemparameter, Extraschläge,
Messfehler, unruhiger Start, geschätzte Abtastrate 129,75 Hz) für den erweiterten Paritätstest in CI,
Atemübungen mit langsamem Takt (5/min und 4,3/min), EKG mit Paketverlusten (Lücken in time_s),
Schläge ohne Hautkontakt und verlorene Herzschlag-Meldungen (arrival_ms), Stehtests 3/5/10 min,
kurze Ruhemessungen unter den Mindestdauern der Frequenzbänder.
Dazu Spaziergänge (Protokoll "gehen") mit zufälliger Geh- und Erholungsdauer, Pulsgrenze oder keiner,
Extraschlag-Muster und Messfehlern, auch so kurz, dass Erholung oder α1-Fenster fehlen.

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

# Atemübung mit langsamem Takt (Suchband der Atmung ab 3/min): 4/8 = 5/min und 6/8 = 4,3/min, 60 s Ausgangswert
for name, br, inhale in (("4_8", 5.0, 4), ("6_8", 60 / 14, 6)):
    base = dict(REST); paced = dict(REST, breath=br, rsa=70)
    rr, k = ms.make_rr(361, [(0, base), (60, paced)], seed=40)
    tt, e = ms.make_ecg(rr, k, lambda t, br=br: 12 if t < 60 else br, 360, seed=40)
    meta = ms.base_meta(f"stress-uebung-{name}", "2027-02-01T09:00:00Z", 360, protocol="uebung", mode="atemuebung",
                        settle_seconds=60, posture="sitzend", pacer_start_seconds=60, pacer_inhale_s=inhale,
                        pacer_exhale_s=round(60 / br - inhale, 3))
    ms.write_zip(f"{out}/stress_uebung_{name}.zip", meta, rr, tt, e)

# EKG mit Paketverlusten (73 Werte je Paket): time_s springt, die Auswertung legt das EKG auf das Abtastraster
for seed, every, long_gap in ((50, 15, None), (51, 30, (100, 130)), (52, 8, None)):
    p = dict(REST, hr=float(np.random.default_rng(seed).uniform(55, 80)))
    rr, k = ms.make_rr(361, [(0, p)], seed=seed, events=[(80.0, "pac"), (115.0, "pvc"), (200.0, "pvc")])
    tt, e = ms.make_ecg(rr, k, lambda t: 12, 360, seed=seed)
    frame = np.arange(len(tt)) // 73 + 1
    keep = frame % every != 0
    if long_gap:
        keep &= ~((tt >= long_gap[0]) & (tt < long_gap[1]))
    meta = ms.base_meta(f"stress-ekg-luecken-{seed}", "2027-02-01T10:00:00Z", 360, protocol="ruhe", settle_seconds=60,
                        posture="liegend", ble_ecg_sequence_gaps=int(np.sum(np.diff(np.r_[1, keep.astype(int)]) == -1)),
                        missing_ecg_samples=int(np.sum(~keep)))
    ms.write_zip(f"{out}/stress_ekg_luecken_{seed}.zip", meta, rr, tt[keep], e[keep])

# Kontaktverlust und verlorene Herzschlag-Meldungen (RR-Lücken ohne Verbindungsabbruch, arrival_ms springt)
for seed, n_lost, n_drop in ((60, 12, 0), (61, 0, 3), (62, 25, 2)):
    rng = np.random.default_rng(seed)
    rr_true, k = ms.make_rr(361, [(0, REST)], seed=seed)
    tt, e = ms.make_ecg(rr_true, k, lambda t: 12, 360, seed=seed)
    arrival = np.cumsum(rr_true) + 120.0          # gleichmäßige Übertragungsverzögerung
    keep = np.ones(len(rr_true), bool)
    for i in rng.choice(np.arange(80, len(rr_true) - 20), size=n_drop, replace=False):
        keep[i:i + 2] = False                    # eine Meldung mit zwei Schlägen fehlt
    rr, arrival = rr_true[keep], arrival[keep]
    contact = np.ones(len(rr), int)
    if n_lost:
        i0 = int(rng.integers(100, len(rr) - n_lost - 10))
        contact[i0:i0 + n_lost] = 0
        rr = rr.copy(); rr[i0:i0 + n_lost] = rr[i0:i0 + n_lost] * rng.uniform(0.6, 1.4, n_lost)   # Gerät rät
    meta = ms.base_meta(f"stress-qualitaet-{seed}", "2027-02-01T11:00:00Z", 360, protocol="ruhe", settle_seconds=60, posture="liegend")
    ms.write_zip(f"{out}/stress_qualitaet_{seed}.zip", meta, rr, tt, e, contact=contact, arrival=arrival)

# Wie der echte H10: Meldungen etwa einmal je Sekunde mit 1–2 Schlägen (Ankunft springt um bis zu 1 s), dazu
# 63: zwei verlorene Meldungen (erwartet 2 Lücken), 64: Rückstau im Hintergrund (Ankunft steht still, dann alles auf
# einmal, Differenz streut über Minuten: nicht beurteilbar)
for seed, n_drop, backlog in ((63, 2, False), (64, 1, True)):
    rng = np.random.default_rng(seed)
    rr_true, k = ms.make_rr(361, [(0, REST)], seed=seed)
    tt, e = ms.make_ecg(rr_true, k, lambda t: 12, 360, seed=seed)
    tb = np.cumsum(rr_true)
    arrival = np.ceil(tb / 1000.0) * 1000.0 + 120.0 + rng.uniform(0, 40, len(tb))
    if backlog:
        i0, i1 = 120, 220                        # 100 Schläge stauen sich, kommen mit 90 s Verzug gemeinsam an
        arrival[i0:i1] = arrival[i1] + 90000.0
        arrival[i1:] += 90000.0
    keep = np.ones(len(rr_true), bool)
    for i in rng.choice(np.arange(90, len(rr_true) - 40, 60), size=n_drop, replace=False):
        keep[i:i + 2] = False
    rr, arrival = rr_true[keep], arrival[keep]
    meta = ms.base_meta(f"stress-qualitaet-{seed}", "2027-02-01T11:00:00Z", 360, protocol="ruhe", settle_seconds=60, posture="liegend")
    ms.write_zip(f"{out}/stress_qualitaet_{seed}.zip", meta, rr, tt, e, arrival=arrival)

# Stehtest 3, 5 und 10 min (Aufnahme endet mit dem Stehen), teils mit Marker "Aufstehen" einige Sekunden nach dem
# Signal und mit Messfehlern in der Stehphase (Stehtest rechnet mit den bereinigten RR)
for seed, stand_min, marker_s, errors in ((70, 3, None, 0), (71, 5, 4.0, 2), (72, 10, 2.5, 3)):
    rng = np.random.default_rng(seed)
    stand_at = 240.0
    dur = stand_at + stand_min * 60
    up = dict(hr=float(rng.uniform(80, 100)), breath=14, rsa=15, mayer=30, noise=8)
    rr, k = ms.make_rr(dur + 1, [(0, REST), (stand_at + (marker_s or 0), up)], seed=seed)
    tt, e = ms.make_ecg(rr, k, lambda t: 12 if t < stand_at else 14, dur, seed=seed)
    for _ in range(errors):
        i = int(np.searchsorted(np.cumsum(rr) / 1000, stand_at + rng.uniform(30, stand_min * 60 - 10)))
        rr = np.r_[rr[:i], rr[i] * 0.45, rr[i] * 0.55, rr[i + 1:]]
    meta = ms.base_meta(f"stress-stehtest-{seed}", "2027-02-01T06:30:00Z", dur, protocol="stehtest", settle_seconds=60,
                        stand_at_seconds=stand_at, posture="liegend", context="morgens")
    ms.write_zip(f"{out}/stress_stehtest_{seed}.zip", meta, rr, tt, e,
                 markers=[(1000 * (stand_at + marker_s), "Aufstehen")] if marker_s else None)

# Kurze Ruhemessungen (vorzeitig beendet, geplant 5 min): Auswertefenster etwa 45, 100 und 150 s, also unter den
# Mindestdauern für HF (1 min), LF (2 min) und VLF (5 min)
for seed, dur, settle in ((80, 75, 30), (81, 100, 0), (82, 180, 30)):
    p = dict(REST, hr=float(np.random.default_rng(seed).uniform(55, 80)))
    rr, k = ms.make_rr(dur + 1, [(0, p)], seed=seed)
    tt, e = ms.make_ecg(rr, k, lambda t: 12, dur, seed=seed)
    meta = ms.base_meta(f"stress-kurz-{seed}", "2027-02-01T12:00:00Z", dur, protocol="ruhe", settle_seconds=settle,
                        posture="liegend", planned_duration_seconds=300, recording_reason="stopped")
    ms.write_zip(f"{out}/stress_kurz_{seed}.zip", meta, rr, tt, e)

# Spaziergänge
for seed in range(30, 38):
    rng = np.random.default_rng(seed)
    walk_end = float(rng.choice([90, 150, 200, 300, 450, 600, 900, 1200]))
    rec = float(rng.choice([0, 30, 70, 125, 150]))
    dur = walk_end + rec
    hr0 = float(rng.uniform(60, 80)); hr1 = hr0 + float(rng.uniform(5, 25)); hr2 = hr1 + float(rng.uniform(-3, 20))
    f = ms.walk_phases(hr0, hr1, hr2, hr0 + 5, float(rng.uniform(20, 60)), phi_high=float(rng.uniform(0, 0.9)),
                       phi1=float(rng.uniform(0.6, 0.97)), rsa1=float(rng.uniform(2, 10)), walk_end=walk_end)
    rr, k = ms.make_rr_walk(dur + 1, f, seed=seed)
    rr = list(rr)
    for _ in range(int(rng.integers(0, 6))):        # Extraschlag-Muster: zu früh, danach Pause
        i = int(rng.integers(8, len(rr) - 8)); a, b = rr[i], rr[i + 1]
        rr[i], rr[i + 1] = a * 0.7, b * 1.3
    for _ in range(int(rng.integers(0, 3))):        # verpasster Schlag
        i = int(rng.integers(8, len(rr) - 8)); rr[i:i + 2] = [rr[i] + rr[i + 1]]
    rr = np.array(rr); k = ["normal"] * len(rr)
    tt, e = ms.make_ecg(rr, k, lambda t: 20, dur, seed=seed, noise_uv=20)
    kw = dict(protocol="gehen", posture="gehend", walk_end_seconds=walk_end, recovery_posture="stehend")
    if seed % 2: kw["hr_limit_bpm"] = float(round(hr1 + 3))
    if seed % 3: kw["route"] = "Runde B (synthetisch)"
    ms.write_zip(f"{out}/stress_gehen_{seed}.zip", ms.base_meta(f"stress-gehen-{seed}", "2027-02-02T15:00:00Z", dur, **kw), rr, tt, e)
print("ok")
