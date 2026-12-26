#!/usr/bin/env python3
"""
Erzeugt rein synthetische Test-Aufnahmen (keine echten Daten) im Exportformat des EKG-Loggers:
rr_raw.csv, ecg_raw.tsv (130 Hz, µV), study_meta.json.

Aufruf: python make_synthetic.py ZIELORDNER
"""
import io, json, os, sys, zipfile
import numpy as np

FS = 130


def make_rr(duration_s, segments, seed, events=()):
    """segments: Liste von (ab_sekunde, dict(hr, breath, rsa, mayer, noise)) – lineare Übergänge über 20 s.
    events: (sekunde, art) mit art in {'pac', 'pvc'}"""
    rng = np.random.default_rng(seed)
    def params(t):
        cur = segments[0][1]
        for i, (t0, p) in enumerate(segments):
            if t >= t0:
                prev = segments[i - 1][1] if i else p
                w = min(1.0, (t - t0) / 20.0) if i else 1.0
                cur = {k: prev[k] + (p[k] - prev[k]) * w for k in p}
        return cur
    t, rr, kinds = 0.0, [], []
    pending = sorted(events)
    mayer_phase = rng.uniform(0, 2 * np.pi)
    while t < duration_s:
        p = params(t)
        base = 60000.0 / p["hr"]
        v = (base + p["rsa"] * np.sin(2 * np.pi * p["breath"] / 60 * t)
             + p["mayer"] * np.sin(2 * np.pi * 6 / 60 * t + mayer_phase) + rng.normal(0, p["noise"]))
        if pending and t >= pending[0][0]:
            _, kind = pending.pop(0)
            short = base * (0.72 if kind == "pac" else 0.70)
            long_ = base * (1.20 if kind == "pac" else 1.30)
            for val, k in ((short, kind), (long_, "normal")):
                rr.append(val); kinds.append(k); t += val / 1000
            continue
        rr.append(v); kinds.append("normal"); t += v / 1000
    return np.array(rr), kinds


def make_rr_walk(duration_s, phase_fn, seed):
    """RR-Folge fürs Gehen: Sollpuls, Atemschwankung und AR(1)-Rauschen je nach Phase.
    phi nahe 1 = stark korreliert (DFA α1 hoch), phi = 0 = weißes Rauschen (α1 ≈ 0,5)."""
    rng = np.random.default_rng(seed)
    t, rr, e = 0.0, [], 0.0
    while t < duration_s:
        p = phase_fn(t)
        e = p["phi"] * e + np.sqrt(1 - p["phi"] ** 2) * rng.normal(0, p["sigma"])
        v = 60000.0 / p["hr"] + p["rsa"] * np.sin(2 * np.pi * p["breath"] / 60 * t) + e
        rr.append(v); t += v / 1000
    return np.array(rr), ["normal"] * len(rr)


def walk_phases(hr0, hr1, hr2, hr_rec, tau, phi_high, phi1=0.9, rsa1=8, walk_end=600):
    """0–120 s anlaufen, 120–360 s locker, ab 360 s zügig (40 s Übergang), ab walk_end Erholung."""
    def f(t):
        if t < 120:
            return dict(hr=hr0 + (hr1 - hr0) * t / 120, rsa=rsa1, phi=phi1, sigma=12, breath=18)
        if t < 360:
            return dict(hr=hr1, rsa=rsa1, phi=phi1, sigma=10, breath=20)
        if t < walk_end:
            x = min(1.0, (t - 360) / 40)
            return dict(hr=hr1 + (hr2 - hr1) * x, rsa=rsa1 - (rsa1 - 3) * x, phi=phi1 + (phi_high - phi1) * x,
                        sigma=10 - 4 * x, breath=20 + 4 * x)
        x = t - walk_end
        return dict(hr=hr_rec + (hr2 - hr_rec) * np.exp(-x / tau), rsa=3 + 12 * min(1, x / 120), phi=0.9, sigma=10, breath=16)
    return f


