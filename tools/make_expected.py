#!/usr/bin/env python3
"""Berechnet Sollwerte aller Kennzahlen mit dem Referenzskript.
Aufruf: python tools/make_expected.py AUFNAHME.zip [...] > expected_values.json

Ohne Dateiangabe und mit gesetzter Umgebungsvariable HRV_PRIVATE_DIR (Ordner AUSSERHALB des Repos,
z. B. mit echten Aufnahmen): schreibt HRV_PRIVATE_DIR/expected_values.json fuer alle ZIPs dort.
Danach laufen die Paritaetstests (npx vitest run tests/parity) zusaetzlich auf diesen Daten.
Nichts davon gehoert ins Repository."""
import sys, os, json, warnings, numpy as np
warnings.filterwarnings("ignore")
_here = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [_here, os.path.join(_here, "..", "reference")]
import kardio_report as k

def r(x, n=3):
    return None if x is None or (isinstance(x, float) and np.isnan(x)) else round(float(x), n)


def qual_values(q):
    return {"korrigiert_anteil_pct": r(q["korrigiert_anteil_pct"], 3),
            "rr_luecken": None if np.isnan(q["rr_luecken"]) else int(q["rr_luecken"]),
            "kontaktverlust": int(q["kontaktverlust"]), "qualitaet_unsicher": int(q["qualitaet_unsicher"])}

out = {"_info": {
    "erzeugt_mit": "reference/kardio_report.py (Python, NeuroKit2)",
    "analysis_version": k.ANALYSIS_VERSION,
    "hinweis": "Sollwerte fuer Paritaetstests der JS-Implementierung. Toleranzen siehe 'toleranz'.",
    "toleranz": {"puls": "±0.2 /min", "mean_rr": "±1 ms", "rmssd": "±1 %", "sdnn": "±1 %", "sd1": "±1 %", "sd2": "±1 %",
                 "pnn50": "±1 Prozentpunkt", "lf": "±10 %", "hf": "±10 %", "lf_hf": "±10 %", "lf_peak_min": "±0.5",
                 "hf_peak_min": "±0.5", "stressindex": "±5 %", "pns_index": "±0.05", "sns_index": "±0.05",
                 "dfa_a1": "±0.03", "deceleration_capacity": "±5 %", "atmung_min": "±0.5", "rsa_bpm": "±0.5",
                 "kohärenz": "±0.1", "qrs_ms": "±10 ms", "extraschlaege": "exakt", "p_welle_sichtbar": "exakt",
                 "stehtest": "±1 /min", "gehen_puls": "±0.5 /min", "gehen_zeit_ueber_grenze_s": "±5 s",
                 "gehen_dfa_a1": "±0.03", "gehen_schwellenpuls": "±1 /min (oder beide null)", "erholung": "±0.5 /min",
                 "gehen_fenster": "gleiche Anzahl, alpha ±0.03"}},
    "fixtures": {}}
files = sys.argv[1:]
target = None
if not files and os.environ.get("HRV_PRIVATE_DIR"):
    pdir = os.path.abspath(os.environ["HRV_PRIVATE_DIR"])
    repo = os.path.abspath(os.path.join(_here, ".."))
    if os.path.commonpath([pdir, repo]) == repo and not pdir.startswith(os.path.join(repo, "private")):
        sys.exit("HRV_PRIVATE_DIR liegt im Repository. Bitte einen Ordner ausserhalb (oder unter private/) verwenden.")
    files = sorted(os.path.join(pdir, f) for f in os.listdir(pdir) if f.lower().endswith(".zip"))
    target = os.path.join(pdir, "expected_values.json")
if not files:
    sys.exit(__doc__)