def make_ecg(rr, kinds, breath_fn, duration_s, seed, start_drift=False, noise_uv=8):
    rng = np.random.default_rng(seed + 1)
    n = int(duration_s * FS)
    tt = np.arange(n) / FS
    ecg = 40 * np.sin(2 * np.pi * 0.12 * tt) + rng.normal(0, noise_uv, n)
    g = lambda c, a, w: a * np.exp(-((tt - c) ** 2) / (2 * w * w))
    beats = np.cumsum(rr) / 1000
    for tb, k in zip(beats, kinds):
        if tb > duration_s + 1:
            break
        lo, hi = int((tb - 0.4) * FS), int((tb + 0.7) * FS)
        if hi < 0 or lo >= n:
            continue
        sl = slice(max(lo, 0), min(hi, n))
        resp = np.sin(2 * np.pi * breath_fn(tb) / 60 * tb)
        amp = 1 + 0.15 * resp
        seg = tt[sl]
        gg = lambda c, a, w: a * np.exp(-((seg - c) ** 2) / (2 * w * w))
        if k == "pvc":
            ecg[sl] += gg(tb, -900 * amp, 0.030) + gg(tb + 0.05, 400, 0.025) + gg(tb + 0.30, 350, 0.06)
        else:
            p_amp = 60 if k == "pac" else 90
            ecg[sl] += (gg(tb - 0.16, p_amp, 0.022) + gg(tb - 0.03, -120, 0.009) + gg(tb, 1500 * amp, 0.012)
                        + gg(tb + 0.03, -450 * amp, 0.011) + gg(tb + 0.26, 260, 0.05))
    if start_drift:
        ecg += -3000 * np.exp(-tt / 1.0)
    return tt, np.round(ecg).astype(int)


def write_zip(path, meta, rr, tt, ecg, contact=None, arrival=None, markers=None):
    """contact: optional 0/1 je Schlag (contact_detected); arrival: optional Ankunftszeit je Schlag in ms
    (Voreinstellung: t_ms, also keine verlorenen Meldungen); markers: optional [(t_ms, label)] als markers.csv."""
    t_ms = np.round(np.cumsum(rr)).astype(int)
    lines = ["# EKG-Logger (synthetische Testdaten, keine echten Messwerte)",
             "index,t_ms,rr_raw,rr_ms,hr_bpm,flags,contact_supported,contact_detected,arrival_ms"]
    for i, (r, t) in enumerate(zip(rr, t_ms)):
        c = 1 if contact is None else int(contact[i])
        a = float(t) if arrival is None else float(arrival[i])
        lines.append(f"{i},{t},{int(round(r * 1.024))},{r:.2f},{int(round(60000 / r))},0x16,1,{c},{a:.1f}")
    ecg_lines = ["time_s\tecg_uV"] + [f"{a:.6f}\t{b}" for a, b in zip(tt, ecg)]
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("study_meta.json", json.dumps(meta, indent=1, ensure_ascii=False))
        z.writestr("rr_raw.csv", "\n".join(lines) + "\n")
        z.writestr("ecg_raw.tsv", "\n".join(ecg_lines) + "\n")
        if markers:
            z.writestr("markers.csv", "t_ms,ecg_sample,ecg_time_s,label,uncertain\n"
                       + "".join(f"{int(t)},{int(round(t / 1000 * FS))},{t / 1000:.3f},{lab},0\n" for t, lab in markers))


def base_meta(sid, when, dur, **kw):
    m = dict(app="EKG-Logger", app_version="synthetic", study_id=sid, study_datetime=when,
             planned_duration_seconds=dur, actual_duration_seconds=dur, ecg_sampling_rate_hz=FS,
             ecg_raw_path="ecg_raw.tsv", ble_ecg_sequence_gaps=0, missing_ecg_samples=0, duplicate_ecg_packets=0,
             recording_reason="completed", device_name="Simulation", synthetic=True, warnings=[])
    m.update(kw)
    return m


def main(out):
    os.makedirs(out, exist_ok=True)
    REST = dict(hr=62, breath=12, rsa=45, mayer=15, noise=8)

    # 1) Ruhe, normale Atmung, mit 60 s Einschwingphase
    rr, k = make_rr(361, [(0, REST)], seed=1)
    tt, e = make_ecg(rr, k, lambda t: 12, 360, seed=1)
    write_zip(f"{out}/synth_01_ruhe_normal.zip",
              base_meta("synth-01-ruhe-normal", "2027-01-04T06:40:00Z", 360, protocol="ruhe", settle_seconds=60,
                        posture="liegend", context="morgens", wellbeing_0_10=6, note="synthetisch"), rr, tt, e)

    # 2) Langsame Atmung (6/min) und unruhiger Start
    slow = dict(REST, breath=6, rsa=70)
    rr, k = make_rr(301, [(0, slow)], seed=2)
    tt, e = make_ecg(rr, k, lambda t: 6, 300, seed=2, start_drift=True)
    write_zip(f"{out}/synth_02_langsame_atmung.zip",
              base_meta("synth-02-langsame-atmung", "2027-01-05T17:10:00Z", 300, protocol="frei",
                        posture="liegend", note="synthetisch"), rr, tt, e)

    # 3) Extraschläge: Vorhof (60 s, 180 s) und Kammer (120 s)
    rr, k = make_rr(301, [(0, REST)], seed=3, events=[(60, "pac"), (120, "pvc"), (180, "pac")])
    tt, e = make_ecg(rr, k, lambda t: 12, 300, seed=3)
    write_zip(f"{out}/synth_03_extraschlaege.zip",
              base_meta("synth-03-extraschlaege", "2027-01-06T12:00:00Z", 300, protocol="frei",
                        posture="liegend", note="synthetisch"), rr, tt, e)

    # 4) Messfehler: ein verpasster Schlag (~90 s) und ein zusätzlicher (~200 s) nur in der RR-Datei
    rr, k = make_rr(301, [(0, REST)], seed=4)
    t = np.cumsum(rr) / 1000
    i = int(np.argmax(t > 90)); rr = np.r_[rr[:i], rr[i] + rr[i + 1], rr[i + 2:]]; k = k[:i] + ["normal"] + k[i + 2:]
    t = np.cumsum(rr) / 1000
    j = int(np.argmax(t > 200)); rr = np.r_[rr[:j], rr[j] * 0.45, rr[j] * 0.55, rr[j + 1:]]; k = k[:j] + ["normal", "normal"] + k[j + 1:]
    rr_ecg, k_ecg = make_rr(301, [(0, REST)], seed=4)          # EKG aus der ungestörten Folge
    tt, e = make_ecg(rr_ecg, k_ecg, lambda t: 12, 300, seed=4)
    write_zip(f"{out}/synth_04_messfehler.zip",
              base_meta("synth-04-messfehler", "2027-01-07T12:00:00Z", 300, protocol="frei",
                        posture="liegend", note="synthetisch"), rr, tt, e)

    # 5) Stehtest: 60 s Einschwingen, 5 min liegend, 10 min stehend (+22/min, weniger RSA, mehr Mayer-Wellen)
    stand = dict(hr=84, breath=14, rsa=15, mayer=35, noise=8)
    rr, k = make_rr(961, [(0, REST), (360, stand)], seed=5)
    stand_at = 360.0
    tt, e = make_ecg(rr, k, lambda t: 12 if t < 360 else 14, 960, seed=5)
    write_zip(f"{out}/synth_05_stehtest.zip",
              base_meta("synth-05-stehtest", "2027-01-08T06:45:00Z", 960, protocol="stehtest", settle_seconds=60,
                        stand_at_seconds=stand_at, posture="liegend", context="morgens", wellbeing_0_10=5,
                        garmin_night_hrv_ms=50, note="synthetisch"), rr, tt, e)
    # 6) Gehen: 2 min Anlaufen, 4 min locker, 4 min zügig (über der Grenze), 2 min Erholung im Stehen
    rr, k = make_rr_walk(731, walk_phases(72, 90, 104, 80, 45, phi_high=0.0, phi1=0.95, rsa1=4), seed=6)
    tt, e = make_ecg(rr, k, lambda t: 20, 730, seed=6, noise_uv=25)
    write_zip(f"{out}/synth_06_gehen.zip",
              base_meta("synth-06-gehen", "2027-01-09T14:00:00Z", 730, protocol="gehen", posture="gehend",
                        walk_end_seconds=600, hr_limit_bpm=100, route="Runde A (synthetisch)",
                        recovery_posture="stehend", note="synthetisch"), rr, tt, e)

    # 7) Gleiche Runde eine Woche später: niedrigerer Puls, schnellere Erholung, α1 bleibt höher
    rr, k = make_rr_walk(731, walk_phases(68, 84, 96, 70, 25, phi_high=0.75), seed=7)
    tt, e = make_ecg(rr, k, lambda t: 20, 730, seed=7, noise_uv=25)
    write_zip(f"{out}/synth_07_gehen_woche2.zip",
              base_meta("synth-07-gehen-woche2", "2027-01-16T14:00:00Z", 730, protocol="gehen", posture="gehend",
                        walk_end_seconds=600, hr_limit_bpm=100, route="Runde A (synthetisch)",
                        recovery_posture="stehend", note="synthetisch"), rr, tt, e)
    cases_360(out)
    case_beats(out)
    print("ok", sorted(os.listdir(out)))


def with_gap(rr, a, dur):
    """Ersetzt die Schlaege zwischen a und a + dur (s) durch einen einzigen langen Abstand (Gurt meldet nichts)."""
    t = np.cumsum(rr) / 1000
    s = t - rr / 1000
    m = (t > a) & (s < a + dur)
    i = int(np.argmax(m))
    return np.r_[rr[:i], rr[m].sum(), rr[~m & (np.arange(len(rr)) > i)]]