for fn in files:
    meta, rr_df, ecg = k.read_export(fn)
    rr = rr_df.rr_ms.to_numpy(float)
    art, rc = k.checked_rr(rr_df)
    if meta.get("protocol") == "gehen":
        we = float(meta["walk_end_seconds"])
        W = k.walk_analysis(rr_df, rc, art, we, meta.get("hr_limit_bpm"), k.pauses_of(k.read_markers(fn), we))
        art = k.art_from(art, W["start_idx"])
        widx = range(W["start_idx"], len(rr_df))
        out["fixtures"][os.path.basename(fn)] = {
            "study_id": meta.get("study_id"), "study_datetime": meta.get("study_datetime"), "protokoll": "gehen",
            "anzahl_rr": int(len(rr)), "extraschlaege": len(k.walk_ectopic(art, k.walk_noise(W, art, widx))),
            "messfehler": len(art["missed"]) + len(art["extra"]),
            "gehdauer_s": r(W["walk_s"], 1), "gleichmaessig_ab_s": r(W["steady_start_s"], 1),
            "puls_mittel": r(W["hr_mean"]), "puls_gleichmaessig": r(W["hr_steady"]), "puls_spitze_10s": r(W["hr_peak10"]),
            "puls_je_minute": [r(m["hr"], 2) for m in W["minutes"]],
            "zeit_ueber_grenze_s": r(W["time_above_s"], 0), "puls_ende": r(W["hr_end"]),
            "erholung_60s": r(W["hrr60"]), "erholung_120s": r(W["hrr120"]),
            "dfa_a1_median": r(W["alpha_median"]), "dfa_a1_min": r(W["alpha_min"]),
            "dfa_a1_anteil_unter_075_prozent": r(W["alpha_below_share"], 1),
            "dfa_a1_unabhaengig_unter_075": int(W["alpha_below_indep"]),
            "schwellenpuls": r(W["hr_at_thr"], 1), "schwellenpuls_r2": r(W["hr_at_thr_r2"]),
            "fenster": [{"t_mitte_s": r(w["t_mid"], 1), "alpha": r(w["alpha"]), "puls": r(w["hr"], 2),
                         "korrigiert_prozent": r(w["artifact_pct"], 2)} for w in W["windows"]],
            **qual_values(k.quality(rr_df, meta, art, widx)),
        }
        continue
    stand_at = k.stand_time(meta, k.read_markers(fn))
    settle, end, seg, raw_win = k.analysis_window(meta, rr_df, rc, stand_at)
    q = k.quality(rr_df, meta, art, raw_win.index, k.stand_idx(rr_df, stand_at) if stand_at is not None else None)
    segd = k.detrend_rr(seg)
    td = k.time_domain(seg)   # Zeitbereich und Stressindex ohne Trendbereinigung (doku/AUDIT.md)
    bv = k.baevsky(seg); pns, sns = k.pns_sns(td, bv["si_sqrt"])
    fd = k.freq_gate(k.spectrum(segd, rr_time=seg)[0], float(np.sum(seg)) / 1000, q["korrigiert_anteil_pct"])
    fs = float(meta.get("ecg_sampling_rate_estimated_hz") or meta.get("ecg_sampling_rate_hz", 130))
    slots = k.ecg_slots(ecg, float(meta.get("ecg_sampling_rate_hz") or k.ECG_FS_DEFAULT))
    xw, pw, off = k.ecg_window(ecg, slots, settle, end, fs)
    er = None                       # wie analyse(): EKG erst ab 60 s im Fenster
    if len(xw) > fs * 60:
        try:
            er = k.ecg_analysis(xw, fs, pw)
            er["offset_s"] = off
        except ValueError:
            er = None
    E = er or dict(breath_min=np.nan, breath_cv=np.nan, rsa_bpm=np.nan, breath_coh=np.nan, qrs_ms=np.nan, gap_s=np.nan,
                   gap_frac=np.nan)
    fd = k.gate_slow_breath(fd, E["breath_min"])
    ei = lambda key: None if er is None else (bool(er[key]) if isinstance(er[key], (bool, np.bool_)) else int(er[key]))
    st = k.stand_test(rc, stand_at, k.gap_mask(rr_df, rc)) if stand_at is not None else None
    out["fixtures"][os.path.basename(fn)] = {
        "study_id": meta.get("study_id"), "study_datetime": meta.get("study_datetime"),
        "anzahl_rr": int(len(rr)), "extraschlaege": len(art["ectopic"]),
        "extraschlag_rr_indizes": art["ectopic"], "messfehler": len(art["missed"]) + len(art["extra"]),
        "auswertefenster_s": [r(settle, 1), (None if not np.isfinite(end) else r(end, 1))],
        "rmssd_unkorrigiert": r(k.time_domain(raw_win.rr_ms.to_numpy(float))["rmssd"]),
        "puls": r(td["puls"]), "mean_rr": r(td["mean_rr"]), "rmssd": r(td["rmssd"]), "ln_rmssd": r(td["ln_rmssd"]),
        "sdnn": r(td["sdnn"]), "pnn50": r(td["pnn50"]), "sd1": r(td["sd1"]), "sd2": r(td["sd2"]),
        "vlf": r(fd["vlf"]), "lf": r(fd["lf"]), "hf": r(fd["hf"]), "lf_hf": r(fd["lf_hf"]), "lfnu": r(fd["lfnu"]),
        "hfnu": r(fd["hfnu"]), "lf_peak_min": r(fd["lf_peak"]), "hf_peak_min": r(fd["hf_peak"]),
        "stressindex": r(bv["si"]), "stressindex_wurzel": r(bv["si_sqrt"]), "pns_index": r(pns), "sns_index": r(sns),
        "dfa_a1": r(k.dfa_alpha1(segd)), "deceleration_capacity": r(k.deceleration_capacity(segd)),
        "pulstrend_pro_min": r(k.hr_trend(seg)),
        "atmung_min": r(E["breath_min"]), "atmung_cv_prozent": r(E["breath_cv"]), "rsa_bpm": r(E["rsa_bpm"]),
        "kohärenz": r(E["breath_coh"]), "ekg_r_zacken": ei("n_beats"), "qrs_ms": r(E["qrs_ms"], 1),
        "p_welle_sichtbar": None if er is None else bool(er["p_visible"]),
        "startdrift": None if er is None else bool(er["start_drift"]),
        "extraschlag_form": [x["form"] for x in k.classify_ectopic(rr_df, art["ectopic"], er, fs)],
        "ekg_luecken": ei("gap_n"), "ekg_luecken_s": r(E["gap_s"]), "ekg_fehlend_anteil": r(E["gap_frac"], 4),
        "stehtest": ({kk: r(v, 2) for kk, v in st.items()} if st else None),
        "frequenz_unsicher": int(fd["unsicher"]),
        **qual_values(q),
    }
text = json.dumps(out, ensure_ascii=False, indent=1)
if target:
    with open(target, "w", encoding="utf-8") as fh:
        fh.write(text)
    print(f"{target}: {len(files)} Aufnahmen", file=sys.stderr)
else:
    print(text)