def cases_360(out):
    """Auswertung 3.6.0: Signalluecke im Stehtest, Spaziergang mit Stoerung am Anfang, Sitzpause und Luecke."""
    REST = dict(hr=62, breath=12, rsa=45, mayer=15, noise=8)
    # 8) Stehtest: der Gurt meldet 6 s nach dem Aufstehen einen RR von etwa 8 s (Signal fehlte)
    stand = dict(hr=84, breath=14, rsa=15, mayer=35, noise=8)
    rr, k = make_rr(961, [(0, REST), (360, stand)], seed=8)
    tt, e = make_ecg(rr, k, lambda t: 12 if t < 360 else 14, 960, seed=8)
    rr = with_gap(rr, 366, 8)
    write_zip(f"{out}/synth_08_stehtest_luecke.zip",
              base_meta("synth-08-stehtest-luecke", "2027-01-10T06:45:00Z", 960, protocol="stehtest", settle_seconds=60,
                        stand_at_seconds=360.0, posture="liegend", context="morgens", note="synthetisch"), rr, tt, e)
    # 9) Spaziergang: Kontakt am Anfang noch nicht stabil (3 RR von 1280-1660 ms), 70 s Sitzpause ab Minute 5,5,
    #    8 s Signalluecke bei Minute 8
    f0 = walk_phases(72, 92, 96, 80, 40, phi_high=0.8, phi1=0.95, rsa1=4)
    f = lambda t: dict(f0(t), hr=75.0) if 330 <= t < 400 else f0(t)
    rr, k = make_rr_walk(731, f, seed=9)
    rr = np.r_[[1280.0, 1660.0, 1450.0], rr]
    k = ["normal"] * 3 + k
    tt, e = make_ecg(rr, k, lambda t: 20, 735, seed=9, noise_uv=25)
    rr = with_gap(rr, 480, 8)
    write_zip(f"{out}/synth_09_gehen_pause.zip",
              base_meta("synth-09-gehen-pause", "2027-01-11T14:00:00Z", 735, protocol="gehen", posture="gehend",
                        walk_end_seconds=600, hr_limit_bpm=100, route="Runde A (synthetisch)",
                        recovery_posture="stehend", note="synthetisch"), rr, tt, e)



def case_beats(out):
    """Auswertung 3.11.0: Spaziergang mit 12 Kammer-Extraschlaegen (jeder zweite vom Gurt verschluckt), einem Vorhof-Extraschlag,
    einem wirklich verpassten Normalschlag (~400 s) und einer Bewegungsstoerung in EKG und RR (500-512 s)."""
    f = walk_phases(72, 92, 96, 80, 40, phi_high=0.8, phi1=0.95, rsa1=4)
    rr, k = make_rr_walk(731, f, seed=10)
    pvc = [60 + 28 * j for j in range(12)]
    for sec, kind in [(s, "pvc") for s in pvc] + [(450, "pac")]:
        i = int(np.argmax(np.cumsum(rr) / 1000 > sec)); two = rr[i] + rr[i + 1]
        rr[i], k[i] = 0.6 * rr[i] if kind == "pvc" else 0.7 * rr[i], kind
        rr[i + 1] = two - rr[i] if kind == "pvc" else 1.1 * rr[i + 1]
    tt, e = make_ecg(rr, k, lambda t: 20, 730, seed=10, noise_uv=25)
    rng = np.random.default_rng(10)
    m = (tt > 498) & (tt < 514)
    e = np.asarray(e, float); e[m] += rng.normal(0, 1500, int(m.sum()))
    t = np.cumsum(rr) / 1000
    out_rr, i, n = [], 0, 0
    while i < len(rr):
        if k[i] == "pvc":
            n += 1
        if (k[i] == "pvc" and n % 2) or (400 < t[i] <= 400 + rr[i] / 1000):   # verschluckter oder verpasster Schlag
            out_rr.append(rr[i] + rr[i + 1]); i += 2
        elif 500 < t[i] < 512 and i % 2:                                     # falsch erkannte Zacke
            out_rr += [0.42 * rr[i], 0.58 * rr[i]]; i += 1
        else:
            out_rr.append(rr[i]); i += 1
    write_zip(f"{out}/synth_10_gehen_extraschlaege.zip",
              base_meta("synth-10-gehen-extraschlaege", "2027-01-12T14:00:00Z", 730, protocol="gehen", posture="gehend",
                        walk_end_seconds=600, hr_limit_bpm=100, route="Runde A (synthetisch)",
                        recovery_posture="stehend", note="synthetisch"), np.array(out_rr), tt, e)


if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[2] == "--nur-360":
        cases_360(sys.argv[1])          # nur die neuen Faelle (die uebrigen Fixtures bleiben byte-gleich)
    elif len(sys.argv) > 2 and sys.argv[2] == "--nur-extraschlaege":
        case_beats(sys.argv[1])
    else:
        main(sys.argv[1])
