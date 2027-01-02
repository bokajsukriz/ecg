#!/usr/bin/env python3
"""
kardio_report.py (Version 3.4) - HRV-Bericht aus KardioAS-Rohdaten (Polar H10)

Liest den ZIP-Export von KardioAS (rr_raw.csv, ecg_raw.tsv, study_meta.json) und schreibt
  * einen HTML-Bericht mit Kernwerten, Normvergleich, autonomen Indizes, Spektrum,
    Atmung/Herz-Atem-Kopplung, nichtlinearen Massen, EKG-Form und Verlauf
  * bei Protokoll "gehen" stattdessen einen Geh-Bericht (Puls je Minute, gleichmaessiger
    Abschnitt, Zeit ueber der Pulsgrenze, DFA alpha1 in 2-min-Fenstern, Erholung nach 1/2 min)
  * eine Zeile in verlauf.csv (fuer den Vergleich ueber Tage; Gehen getrennt von Ruhe)

Aufruf:
  python kardio_report.py EXPORT.zip [EXPORT2.zip ...]
        [--lage liegend|sitzend|stehend|gehend] [--protokoll ruhe|stehtest|frei|gehen]
        [--kontext morgens|tagsueber|abends]
        [--notiz "nach Abendessen"] [--aufstehen-bei SEKUNDEN]
        [--out ORDNER] [--zeitzone Europe/Berlin]

  --aufstehen-bei: nur fuer eine durchgehende Liegen->Stehen-Aufnahme; Sekunde ab Beginn.

Aus study_meta.json werden, falls vorhanden, gelesen (Kommandozeile hat Vorrang):
  posture (liegend|sitzend|stehend|gehend), context (morgens|tagsueber|abends), note,
  protocol (ruhe|stehtest|frei|gehen), settle_seconds, stand_at_seconds, wellbeing_0_10,
  garmin_night_hrv_ms, und beim Gehen: walk_end_seconds, hr_limit_bpm, route

Benoetigt: pip install neurokit2 numpy scipy pandas matplotlib

Bewusst NICHT enthalten: Ayurveda-, TCM-, "Emotions"- oder "Hirnwellen"-Profile (keine
wissenschaftliche Grundlage) sowie QT-Zeit und ST-Strecke (mit einem Brustgurt-Kanal bei
130 Hz und unbekannter Gerätefilterung nicht verlässlich messbar).

Kein Medizinprodukt. Die Werte ersetzen keine aerztliche Untersuchung.
"""
import argparse, base64, io, json, os, re, warnings, zipfile
from datetime import datetime
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import neurokit2 as nk
from scipy.signal import welch, detrend, coherence, butter, filtfilt, sosfiltfilt, find_peaks
from scipy.ndimage import uniform_filter1d
from scipy.interpolate import CubicSpline
from scipy.linalg import solveh_banded

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.dates as mdates
from matplotlib.patches import Ellipse

warnings.filterwarnings("ignore")

# Farben (Referenzpalette, helles Design)
BLUE, ORANGE = "#257de0", "#f47230"
SERIOUS = "#f18a59"
TEXT, TEXT2, GRID = "#191919", "#666666", "#e6e6e6"
BAND1, BAND2 = "#e9eef5", "#f4f6f9"

ANALYSIS_VERSION = "3.12.0"   # gleich ANALYSIS_VERSION in docs/analysis/auswertung.js
ECG_FS_DEFAULT = 130
SLOW_BREATH = 9.0       # /min; darunter liegt die Atmung im LF-Band
MAYER_MIN, MAYER_REL = 4.5, 3.0   # Mayer-Hinweis: LF-Gipfel ab 4,5/min und mind. 3-mal ueber dem Median des LF-Bands
POTS_HINT = 30          # Schlaege/min, Orientierungswert Stehtest
COH_MIN_SEG = 6             # Mindestzahl Welch-Segmente fuer die Kohaerenz (JS: COH_MIN_SEG)
BREATH_BAND = (0.05, 0.5)   # Hz, Suchband der Atemfrequenz aus dem EKG: 3-30 Zuege/min (Atemuebung 4/8 = 5/min)
BREATH_FILTER = (0.04, 0.6) # Hz, Bandpass fuer einzelne Atemzuege
BREATH_MAX_S = 20           # s, laengster gezaehlter Atemzug (3/min)
QUAL_MAX_PCT = 5.0          # %, ab mehr korrigierten Schlaegen im Fenster gilt die Messung als unsicher
RR_GAP_FACTOR = 0.6         # RR-Luecke: Ankunft springt dauerhaft um mehr als 0,6 x Median-RR
RR_GAP_WIN = 15             # Schlaege je Seite fuer den gleitenden Median der Ankunftsdifferenz
RR_GAP_RUN = 5              # so viele aufeinanderfolgende Spruenge braucht ein Ereignis (einzelne = Rauschen)
# Mindestdauer des Auswertefensters je Frequenzband (Task Force 1996: etwa 1 min fuer HF, 2 min fuer LF; VLF erst
# ab 5 min sinnvoll), jeweils 10 s Toleranz, weil das Fenster nach der Einschwingphase knapp unter 5 min liegen kann
FREQ_MIN_S = {"vlf": 290.0, "lf": 110.0, "hf": 50.0}
FREQ_MAX_PCT = 3.0          # %, ab mehr korrigierten Schlaegen sind HF und LF/HF unsicher (2 Extraschlaege/min ~ 3 %
                            # heben LF/HF in synthetischen Folgen schon um etwa ein Viertel)

# Normwerte gesunder Erwachsener fuer 5-min-Messungen (Nunan et al. 2010, PACE 33:1407)
NUNAN = {"ibi": (926, 90), "sdnn": (50, 16), "rmssd": (42, 15), "lf": (519, 291),
         "lfnu": (52, 10), "hfnu": (40, 10)}
# Bezugswerte der Kubios-PNS/SNS-Indizes (Kubios-Konfiguration; Basis Nunan 2010)
PNS_REF = {"mean_rr": (926, 90), "rmssd": (42, 15), "sd1n": (32, 16)}
SNS_REF = {"mean_hr": (64.79, 6.36), "si_sqrt": (9.66, 2.59), "sd2n": (68, 16)}


# ================================================================= Einlesen
TWIN_MS, TWIN_RUN, TWIN_LEN = 50.0, 5, 4


def drop_twins(rr):
    """Doppelt gespeicherte Herzschlaege (zwei Verbindungen am selben Gurt, bis App 2.5): Jede RR-Meldung steht zweimal
    hintereinander in rr_raw.csv, Ankunft hoechstens TWIN_MS auseinander. Entfernt wird nur in Folgen von mindestens TWIN_RUN
    solchen Paaren. Gibt (rr, Anzahl entfernt, map_t alte -> neue RR-Zeit in ms, map_i alter -> neuer RR-Index) zurueck."""
    same_t, same_i = (lambda t: t), (lambda i: i)
    if "arrival_ms" not in rr.columns:
        return rr, 0, same_t, same_i
    rr = rr[np.isfinite(rr.t_ms) & np.isfinite(rr.rr_ms) & (rr.rr_ms > 0)].reset_index(drop=True)
    a, x, n = rr.arrival_ms.to_numpy(float), rr.rr_ms.to_numpy(float), len(rr)
    drop, run, i = np.zeros(n, bool), [], 0

    def close():
        if len(run) >= TWIN_RUN:
            for j, m in run:
                drop[j + m:j + 2 * m] = True
        run.clear()

    while i < n:
        hit = 0
        for m in range(1, TWIN_LEN + 1):
            if not (i + 2 * m <= n and a[i + 2 * m - 1] - a[i] <= TWIN_MS):
                break
            if np.array_equal(x[i:i + m], x[i + m:i + 2 * m]):
                hit = m
                break
        if hit:
            run.append((i, hit))
            i += 2 * hit
        else:
            close()
            i += 1
    close()
    if not drop.any():
        return rr, 0, same_t, same_i
    t_old = rr.t_ms.to_numpy(float)
    cut = np.cumsum(np.where(drop, x, 0.0))
    t_new = t_old - cut

    def map_t(t):
        if t <= t_old[0]:
            return float(t)
        return float(t - cut[-1]) if t >= t_old[-1] else float(np.interp(t, t_old, t_new))

    out = rr.assign(t_ms=t_new)[~drop].reset_index(drop=True)
    return out, int(drop.sum()), map_t, lambda i: int((~drop[:i]).sum())


def meta_twins(meta, dropped, map_t, map_i):
    """Angaben auf der RR-Zeitachse nach drop_twins umrechnen; EKG-Zeiten bleiben"""
    m = {**meta, "rr_twins_removed": dropped}
    for k in ("stand_at_seconds", "walk_end_seconds", "pacer_start_seconds"):
        if isinstance(m.get(k), (int, float)):
            m[k] = map_t(m[k] * 1000) / 1000
    if isinstance(m.get("warnings"), list):
        m["warnings"] = [re.sub(r"ab RR-Index (\d+)", lambda g: f"ab RR-Index {map_i(int(g[1]))}", str(w)) for w in m["warnings"]]
    return m


def read_export(path):
    def find(names, base):
        for n in names:
            if os.path.basename(n) == base:
                return n
        raise FileNotFoundError(f"{base} fehlt im Export {path}")

    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:
            names = z.namelist()
            meta = json.loads(z.read(find(names, "study_meta.json")))
            rr = pd.read_csv(io.BytesIO(z.read(find(names, "rr_raw.csv"))), comment="#")
            ecg_name = os.path.basename(meta.get("ecg_raw_path", "ecg_raw.tsv"))
            try:
                ecg = pd.read_csv(io.BytesIO(z.read(find(names, ecg_name))), sep="\t")
            except FileNotFoundError:
                ecg = None
    else:
        meta = json.load(open(os.path.join(path, "study_meta.json")))
        rr = pd.read_csv(os.path.join(path, "rr_raw.csv"), comment="#")
        p = os.path.join(path, os.path.basename(meta.get("ecg_raw_path", "ecg_raw.tsv")))
        ecg = pd.read_csv(p, sep="\t") if os.path.exists(p) else None
    rr, dropped, map_t, map_i = drop_twins(rr)
    if dropped:
        meta = meta_twins(meta, dropped, map_t, map_i)
    return meta, rr, ecg


# ================================================================= RR / HRV
def find_extrasystoles(rr, prem=0.80, pause=1.05):
    """Extraschlag-Muster: normaler Schlag, dann deutlich zu frueh (< 80 % des lokalen
    Medians), danach eine Pause (> 105 %). Gibt den Index des kurzen Intervalls zurueck."""
    out = []
    for i in range(1, len(rr) - 1):
        ctx = np.r_[rr[max(0, i - 6):i - 1], rr[i + 2:i + 7]]
        if len(ctx) < 4:
            continue
        med = np.median(ctx)
        if rr[i - 1] > 0.9 * med and rr[i] < prem * med and rr[i + 1] > pause * med:
            out.append(i)
    return out


ALT_MIN, ALT_TOL = 3, 0.15                       # Paare kurz-lang in Folge; erlaubte Abweichung eines Paars vom mittleren Paar
SPLIT_MIN, SPLIT_MAX, SPLIT_CTX = 2.5, 5.5, 5    # so Vielfaches des Umfelds: zwei bis vier fehlende Schlaege


def find_runs(rr, ecto=(), prem=0.80, pause=1.05):
    """Extraschlaege, die find_extrasystoles nicht sieht, weil im Umfeld kein normaler Rhythmus bleibt: jeder zweite
    Schlag zu frueh (mindestens ALT_MIN Paare kurz-lang) und zwei zu fruehe Schlaege direkt hintereinander mit Pause
    danach (zusammen etwa so lang wie drei normale). Gibt [(Beginn, Zahl der Abstaende), ...] zurueck."""
    out, n, used, i = [], len(rr), np.zeros(len(rr), bool), 0
    while i + 1 < n:
        m = []
        while i + 2 * len(m) + 1 < n and rr[i + 2 * len(m)] < (prem / pause) * rr[i + 2 * len(m) + 1]:
            m.append((rr[i + 2 * len(m)] + rr[i + 2 * len(m) + 1]) / 2)
        if len(m) >= ALT_MIN:
            mid = np.median(m)
            k = next((j for j, v in enumerate(m) if abs(v / mid - 1) > ALT_TOL), len(m))
            if k >= ALT_MIN:
                out += [(i + 2 * j, 2) for j in range(k)]
                used[i:i + 2 * k] = True
                i += 2 * k - 1
        i += 1
    for i in ecto:
        if not used[i] and not used[i + 1]:
            used[i:i + 2] = True
    for i in range(1, n - 2):
        ctx = np.r_[rr[max(0, i - 6):i - 1], rr[i + 3:i + 8]]
        if used[i:i + 3].any() or len(ctx) < 4:
            continue
        med = np.median(ctx)
        if (rr[i - 1] > 0.9 * med and rr[i] < prem * med and rr[i + 1] < prem * med and rr[i + 2] > pause * med
                and abs(rr[i:i + 3].sum() - 3 * med) < 0.5 * med):
            out.append((i, 3))
            used[i:i + 3] = True
    return sorted(out)


def split_missed(rr):
    """Abstaende, in denen zwei bis vier Schlaege fehlen, in gleiche Teile zerlegen (einen fehlenden ergaenzt die
    Kubios-Methode). Gibt (rr, Index davor je Abstand, zerlegte Indizes) zurueck."""
    out, src, missed = [], [], []
    for i, v in enumerate(rr):
        ctx = np.r_[rr[max(0, i - SPLIT_CTX):i], rr[i + 1:i + 1 + SPLIT_CTX]]
        q = v / np.median(ctx) if len(ctx) >= 4 else 1
        k = max(3, int(round(q))) if SPLIT_MIN <= q < SPLIT_MAX else 1
        if k > 1:
            missed.append(i)
        out += [v / k] * k
        src += [i] * k
    return np.array(out, float), src, missed


def artifact_check(rr_ms):
    """1) Extraschlaege finden und den vorzeitigen Schlag an seine erwartete Stelle schieben.
    2) Restliche Fehler nach Kubios-Methode (Lipponen & Tarvainen 2019, NeuroKit2)."""
    rr, src, lost = split_missed(np.asarray(rr_ms, float))
    ecto = find_extrasystoles(rr)
    runs = find_runs(rr, ecto)
    in_run = {i + j for i, k in runs for j in range(k)}
    for i in ecto:
        if i not in in_run and i + 1 not in in_run:
            rr[i] = rr[i + 1] = (rr[i] + rr[i + 1]) / 2
    for i, k in runs:
        rr[i:i + k] = rr[i:i + k].mean()
    early = {i for i in ecto if i not in in_run} | {i + j for i, k in runs for j in range(k - 1)}
    peaks = np.concatenate([[0], np.cumsum(rr)]).round().astype(int)
    # Erkennung im ersten Durchgang (der iterative Modus meldet nur die Reste der letzten Runde),
    # Korrektur iterativ
    art, _ = nk.signal_fixpeaks(peaks, sampling_rate=1000, iterative=False, method="Kubios")
    _, clean = nk.signal_fixpeaks(peaks, sampling_rate=1000, iterative=True, method="Kubios")
    to_rr = lambda idx: sorted({src[int(i) - 1] for i in idx if 1 <= int(i) <= len(rr)})
    res = {k: to_rr(art.get(k, [])) for k in ("missed", "extra")}
    res["missed"] = sorted({*res["missed"], *lost})
    # Als Extraschlag zählt nur das feste Muster (zu früh, danach Pause). Was die Kubios-Methode
    # zusätzlich als "ectopic" oder "longshort" markiert, wird geglättet und als ungewöhnlicher
    # Abstand gemeldet (am Aufnahmerand oft nur Randeffekte).
    res["ectopic"] = sorted({src[i] for i in early})
    odd = set(to_rr(art.get("longshort", []))) | set(to_rr(art.get("ectopic", [])))
    near = {j for i in res["missed"] + res["extra"] + res["ectopic"] for j in (i - 1, i, i + 1, i + 2)}
    res["longshort"] = sorted(i for i in odd if i not in near)
    return res, np.diff(clean).astype(float)


def contact_lost(rr_df):
    """Indizes der Schlaege, die der Gurt ohne Hautkontakt gemeldet hat (contact_supported=1, contact_detected=0)."""
    if "contact_supported" not in rr_df.columns or "contact_detected" not in rr_df.columns:
        return []
    m = (rr_df.contact_supported.to_numpy(float) == 1) & (rr_df.contact_detected.to_numpy(float) == 0)
    return [int(i) for i in np.nonzero(m)[0]]


def checked_rr(rr_df):
    """RR-Folge pruefen: Schlaege ohne Hautkontakt wie Messfehler behandeln (Wert linear aus den Nachbarn mit
    Kontakt), danach artifact_check. art["contact"] = Indizes ohne Kontakt."""
    rr = rr_df["rr_ms"].to_numpy(float).copy()
    lost = contact_lost(rr_df)
    good = np.setdiff1d(np.arange(len(rr)), lost)
    if lost and len(good) >= 2:
        rr[lost] = np.interp(lost, good, rr[good])
    art, rr_clean = artifact_check(rr)
    art["contact"] = lost
    return art, rr_clean


def rr_gap_count(rr_df, meta, idx):
    """RR-Luecken ohne Verbindungsabbruch: fehlen Herzschlag-Meldungen, laeuft die Ankunftszeit (arrival_ms) der
    Summe der RR-Abstaende (t_ms) dauerhaft davon. Stufe = gleitender Median der Differenz der RR_GAP_WIN Schlaege
    danach minus der RR_GAP_WIN davor. Ein Ereignis sind mindestens RR_GAP_RUN aufeinanderfolgende Stufen ueber
    0,6 x Median-RR (Stelle: Mitte), nicht in der Naehe einer Neuverbindung (+-RR_GAP_WIN Schlaege), nur im Fenster
    idx. Nicht beurteilbar (nan): ohne arrival_ms, bei Rueckstau (mehr als 3 Schlaege mit gleicher Ankunftszeit) oder
    wenn die Differenz ebenso stark faellt (Uhr stand still, App im Hintergrund) - verlorene Meldungen heben sie nur an."""
    if "arrival_ms" not in rr_df.columns or len(rr_df) < 3:
        return np.nan
    a = rr_df.arrival_ms.to_numpy(float)
    d = a - rr_df.t_ms.to_numpy(float)
    if not np.all(np.isfinite(d)):
        return np.nan
    n, w = len(d), RR_GAP_WIN
    i = 0
    while i < n:
        j = i
        while j + 1 < n and a[j + 1] == a[i]:
            j += 1
        if j - i + 1 > 3:
            return np.nan
        i = j + 1
    thr = RR_GAP_FACTOR * float(np.median(rr_df.rr_ms.to_numpy(float)))
    step = [float(np.median(d[k:k + w]) - np.median(d[k - w:k])) for k in range(w, n - w)]
    def runs(sign):
        out, cur = [], []
        for m, v in enumerate(step):
            if sign * v > thr:
                cur.append(m + w)
            else:
                if len(cur) >= RR_GAP_RUN:
                    out.append(cur)
                cur = []
        if len(cur) >= RR_GAP_RUN:
            out.append(cur)
        return out
    if runs(-1):
        return np.nan
    rec = [int(m) for x in (meta.get("warnings") or []) for m in re.findall(r"ab RR-Index (\d+)", str(x))]
    sel = set(int(k) for k in idx)
    pos = [(g[0] + g[-1]) // 2 for g in runs(1)]
    return int(sum(1 for p in pos if p in sel and all(abs(p - r) > w for r in rec)))


GAP_RR_MS = 2500.0          # ms; ein roher RR-Abstand darueber ist eine Signalluecke (Gurt hat Schlaege nicht gemeldet)


def long_rr_idx(rr_df, idx=None):
    """Indizes der Roh-RR ueber GAP_RR_MS (optional nur im Fenster idx)."""
    rr = rr_df.rr_ms.to_numpy(float)
    idx = range(len(rr)) if idx is None else idx
    return [int(i) for i in idx if rr[int(i)] > GAP_RR_MS]


def gap_spans(rr_df):
    """Zeitspannen der Signalluecken in s auf der Roh-Zeitachse t_ms."""
    t, rr = rr_df.t_ms.to_numpy(float), rr_df.rr_ms.to_numpy(float)
    return [((t[i] - rr[i]) / 1000.0, t[i] / 1000.0) for i in long_rr_idx(rr_df)]


def gap_mask(rr_df, rr_clean, tol=0.1):
    """Schlaege der bereinigten Folge (eigene Zeitachse), die mehr als tol s in eine Signalluecke hineinreichen.
    Die Kubios-Korrektur verteilt einen langen Abstand auf erfundene Schlaege; diese zaehlen nicht als Puls."""
    rc = np.asarray(rr_clean, float)
    mask = np.zeros(len(rc), bool)
    spans = gap_spans(rr_df)
    if not spans:
        return mask
    e = np.cumsum(rc) / 1000.0
    s0 = e - rc / 1000.0
    for a, b in spans:
        mask |= (e > a + tol) & (s0 < b - tol)
    return mask


def quality(rr_df, meta, art, idx, extra_idx=None):
    """Datenqualitaet im Auswertefenster (idx: Indizes der Roh-RR im Fenster). rr_luecken = Spruenge der
    Ankunftszeit (rr_gap_count) plus Signalluecken (roher Abstand ueber GAP_RR_MS) im Fenster und in extra_idx
    (Stehphase des Stehtests); qualitaet_unsicher bezieht sich nur auf das Fenster."""
    flagged = set(art["ectopic"]) | set(art["missed"]) | set(art["extra"]) | set(art["longshort"]) | set(art.get("contact", []))
    idx = [int(i) for i in idx]
    pct = 100.0 * sum(1 for i in idx if i in flagged) / len(idx) if idx else np.nan
    g0, n_win = rr_gap_count(rr_df, meta, idx), len(long_rr_idx(rr_df, idx))
    n_long = len(long_rr_idx(rr_df, sorted(set(idx) | set(int(i) for i in extra_idx)))) if extra_idx is not None else n_win
    gaps = g0 + n_long if not np.isnan(g0) else (n_long if n_long else np.nan)
    lost = sum(1 for i in idx if i in set(art.get("contact", [])))
    unsure = int((not np.isnan(pct) and pct > QUAL_MAX_PCT) or (not np.isnan(g0) and g0 > 0) or n_win > 0)
    win_gaps = (0 if np.isnan(g0) else g0) + n_win
    return dict(korrigiert_anteil_pct=pct, rr_luecken=gaps, kontaktverlust=lost, qualitaet_unsicher=unsure,
                luecken_fenster=win_gaps)


def stand_idx(rr_df, stand_at, stand_s=600.0):
    """Roh-RR der Stehphase (fuer rr_luecken)."""
    t, rr = rr_df.t_ms.to_numpy(float) / 1000.0, rr_df.rr_ms.to_numpy(float) / 1000.0
    return [int(i) for i in np.nonzero((t > stand_at) & (t - rr < stand_at + stand_s))[0]]


def quality_msg(q):
    """Ein Satz zur Messqualitaet, wenn sie unsicher ist (sonst None)."""
    if not q["qualitaet_unsicher"]:
        return None
    parts = []
    if q["korrigiert_anteil_pct"] > QUAL_MAX_PCT:
        parts.append(f"{fmt(q['korrigiert_anteil_pct'], 1)} % der Schläge korrigiert")
    if q["rr_luecken"] and q["rr_luecken"] > 0 and q.get("luecken_fenster", 1) != 0:
        n = int(q["rr_luecken"])
        parts.append(f"{n} {'Lücke' if n == 1 else 'Lücken'} im Pulssignal ohne Verbindungsabbruch")
    return ("Messqualität eingeschränkt: " + " und ".join(parts)
            + ". Die Werte sind nur vorsichtig mit anderen Messungen vergleichbar.")


DETREND_LAMBDA = 500


def smoothness_priors_trend(z, lam=DETREND_LAMBDA):
    """Trend nach Tarvainen et al. 2002: (I + lam^2 D2'D2) trend = z, D2 = zweite Differenz (fuenfbandig)."""
    z = np.asarray(z, float)
    n = len(z)
    if n < 3:
        return z.copy()
    a0, a1, a2 = np.zeros(n), np.zeros(n - 1), np.zeros(n - 2)
    a0[:-2] += 1; a0[1:-1] += 4; a0[2:] += 1
    a1[:-1] += -2; a1[1:] += -2
    a2 += 1
    l2 = lam * lam
    ab = np.zeros((3, n))
    ab[0, 2:] = l2 * a2
    ab[1, 1:] = l2 * a1
    ab[2] = 1 + l2 * a0
    return solveh_banded(ab, z)


def detrend_rr(rr, fs=4.0, lam=DETREND_LAMBDA):
    """Trendbereinigung wie Kubios: Trend der 4-Hz-Kurve (Smoothness Priors, lam = 500, etwa 0,035 Hz)
    an den Schlagzeiten abziehen, Mittelwert erhalten. Gleich zu detrendRr() in hrv.js."""
    rr = np.asarray(rr, float)
    t = np.cumsum(rr) / 1000.0
    ti = np.arange(t[0], t[-1], 1 / fs)
    if len(ti) < 3 or rr.max() == rr.min():
        return rr.copy()
    trend = smoothness_priors_trend(CubicSpline(t, rr, bc_type="natural")(ti), lam)
    tb = np.interp(t, ti, trend)
    return rr - tb + tb.mean()


def time_domain(rr):
    d = np.diff(rr)
    rmssd = float(np.sqrt(np.mean(d ** 2)))
    sdnn = float(rr.std(ddof=1))
    sd1 = float(np.sqrt(0.5) * np.std(d, ddof=1))
    sd2 = float(np.sqrt(max(2 * sdnn ** 2 - sd1 ** 2, 0)))
    return dict(mean_rr=float(rr.mean()), puls=60000 / rr.mean(), rmssd=rmssd,
                ln_rmssd=float(np.log(rmssd)) if rmssd > 0 else np.nan,
                sdnn=sdnn, pnn50=float(np.mean(np.abs(d) > 50) * 100), sd1=sd1, sd2=sd2, sd_ratio=sd1 / sd2 if sd2 > 0 else np.nan)


def spectrum(rr, fs=4.0, rr_time=None):
    """Welch-Spektrum. Die RR-Folge wird wie bei Kubios mit einem kubischen Spline auf 4 Hz gebracht
    (natürliche Randbedingung); lineare Interpolation dämpft HF je nach Puls um 20-60 %.
    rr_time: Abstaende fuer die Zeitachse (die ungefilterten), wenn rr trendbereinigt ist."""
    t = np.cumsum(rr if rr_time is None else rr_time) / 1000.0
    ti = np.arange(t[0], t[-1], 1 / fs)
    ri = CubicSpline(t, rr, bc_type="natural")(ti)
    nper = min(512, len(ri))
    f, p = welch(detrend(ri), fs=fs, nperseg=nper, noverlap=nper * 3 // 4)
    df = f[1] - f[0]
    band = lambda lo, hi: float(p[(f >= lo) & (f < hi)].sum() * df)
    vlf, lf, hf = band(0.0033, 0.04), band(0.04, 0.15), band(0.15, 0.40)
    pk = lambda lo, hi: float(f[(f >= lo) & (f < hi)][np.argmax(p[(f >= lo) & (f < hi)])])
    # wie deutlich der LF-Gipfel herausragt: hoechster Wert im LF-Band / Median des Bands
    m_lf = (f >= 0.04) & (f < 0.15)
    lf_rel = float(p[m_lf].max() / np.median(p[m_lf])) if m_lf.any() else np.nan
    return dict(vlf=vlf, lf=lf, hf=hf, tp=vlf + lf + hf, lf_hf=lf / hf if hf > 0 else np.nan,
                lfnu=100 * lf / (lf + hf), hfnu=100 * hf / (lf + hf),
                lf_peak=pk(0.04, 0.15) * 60, hf_peak=pk(0.15, 0.40) * 60,
                rr_peak_min=pk(0.04, 0.40) * 60, lf_peak_rel=lf_rel), (f, p)


def gate_slow_breath(fd, breath):
    """Gemessene Atmung unter SLOW_BREATH: LF/HF und n.u.-Anteile werden nicht ausgegeben."""
    fd = dict(fd)
    fd["atmung_langsam"] = int(not np.isnan(breath) and breath < SLOW_BREATH)
    if fd["atmung_langsam"]:
        fd["lf_hf"] = fd["lfnu"] = fd["hfnu"] = np.nan
    return fd


def freq_gate(fd, win_s, korr_pct):
    """Frequenzwerte nur bei ausreichender Fensterlaenge (FREQ_MIN_S); sonst NaN. unsicher = 1, wenn das Fenster
    kuerzer als 5 min ist oder mehr als FREQ_MAX_PCT % der Schlaege korrigiert wurden."""
    fd = dict(fd)
    if win_s < FREQ_MIN_S["vlf"]:
        fd["vlf"] = fd["tp"] = np.nan
    if win_s < FREQ_MIN_S["lf"]:
        for k in ("lf", "lf_hf", "lfnu", "hfnu", "lf_peak", "lf_peak_rel", "rr_peak_min"):
            fd[k] = np.nan
    if win_s < FREQ_MIN_S["hf"]:
        fd["hf"] = fd["hf_peak"] = np.nan
    fd["unsicher"] = int(win_s < FREQ_MIN_S["vlf"] or (not np.isnan(korr_pct) and korr_pct > FREQ_MAX_PCT))
    return fd


def freq_msg(win_s, korr_pct, planned=0.0, dur=0.0):
    """Hinweise zu kurzen Messungen und vielen Korrekturen fuer die Frequenzwerte (Liste von Saetzen)."""
    out = []
    if win_s < FREQ_MIN_S["vlf"]:
        head = (f"Kurze Messung: nur etwa {fmt(win_s / 60, 1)} Minuten auswertbar"
                + (f" (geplant waren {planned / 60:.0f})" if planned and dur < planned - 10 else "")
                + ". Puls und RMSSD sind ab 1–2 Minuten verlässlich; ")
        if win_s >= FREQ_MIN_S["lf"]:
            tail = ("LF, LF/HF und Stressindex brauchen eher die vollen 5 Minuten und sind hier nur eingeschränkt "
                    "vergleichbar; VLF fehlt (erst ab 5 Minuten).")
        elif win_s >= FREQ_MIN_S["hf"]:
            tail = "LF und LF/HF fehlen (erst ab 2 Minuten); HF und Stressindex sind nur eingeschränkt vergleichbar."
        else:
            tail = "LF, HF und LF/HF fehlen (HF erst ab 1 Minute, LF ab 2 Minuten)."
        out.append(head + tail)
    if not np.isnan(korr_pct) and korr_pct > FREQ_MAX_PCT:
        out.append(f"HF und LF/HF sind unsicher: Bei {fmt(korr_pct, 1)} % korrigierten Schlägen verschieben "
                   "Extraschläge und Korrekturen Leistung von HF nach LF.")
    return out


def baevsky(rr):
    """Stressindex nach Baevsky: AMo / (2 * Mo * MxDMn), Histogramm mit 50-ms-Klassen. Bei weniger als zwei
    Schlaegen oder ganz gleichmaessiger Folge (MxDMn = 0) nicht bestimmbar (NaN statt unendlich)."""
    rr = np.asarray(rr, float)
    if len(rr) < 2 or rr.max() == rr.min():
        return dict(si=np.nan, si_sqrt=np.nan, amo=np.nan, mo=np.nan, mxdmn=0.0 if len(rr) else np.nan)
    edges = np.arange(np.floor(rr.min() / 50) * 50, rr.max() + 50.0001, 50)
    cnt, e = np.histogram(rr, bins=edges)
    k = int(np.argmax(cnt))
    mo = (e[k] + e[k + 1]) / 2 / 1000.0
    amo = cnt[k] / len(rr) * 100
    mxdmn = (rr.max() - rr.min()) / 1000.0
    si = amo / (2 * mo * mxdmn)
    return dict(si=float(si), si_sqrt=float(np.sqrt(si)), amo=float(amo), mo=float(mo * 1000), mxdmn=float(mxdmn * 1000))


def pns_sns(td, si_sqrt):
    z = lambda v, ref: (v - ref[0]) / ref[1]
    sd1n = td["sd1"] / td["mean_rr"] * 1000
    sd2n = td["sd2"] / td["mean_rr"] * 1000
    pns = np.mean([z(td["mean_rr"], PNS_REF["mean_rr"]), z(td["rmssd"], PNS_REF["rmssd"]), z(sd1n, PNS_REF["sd1n"])])
    sns = np.mean([z(td["puls"], SNS_REF["mean_hr"]), z(si_sqrt, SNS_REF["si_sqrt"]), z(sd2n, SNS_REF["sd2n"])])
    return float(pns), float(sns)


def dfa_alpha1(rr, nmin=4, nmax=16):
    y = np.cumsum(rr - rr.mean())
    ns, fs = [], []
    for n in range(nmin, nmax + 1):
        nb = len(y) // n
        if nb < 4:
            continue
        res = []
        for b in range(nb):
            seg = y[b * n:(b + 1) * n]
            x = np.arange(n)
            c = np.polyfit(x, seg, 1)
            res.append(np.mean((seg - np.polyval(c, x)) ** 2))
        ns.append(n)
        fs.append(np.sqrt(np.mean(res)))
    return float(np.polyfit(np.log(ns), np.log(fs), 1)[0])


def deceleration_capacity(rr):
    """Phase-rectified signal averaging (Bauer et al. 2006), T=1, s=2."""
    anchors = [i for i in range(2, len(rr) - 1) if rr[i] > rr[i - 1] and rr[i] / rr[i - 1] < 1.05]
    if len(anchors) < 20:
        return np.nan
    X = np.array([[rr[i + k] for k in (-2, -1, 0, 1)] for i in anchors]).mean(axis=0)
    return float((X[2] + X[3] - X[1] - X[0]) / 4)


def hr_trend(rr_ms):
    rr_ms = np.asarray(rr_ms, float)
    t = np.cumsum(rr_ms) / 60000.0
    hr = 60000 / rr_ms
    return float(np.polyfit(t, hr, 1)[0])          # Schlaege/min pro Minute


def analysis_window(meta, rr_df, rr_clean, stand_at=None):
    """Auswertefenster: nach der Einschwingphase (settle_seconds) und, beim Stehtest, bis 5 s vor
    dem Aufstehen. Gibt (Beginn s, Ende s, bereinigte RR im Fenster, Roh-RR-Tabelle im Fenster) zurueck."""
    settle = float(meta.get("settle_seconds") or 0)
    end = (stand_at - 5) if stand_at is not None else np.inf
    t_clean = np.cumsum(rr_clean) / 1000
    seg = rr_clean[(t_clean > settle) & (t_clean < end)]
    t_raw = rr_df.t_ms.to_numpy() / 1000
    raw_df = rr_df[(t_raw > settle) & (t_raw < end)]
    return settle, end, seg, raw_df


# ================================================================= EKG
ECG_MIN_SEG_S = 2.0     # kuerzere lueckenlose EKG-Abschnitte werden nicht ausgewertet
ECG_GAP_MAX_FRAC = 0.2  # fehlt mehr als dieser Anteil des Fensters, sind Atmung und Puls-Hub nicht bestimmbar


def ecg_slots(ecg, fs_nominal):
    """Platz jedes EKG-Werts auf dem Abtastraster aus time_s (Abtastrate der Datei). Die App schreibt bei
    Paketverlusten nur die empfangenen Werte, time_s springt dann. Ohne time_s oder bei nicht steigender Zeit:
    fortlaufend (keine Luecken bekannt)."""
    n = len(ecg)
    if "time_s" not in ecg.columns or n < 2:
        return np.arange(n)
    k = np.rint(ecg["time_s"].to_numpy(float) * fs_nominal)
    if not np.all(np.isfinite(k)) or np.any(np.diff(k) <= 0):
        return np.arange(n)
    return (k - k[0]).astype(np.int64)


def ecg_window(ecg, slots, settle, end, fs):
    """EKG-Werte im Auswertefenster [settle, end) s auf der Zeitachse Platz/fs. Gibt (Werte, Plaetze relativ
    zum Fensterbeginn, Fensterbeginn in s) zurueck."""
    k0 = int(settle * fs)
    m = slots >= k0
    if np.isfinite(end):
        m &= slots < int(end * fs)
    return ecg["ecg_uV"].to_numpy(float)[m], slots[m] - k0, k0 / fs


def ecg_analysis(ecg, fs, pos=None):
    """ecg: Tabelle mit ecg_uV (oder Werte-Array); pos: Platz jedes Werts auf dem Abtastraster (Luecken
    = Spruenge). Gefiltert und R-Zacken gesucht wird nur in lueckenlosen Abschnitten ab 2 s; Abstaende,
    Mittelschlag und Atmung nutzen keine Werte ueber eine Luecke hinweg."""
    x = ecg["ecg_uV"].to_numpy(float) if hasattr(ecg, "columns") else np.asarray(ecg, float)
    pos = np.arange(len(x)) if pos is None else np.asarray(pos, np.int64)
    L = int(pos[-1]) + 1
    br = np.r_[0, np.nonzero(np.diff(pos) > 1)[0] + 1, len(pos)]
    gaps = np.diff(pos)[np.diff(pos) > 1] - 1
    segs = [(int(pos[a]), int(pos[b - 1]) + 1, a) for a, b in zip(br[:-1], br[1:]) if b - a >= int(ECG_MIN_SEG_S * fs)]
    cl = np.full(L, np.nan)
    xm = np.full(L, np.nan)
    rp, sid = [], []
    for si, (s0, s1, a) in enumerate(segs):
        xs = x[a:a + (s1 - s0)]
        c = nk.ecg_clean(xs, sampling_rate=fs, method="neurokit")
        cl[s0:s1] = c
        _, info = nk.ecg_peaks(c, sampling_rate=fs, method="neurokit", correct_artifacts=False)
        pk = np.asarray(info["ECG_R_Peaks"], dtype=np.int64)
        rp += list(pk + s0)
        sid += [si] * len(pk)
        # Morphologie mit diagnostischer Filterung (0,05 Hz Hochpass, 35 Hz Tiefpass, phasenfrei)
        b, a_ = butter(1, 0.05 / (fs / 2), "high")
        m = filtfilt(b, a_, xs)
        b, a_ = butter(2, 35 / (fs / 2), "low")
        xm[s0:s1] = filtfilt(b, a_, m)
    rp, sid = np.asarray(rp, dtype=np.int64), np.asarray(sid)
    same = sid[1:] == sid[:-1]            # Abstand zweier R-Zacken ohne Luecke dazwischen
    out = dict(n_beats=len(rp), clean=cl, rpeaks=rp, gap_n=int(len(gaps)), gap_s=float(gaps.sum() / fs),
               gap_frac=float(1 - sum(s1 - s0 for s0, s1, _ in segs) / L),
               segs_s=[(s0 / fs, (s1 - 1) / fs) for s0, s1, _ in segs])

    win = np.arange(int(-0.35 * fs), int(0.75 * fs))
    tw = win / fs * 1000
    beats = []
    for p in rp:
        if p + win[0] < 0 or p + win[-1] >= len(xm):
            continue
        seg = xm[p + win]
        if np.isnan(seg).any():
            continue
        beats.append(seg - np.median(seg[(tw > -90) & (tw < -50)]))
    if len(beats) < 10:
        raise ValueError("Zu wenige auswertbare Schläge im EKG")
    B = np.array(beats)
    mb = np.median(B, axis=0)
    # Rauschen: TP-Strecke vor der P-Welle, falls der Puls langsam genug ist; sonst Standardfehler
    rr_med = float(np.median(np.diff(rp)[same]) / fs * 1000)
    if rr_med > 650:
        a0 = -(rr_med - 470)
        tp = (tw > max(a0, tw[0])) & (tw < max(a0, tw[0]) + 70)
        noise = max(float(np.std(mb[tp])), 3.0)
    else:
        noise = max(float(np.median(B[:, (tw > -90) & (tw < -50)].std(axis=0)) / np.sqrt(len(B)) * 1.25), 3.0)
    pr = (tw > -260) & (tw < -70)
    p_amp = float(mb[pr].max())
    # QRS-Beginn/-Ende ueber die Steigung (5 % der steilsten Flanke), zwischen zwei Abtastpunkten gemittelt
    d = np.abs(np.gradient(mb))
    r0 = int(np.argmin(np.abs(tw)))
    dmax = d[r0 - 6:r0 + 6].max()
    thr = 0.05 * dmax
    j = r0 - 6 + int(np.argmax(d[r0 - 6:r0]))
    while j > 0 and d[j] >= thr:
        j -= 1
    qrs_on = (tw[j] + tw[j + 1]) / 2
    s_idx = r0 + int(np.argmin(mb[r0:r0 + int(0.08 * fs)]))
    k = s_idx + 1
    while k < len(mb) - 2 and not (d[k] < thr and d[k + 1] < thr):
        k += 1
    qrs_off = (tw[k - 1] + tw[k]) / 2
    out.update(median_t=tw, median=mb, p_amp=p_amp, p_ms=float(tw[pr][np.argmax(mb[pr])]),
               p_visible=bool(p_amp > 4 * noise and p_amp > 15), p_snr=p_amp / noise, r_amp=float(mb[r0]),
               qrs_on=float(qrs_on), qrs_off=float(qrs_off), qrs_ms=float(qrs_off - qrs_on))
    q = (tw > -60) & (tw < 100)
    out["template"] = mb[q]
    out["qwin"] = win[q]
    out["xm"] = xm

    # Anfangsdrift (Gurt noch nicht eingeschwungen): Grundlinie (gleitender Median 0,6 s) der
    # ersten 5 s weicht deutlich von der späteren Grundlinie ab
    base = pd.Series(x).rolling(int(0.6 * fs), center=True, min_periods=1).median().to_numpy()
    later = base[int(10 * fs):]
    if len(later) > fs * 20:
        dev = float(np.max(np.abs(base[: int(5 * fs)] - np.median(later))))
        spread = float(np.subtract(*np.percentile(later, [75, 25])))
        out["start_drift"] = bool(dev > max(500.0, 6 * spread))
    else:
        out["start_drift"] = False

    # Atmung aus dem EKG (R-S-Amplitude schwankt mit der Brustbewegung); ueber Luecken linear ueberbrueckt
    s_amp = np.array([cl[p:p + int(0.06 * fs)].min() for p in rp])
    edr = cl[rp] - s_amp
    tE = rp / fs
    ok = np.isfinite(edr)
    tg = np.arange(tE[1], tE[-1], 0.25)
    eg = np.interp(tg, tE[ok], edr[ok])
    rre = np.diff(rp)[same] / fs * 1000
    hr_g = np.interp(tg, tE[1:][same], 60000 / rre)
    rg = np.interp(tg, tE[1:][same], rre)
    covered = np.zeros(len(tg), bool)     # Rasterpunkte in ausgewerteten, lueckenlosen Abschnitten
    for s0, s1, _ in segs:
        covered |= (tg >= s0 / fs) & (tg <= (s1 - 1) / fs)
    nper = min(512, len(eg))
    fe, pe = welch(detrend(eg), fs=4, nperseg=nper, noverlap=nper * 3 // 4)
    m = (fe >= BREATH_BAND[0]) & (fe <= BREATH_BAND[1])
    k = np.argmax(pe[m])
    prominence = pe[m][k] / np.median(pe[m])
    breath = float(fe[m][k] * 60)
    cper = min(256, len(eg))
    fc, C = coherence(detrend(rg), detrend(eg), fs=4, nperseg=cper)
    coh_nseg = (len(eg) - cper // 2) // (cper - cper // 2) if cper > 1 else 0
    # mit < COH_MIN_SEG Segmenten ist die Kohaerenz entartet (ein Segment: immer 1), siehe doku/AUDIT.md
    coh = float(C[np.argmin(abs(fc - breath / 60))]) if coh_nseg >= COH_MIN_SEG else np.nan
    # einzelne Atemzuege
    b, a = butter(2, [BREATH_FILTER[0] / 2, BREATH_FILTER[1] / 2], "band")
    ef = filtfilt(b, a, eg - eg.mean())
    pk, _ = find_peaks(ef, distance=int(4 * 1.5), prominence=0.3 * np.std(ef))
    rsa, rates = [], []
    for i in range(len(pk) - 1):
        seg = hr_g[pk[i]:pk[i + 1]]
        dur = (pk[i + 1] - pk[i]) / 4
        if 1.5 <= dur <= BREATH_MAX_S and len(seg) > 3 and covered[pk[i]:pk[i + 1] + 1].all():
            rsa.append(seg.max() - seg.min())
            rates.append(60 / dur)
    valid = prominence >= 5 and out["gap_frac"] <= ECG_GAP_MAX_FRAC
    out.update(breath_min=breath if valid else np.nan, breath_prom=float(prominence), breath_coh=coh, breath_coh_nseg=int(coh_nseg),
               breath_cv=float(np.std(rates) / np.mean(rates) * 100) if valid and len(rates) > 5 else np.nan,
               rsa_bpm=float(np.median(rsa)) if valid and len(rsa) > 5 else np.nan,
               n_breaths=len(rates), edr_t=tg, edr=ef, hr_g=hr_g, breath_peaks=pk)
    return out


# ================================================================= Auffaellige RR-Abstaende im EKG nachsehen
# Entspricht docs/analysis/beatcheck.js. Der Gurt ueberspringt manche Extraschlaege und meldet nur einen etwa doppelt langen Abstand;
# aus den RR-Abstaenden allein sieht das wie ein verpasster Schlag aus. Die RR-Korrektur (checked_rr) bleibt davon unberuehrt.
BEAT = dict(early=0.8, early_wide=0.92, tol=0.08, min_slope=0.25, min_amp=0.3, min_dist=0.2, form=0.9, wide=1.25, very_wide=1.4,
            noise=0.12, max_amp=2.5, wander=1.5, small=0.2, ctx=8, fit=0.7)
ANCHOR, MAP_MAX = 120, 2000
FORM = {"kammer": "eher Kammer (breiter als normal)", "vorhof": "eher Vorhof (Form wie normal)", "unklar": "Form unklar",
        None: "ohne EKG nicht bestätigt"}


class EcgBeats:
    """Schlaege im ganzen EKG (nur lueckenlose Abschnitte) mit normalem Vergleichsschlag (ecgBeats)."""

    def __init__(self, x, pos, fs):
        self.fs, self.n, self.ok = fs, int(pos[-1]) + 1, False
        self.xm, self.slope, self.low = (np.full(self.n, np.nan) for _ in range(3))
        br = np.r_[0, np.nonzero(np.diff(pos) > 1)[0] + 1, len(pos)]
        rp = []
        for a, b in zip(br[:-1], br[1:]):
            if b - a < ECG_MIN_SEG_S * fs:
                continue
            xs, s0 = x[a:b], int(pos[a])
            c = nk.ecg_clean(xs, sampling_rate=fs, method="neurokit")
            _, info = nk.ecg_peaks(c, sampling_rate=fs, method="neurokit", correct_artifacts=False)
            rp += [int(p) + s0 for p in info["ECG_R_Peaks"]]
            y = sosfiltfilt(butter(2, 35 / (fs / 2), "low", output="sos"),
                            sosfiltfilt(butter(1, 0.5 / (fs / 2), "high", output="sos"), xs))
            self.xm[s0:s0 + len(xs)] = y
            self.slope[s0:s0 + len(xs)] = uniform_filter1d(np.abs(np.gradient(y)), self.r(0.06), mode="nearest")
            self.low[s0:s0 + len(xs)] = sosfiltfilt(butter(2, 0.7 / (fs / 2), "low", output="sos"), xs)
        self.rp = np.array(rp, dtype=np.int64)
        if len(rp) < 10:
            return
        self.w = np.arange(-self.r(0.08), self.r(0.12) + 1)
        segs = [self.xm[p + self.w] for p in rp if p + self.w[0] >= 0 and p + self.w[-1] < self.n]
        segs = [s for s in segs if not np.isnan(s).any()]
        if len(segs) < 10:
            return
        self.tpl = np.median(segs, axis=0)
        med = lambda f: float(np.nanmedian([f(p) for p in rp]))
        self.amp, self.slope_ref, self.width = med(self.amp_at), med(self.slope_at), med(self.width_at)
        self.ok = self.amp > 0 and self.slope_ref > 0 and self.width > 0

    def r(self, s):
        return int(np.rint(s * self.fs))

    def amp_at(self, p):
        s = self.xm[max(0, p - self.r(0.08)):p + self.r(0.12)]
        return float(s.max() - s.min())

    def slope_at(self, p):
        return float(self.slope[max(0, p - self.r(0.06)):p + self.r(0.08)].max())

    def width_at(self, p):
        thr, m, a, b = 0.2 * self.slope_at(p), self.r(0.2), p, p
        while a > 0 and p - a < m and self.slope[a - 1] > thr:
            a -= 1
        while b < self.n - 1 and b - p < m and self.slope[b + 1] > thr:
            b += 1
        return (b - a + 1) / self.fs

    def form(self, p):
        """(Aehnlichkeit mit dem normalen Schlag, relative Breite, Einordnung)"""
        corr = -1.0
        for d in range(-2, 3):
            k = p + d + self.w
            if k[0] >= 0 and k[-1] < self.n and not np.isnan(self.xm[k]).any():
                corr = max(corr, float(np.corrcoef(self.xm[k], self.tpl)[0, 1]))
        wide, same = self.width_at(p) / self.width, corr >= BEAT["form"]
        kind = ("kammer" if wide >= (BEAT["very_wide"] if same else BEAT["wide"])
                else "vorhof" if same and wide < BEAT["wide"] else "unklar")
        return corr, wide, kind

    def qrs_in(self, a, b):
        """R-Zacken in [a, b] und steile Ausschlaege, die der Mindestabstand von 0,3 s verschluckt hat"""
        out = [int(p) for p in self.rp if a <= p <= b]
        thr, m = BEAT["min_slope"] * self.slope_ref, self.r(0.15)
        i, last = max(1, int(np.ceil(a))), min(self.n - 2, b)
        while i <= last:
            if not self.slope[i] > thr:
                i += 1
                continue
            e = i
            while e + 1 < self.n and self.slope[e + 1] > thr:
                e += 1
            p = i + int(np.argmax(self.xm[i:e + 1]))
            if a <= p <= b and self.amp_at(p) >= BEAT["min_amp"] * self.amp and not any(abs(q - p) < m for q in out):
                out.append(p)
            i = e + 1
        return sorted(out)

    def usable(self, a, b):
        """EKG in [a, b] brauchbar? Luecke, Unruhe, uebergrosse Ausschlaege und Spruenge der Nulllinie sprechen dagegen"""
        a, b = int(np.rint(a)), int(np.rint(b))
        if a < 0 or b >= self.n or np.isnan(self.xm[a:b + 1]).any():
            return False
        q = self.qrs_in(a, b)
        if any(self.amp_at(p) > BEAT["max_amp"] * self.amp for p in q) or any(np.diff(q) < BEAT["min_dist"] * self.fs):
            return False
        lo = self.low[a:b + 1]
        if lo.max() - lo.min() > BEAT["wander"] * self.amp:
            return False
        k = np.arange(a, b + 1)
        rest = np.ones(len(k), bool)
        for p in q:
            rest &= np.abs(k - p) >= self.r(0.12)
        return bool(rest.any() and self.slope[k[rest]].mean() <= BEAT["noise"] * self.slope_ref)


def _dist(rt, x):
    """Abstand jedes x zur naechsten R-Zacke (rt aufsteigend)"""
    j = np.searchsorted(rt, x)
    return np.minimum(np.where(j < len(rt), np.abs(rt[np.minimum(j, len(rt) - 1)] - x), np.inf),
                      np.where(j > 0, np.abs(x - rt[np.maximum(j - 1, 0)]), np.inf))


def estimate_rr_ecg_map(t, rt):
    """RR-Zeit (s) -> EKG-Zeit: t_ekg = scale * t + lag (estimateRrEcgMap in ecg.js)"""
    if len(rt) < 10:
        return 1.0, 0.0
    bt = t[(t > rt[0] - 6) & (t < rt[-1] + 6)]
    hits = lambda sc, lag: int(np.sum(_dist(rt, bt * sc + lag) < 0.03))
    n0 = hits(1.0, 0.0)
    best, best_n = (1.0, 0.0), n0
    for si in range(-10, 11):
        for k in range(-500, 501):
            n = hits(1 + si * 0.0005, k / 100)
            if n > best_n:
                best, best_n = (1 + si * 0.0005, k / 100), n
    return best if best_n >= max(10, 1.2 * n0, 0.5 * len(bt)) else (1.0, 0.0)


def _best_lag(rt, ts, lag0, reach):
    best = (lag0, 0.0, -np.inf)
    r = int(np.rint(reach * 100))
    for d in range(-r, r + 1):
        e = _dist(rt, ts + lag0 + d / 100) if len(ts) else np.zeros(0)
        h = e < 0.04
        score = float(h.sum() - 0.5 * np.sum(e[h] / 0.04) - abs(d) * 1e-4)
        if score > best[2] + 1e-9:
            best = (lag0 + d / 100, float(h.mean()) if len(ts) else 0.0, score)
    return best


def check_beats(rr_df, art, B, start=0):
    """Jeden auffaelligen Abstand im EKG nachsehen (checkBeats). B: EcgBeats oder None. Gibt extra (Liste mit RR-Index, Wert im EKG,
    Zeit, Abstand zum vorigen Schlag, Form), errors, unclear, pauses und disturbed (RR-Indizes) zurueck."""
    R, t = rr_df.rr_ms.to_numpy(float), rr_df.t_ms.to_numpy(float) / 1000
    n, contact = len(R), set(art.get("contact", []))
    kind = {int(i): k for k in ("longshort", "ectopic", "extra", "missed") for i in art[k] if i >= start}
    al = {int(i) for k in ("longshort", "ectopic", "extra", "missed") for i in art[k]} | contact
    res = dict(extra=[], errors=[], unclear=[], pauses=[], disturbed=[])

    def usual(i):
        c = [R[k] for k in range(max(0, i - 12), min(n - 1, i + 12) + 1) if k not in al and k - 1 not in al]
        return float(np.median(c if len(c) >= 4 else R))

    small = lambda i: kind[i] == "longshort" and abs(R[i] / usual(i) - 1) <= BEAT["small"]

    def unclear(i):
        if B is not None:
            res["disturbed"].append(i)
        if not small(i):
            res["unclear"].append(i)

    if B is None or not kind:
        for i in sorted(kind):
            unclear(i)
        return res
    fs, rt = B.fs, B.rp / B.fs
    a0 = (n - MAP_MAX) // 2 if n > 1.5 * MAP_MAX else 0
    scale, lag0 = estimate_rr_ecg_map(t[a0:a0 + MAP_MAX] if a0 else t, rt)
    beats = lambda a, b: np.array([t[k] * scale for k in range(max(0, a), min(n, b)) if k not in al and k + 1 not in al])
    N = max(1, int(np.ceil(n / ANCHOR)))
    lags, mid = [lag0] * N, min(N - 1, (n // 2) // ANCHOR)

    def track(j, frm):
        lag, fit, _ = _best_lag(rt, beats(int((j - 0.5) * ANCHOR), int((j + 1.5) * ANCHOR)), frm, 8)
        lags[j] = lag if fit >= BEAT["fit"] else frm

    track(mid, lag0)
    for j in range(mid + 1, N):
        track(j, lags[j - 1])
    for j in range(mid - 1, -1, -1):
        track(j, lags[j + 1])
    seen, tol = set(), BEAT["tol"] * fs
    for i in sorted(kind):
        ts, j, loc = beats(i - BEAT["ctx"], i + BEAT["ctx"] + 1), min(N - 1, i // ANCHOR), None
        for lg in dict.fromkeys((lags[j], lags[max(0, j - 1)], lags[min(N - 1, j + 1)])):
            r = _best_lag(rt, ts, lg, 0.15)
            if loc is None or r[2] > loc[2] + 0.5:
                loc = r
        if i in contact or loc[1] < BEAT["fit"]:
            unclear(i)
            continue
        e = (t[i] * scale + loc[0]) * fs
        b = e - R[i] / 1000 * scale * fs
        if not B.usable(max(0, b + (0.1 if kind[i] == "ectopic" else -0.3) * fs), min(e + 0.15 * fs, B.n - 1)):
            unclear(i)
            continue
        med, inside, before, found = usual(i) / 1000, B.qrs_in(b + tol, e + tol), B.qrs_in(b - tol, b + tol), 0
        for k, p in enumerate(inside):
            dt = (p - (inside[k - 1] if k else before[0] if before else b)) / fs
            corr, wide, form = B.form(p)
            if not (dt < BEAT["early"] * med or (form != "vorhof" and dt < BEAT["early_wide"] * med)):
                continue
            found += 1
            if p not in seen:
                seen.add(p)
                res["extra"].append(dict(i=i, sample=p, t=(p / fs - loc[0]) / scale, coupling_ms=1000 * dt, kind=form, form=FORM[form]))
        if found or small(i):
            continue
        hit = any(abs(p - e) <= tol for p in inside)
        if not hit or len(inside) > 1:
            res["errors"].append(i)
        elif kind[i] == "missed":
            res["pauses"].append(i)
    return res


def judge_beats(rr_df, ecg, meta, art, start=0, rr_ecto=None):
    """Zaehlung fuer das Ergebnis (judgeBeats). Ohne auswertbares EKG zaehlen nur die Muster rr_ecto als Extraschlag."""
    nom = float(meta.get("ecg_sampling_rate_hz") or ECG_FS_DEFAULT)
    fs = float(meta.get("ecg_sampling_rate_estimated_hz") or nom)
    any_ = any(i >= start for k in ("ectopic", "missed", "extra", "longshort") for i in art[k])
    B = None
    if any_ and ecg is not None and len(ecg) >= fs * 10:
        B = EcgBeats(ecg["ecg_uV"].to_numpy(float), ecg_slots(ecg, nom), fs)
        B = B if B.ok else None
    c = check_beats(rr_df, art, B, start)
    c["has_ecg"] = B is not None or (not any_ and ecg is not None and len(ecg) > 0)
    c["rows"] = sorted(c["extra"], key=lambda x: x["t"])
    for x in c["rows"]:
        x["ecg_s"] = x["sample"] / nom + (float(ecg["time_s"].iloc[0]) if "time_s" in ecg.columns else 0.0)
    if B is None:
        ok = {int(i) for i in (art["ectopic"] if rr_ecto is None else rr_ecto) if i >= start}
        c["rows"] = [dict(i=i, t=rr_df.t_ms.iloc[i] / 1000, kind=None, form=FORM[None], ecg_s=None) for i in sorted(ok)]
        c["unclear"] = [i for i in c["unclear"] if i not in ok]
    return c


def beat_msgs(J, tail=""):
    """Saetze zu Extraschlaegen, Fehlern und ungeklaerten Abstaenden (ectoText, restText)"""
    n, out = len(J["rows"]), []
    if not n:
        out.append("Kein typisches Extraschlag-Muster gefunden.")
    else:
        f = [f"{sum(x['kind'] == k for x in J['rows'])} {w}" for k, w in (("kammer", "eher Kammer"), ("vorhof", "eher Vorhof"), ("unklar", "unklar"))
             if any(x["kind"] == k for x in J["rows"])]
        out.append(("1 Extraschlag" if n == 1 else f"{n} Extraschläge") + " erkannt" + (", im EKG bestätigt" if J["has_ecg"] else "")
                   + f" und herausgerechnet{tail}."
                   + (f" Form: {', '.join(f)} (keine Diagnose)." if f else " Ohne EKG lässt sich die Form nicht ansehen."))
    if J["errors"]:
        out.append(f"{len(J['errors'])} Erkennungsfehler korrigiert (im EKG nachgesehen).")
    if J["pauses"]:
        k = len(J["pauses"])
        out.append(("1 längerer Abstand, in dem" if k == 1 else f"{k} längere Abstände, in denen") + " auch das EKG keinen Herzschlag zeigt.")
    if J["unclear"]:
        k = len(J["unclear"])
        out.append(("1 unklarer Abstand" if k == 1 else f"{k} unklare Abstände") + ", EKG ansehen. "
                   + ("Das EKG ist dort gestört" if J["has_ecg"] else "Dafür fehlt ein auswertbares EKG")
                   + ": Ob es Extraschläge oder Messfehler waren, lässt sich nicht sagen.")
    return out


# ================================================================= Stehtest
def read_markers(path):
    """markers.csv (t_ms auf der RR-Achse, label) aus dem Export, falls vorhanden; sonst None. t_ms wie in read_export
    umgerechnet, wenn doppelt gespeicherte Herzschlaege entfernt wurden."""
    mk = _markers_raw(path)
    if mk is None or "t_ms" not in mk.columns:
        return mk
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:
            n = [x for x in z.namelist() if os.path.basename(x) == "rr_raw.csv"]
            rr = pd.read_csv(io.BytesIO(z.read(n[0])), comment="#")
    else:
        rr = pd.read_csv(os.path.join(path, "rr_raw.csv"), comment="#")
    _, dropped, map_t, _ = drop_twins(rr)
    if dropped:
        t = pd.to_numeric(mk.t_ms, errors="coerce")
        mk = mk.assign(t_ms=[map_t(v) if np.isfinite(v) else v for v in t])
    return mk


def _markers_raw(path):
    try:
        if zipfile.is_zipfile(path):
            with zipfile.ZipFile(path) as z:
                n = [x for x in z.namelist() if os.path.basename(x) == "markers.csv"]
                return pd.read_csv(io.BytesIO(z.read(n[0]))) if n else None
        p = os.path.join(path, "markers.csv")
        return pd.read_csv(p) if os.path.exists(p) else None
    except (pd.errors.ParserError, pd.errors.EmptyDataError, UnicodeDecodeError):
        return None


def stand_time(meta, markers=None):
    """Aufstehzeitpunkt in s auf der RR-Achse: Marker "Aufstehen" (falls vorhanden), sonst stand_at_seconds."""
    if markers is not None and {"label", "t_ms"} <= set(markers.columns):
        m = markers[markers.label.astype(str).str.strip() == "Aufstehen"]
        t = pd.to_numeric(m.t_ms, errors="coerce").dropna()
        if len(t):
            return float(t.iloc[0]) / 1000
    v = meta.get("stand_at_seconds")
    return float(v) if v is not None else None


def stand_test(rr_clean, stand_s, mask=None):
    """Puls je Zeitpunkt aus den bereinigten RR (eigene Zeitachse wie beim Gehen): liegend = Mittel 60-5 s vor
    dem Aufstehen, nach m min = Mittel m min +-15 s. Reicht die Aufnahme nicht bis m min + 15 s, zaehlen die
    letzten 30 s (sofern mindestens m min - 10 s gestanden); kuerzer gestanden: nan. stehtest_min = tatsaechliche
    Stehdauer, auf ganze Minuten gerundet. mask (gap_mask): Schlaege in Signalluecken werden nicht gemittelt."""
    t = np.cumsum(rr_clean) / 1000.0
    hr = 60000 / np.asarray(rr_clean, float)
    t_last = float(t[-1])
    ok = np.ones(len(t), bool) if mask is None else ~np.asarray(mask, bool)
    mean_m = lambda m: float(np.mean(hr[m & ok])) if np.any(m & ok) else np.nan
    base = mean_m((t >= stand_s - 60) & (t < stand_s - 5))
    standing = t_last - stand_s
    res = dict(puls_liegend=base, stehtest_min=float(round(standing / 60)) if standing > 0 else np.nan)
    for mnt in (1, 3, 5, 10):
        c = stand_s + mnt * 60
        if standing < mnt * 60 - 10:
            p = np.nan
        elif c + 15 <= t_last:
            p = mean_m((t >= c - 15) & (t < c + 15))
        else:
            p = mean_m((t >= t_last - 30) & (t <= t_last))
        res[f"puls_{mnt}min"] = p
        res[f"anstieg_{mnt}min"] = p - base
    return res


# ================================================================= Grafiken
def _style(ax, ygrid=True):
    ax.spines[["top", "right"]].set_visible(False)
    ax.spines[["left", "bottom"]].set_color(GRID)
    ax.tick_params(colors=TEXT2, labelsize=10)
    if ygrid:
        ax.grid(axis="y", color=GRID, lw=0.8)
    ax.set_axisbelow(True)


def _lab(ax, x=None, y=None):
    if x:
        ax.set_xlabel(x, fontsize=10, color=TEXT2)
    if y:
        ax.set_ylabel(y, fontsize=10, color=TEXT2)


def fig_to_b64(fig):
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=150, bbox_inches="tight", facecolor="white")
    plt.close(fig)
    return base64.b64encode(buf.getvalue()).decode()


def plot_hr(rr_df, flagged, stand_s=None):
    t = rr_df.t_ms.to_numpy() / 1000.0
    rr = rr_df.rr_ms.to_numpy(float)
    hr = np.where(rr > GAP_RR_MS, np.nan, 60000 / rr)   # Signalluecke: Linie unterbrechen
    fig, ax = plt.subplots(figsize=(5.4, 2.3))
    _style(ax)
    if stand_s is not None:
        ax.axvspan(stand_s / 60, t[-1] / 60, color="#efefef", lw=0)
        ax.text(stand_s / 60 + 0.05, 0.97, "stehend", transform=ax.get_xaxis_transform(), va="top", fontsize=9, color=TEXT2)
    ax.plot(t / 60, hr, color=BLUE, lw=1.6)
    for lab, idx in flagged:
        if idx:
            ax.plot(t[idx] / 60, hr[idx], "o", ms=7, color=SERIOUS, mec="white", mew=1.5, zorder=3)
            for i in idx:
                ax.annotate(lab, (t[i] / 60, hr[i]), xytext=(4, 6), textcoords="offset points", fontsize=9, color=TEXT)
    _lab(ax, "Minuten", "Schläge/min")
    ax.set_xlim(0, t[-1] / 60)
    return fig_to_b64(fig)


def plot_norms(vals):
    """Abweichung vom Mittel Gesunder in Standardabweichungen (Nunan 2010)."""
    rows = [("Puls (aus RR-Abstand)", "ibi", lambda v: f"{f0(60000 / v)} /min", True),
            ("RMSSD", "rmssd", lambda v: f"{f0(v)} ms", False),
            ("SDNN", "sdnn", lambda v: f"{f0(v)} ms", False),
            ("LF-Power", "lf", lambda v: f"{f0(v)} ms²", False),
            ("LF-Anteil (nu)", "lfnu", lambda v: f"{f0(v)} %", False),
            ("HF-Anteil (nu)", "hfnu", lambda v: f"{f0(v)} %", False)]
    fig, ax = plt.subplots(figsize=(5.4, 2.8))
    _style(ax, ygrid=False)
    ax.spines["left"].set_visible(False)
    ax.axvspan(-2, 2, color=BAND2, lw=0)
    ax.axvspan(-1, 1, color=BAND1, lw=0)
    ax.axvline(0, color="#c9cfd8", lw=1)
    for i, (lab, key, fmt_, invert) in enumerate(rows):
        m, s = NUNAN[key]
        v = vals[key]
        z = (v - m) / s
        if invert:      # langer RR-Abstand = niedriger Puls; Achse in "Puls"-Richtung
            z = -z
        zc = float(np.clip(z, -3.2, 3.2))
        y = len(rows) - 1 - i
        ax.plot([zc], [y], "o", ms=9, color=BLUE, mec="white", mew=1.5, zorder=3)
        ax.text(3.45, y, fmt_(v), va="center", fontsize=10, color=TEXT)
    ax.set_yticks(range(len(rows)))
    ax.set_yticklabels([r[0] for r in rows][::-1], fontsize=10, color=TEXT)
    ax.tick_params(axis="y", length=0)
    ax.set_xlim(-3.4, 3.4)
    ax.set_xticks([-3, -2, -1, 0, 1, 2, 3])
    ax.set_xticklabels(["−3", "−2", "−1", "Mittel", "+1", "+2", "+3"])
    _lab(ax, "Abstand zum Mittel Gesunder (in Standardabweichungen)")
    ax.set_ylim(-0.6, len(rows) - 0.4)
    return fig_to_b64(fig)


def plot_spectrum(fp, breath):
    f, p = fp
    m = (f >= 0.033) & (f <= 0.45)
    fig, ax = plt.subplots(figsize=(5.4, 2.3))
    _style(ax)
    ax.axvspan(0.04 * 60, 0.15 * 60, color=BAND1, lw=0)
    ax.axvspan(0.15 * 60, 0.40 * 60, color=BAND2, lw=0)
    ax.fill_between(f[m] * 60, p[m], color=BLUE, alpha=0.15, lw=0)
    ax.plot(f[m] * 60, p[m], color=BLUE, lw=1.6)
    ymax = p[m].max() * 1.15
    ax.text(0.095 * 60, ymax * 0.97, "LF", ha="center", va="top", fontsize=10, color=TEXT2)
    ax.text(0.275 * 60, ymax * 0.97, "HF", ha="center", va="top", fontsize=10, color=TEXT2)
    if breath and not np.isnan(breath):
        ax.axvline(breath, color=ORANGE, lw=1.5, ls="--")
        ax.text(breath + 0.3, ymax * 0.80, f"Atmung\n{breath:.0f}/min", fontsize=9, color=TEXT)
    ax.set_xlim(2, 27)
    ax.set_ylim(0, ymax)
    _lab(ax, "Schwankungen pro Minute", "ms²/Hz")
    return fig_to_b64(fig)


def plot_rsa(ecgres, seconds=40):
    tg, ef, hr = ecgres["edr_t"], ecgres["edr"], ecgres["hr_g"]
    t0 = tg[0] + 60 if tg[-1] - tg[0] > 120 else tg[0]
    m = (tg >= t0) & (tg < t0 + seconds)
    fig, axes = plt.subplots(2, 1, figsize=(5.4, 2.9), sharex=True, gridspec_kw=dict(hspace=0.45))
    for ax in axes:
        _style(ax)
    axes[0].plot(tg[m] - t0, ef[m] / np.std(ef), color=TEXT2, lw=1.4)
    axes[0].set_yticks([])
    axes[0].set_title("Atmung (aus dem EKG)", fontsize=9.5, color=TEXT2, loc="left")
    axes[1].plot(tg[m] - t0, hr[m], color=BLUE, lw=1.6)
    axes[1].set_title("Puls (Schläge/min)", fontsize=9.5, color=TEXT2, loc="left")
    _lab(axes[1], f"Sekunden (Ausschnitt ab Minute {int(round((t0 - tg[0]) / 60 + tg[0] / 60))})")
    return fig_to_b64(fig)


def plot_poincare(rr, td):
    fig, ax = plt.subplots(figsize=(3.3, 3.3))
    _style(ax, ygrid=False)
    ax.grid(color=GRID, lw=0.8)
    x, y = rr[:-1], rr[1:]
    ax.plot(x, y, "o", ms=4, color=BLUE, alpha=0.55, mec="none")
    lo, hi = rr.min() - 20, rr.max() + 20
    ax.plot([lo, hi], [lo, hi], color="#c9cfd8", lw=1)
    c = rr.mean()
    e = Ellipse((c, c), width=2 * 2 * td["sd2"], height=2 * 2 * td["sd1"], angle=45, fill=False, ec=TEXT, lw=1.2)
    ax.add_patch(e)
    ax.set_xlim(lo, hi)
    ax.set_ylim(lo, hi)
    ax.set_aspect("equal")
    _lab(ax, "RR-Abstand n (ms)", "RR-Abstand n+1 (ms)")
    return fig_to_b64(fig)


def plot_median(ecgres):
    tw, mb = ecgres["median_t"], ecgres["median"]
    fig, ax = plt.subplots(figsize=(5.4, 2.3))
    _style(ax)
    ax.axvspan(ecgres["qrs_on"], ecgres["qrs_off"], color=BAND1, lw=0)
    ax.plot(tw, mb, color=BLUE, lw=1.6)
    ax.annotate("R", (0, ecgres["r_amp"]), xytext=(5, -4), textcoords="offset points", fontsize=10, color=TEXT)
    if ecgres["p_visible"]:
        ax.annotate("P", (ecgres["p_ms"], ecgres["p_amp"]), xytext=(-3, 8), textcoords="offset points", fontsize=10, color=TEXT)
    tm = (tw > 120) & (tw < 300)
    ti = int(np.argmax(mb[tm]))
    ax.annotate("T", (tw[tm][ti], mb[tm][ti]), xytext=(4, 6), textcoords="offset points", fontsize=10, color=TEXT)
    ax.text((ecgres["qrs_on"] + ecgres["qrs_off"]) / 2, 0.02, "QRS", transform=ax.get_xaxis_transform(),
            ha="center", fontsize=9, color=TEXT2)
    _lab(ax, "ms um die R-Zacke", "µV")
    ax.set_xlim(tw[0], tw[-1])
    return fig_to_b64(fig)


def plot_trend(hist, cur_id):
    """Vier kleine Verlaufsgrafiken mit gemeinsamer Zeitachse: Puls, RMSSD,
    Stressindex nach Baevsky (mit klassischem Ruhebereich) und PNS-Index (mit Normbereich)."""
    h = hist.copy()
    h["zeit"] = pd.to_datetime(h["datum"] + " " + h["uhrzeit"])
    h = h.sort_values("zeit")
    span = h.zeit.max() - h.zeit.min()
    pad = max(span * 0.08, pd.Timedelta(minutes=30))
    panels = [("puls", "Puls (Schläge/min)", 10, None, None),
              ("rmssd", "RMSSD (ms) · höher = mehr Vagus", 10, None, None),
              ("stressindex", "Stressindex nach Baevsky · höher = aktivierter", 40, (80, 150), "Ruhebereich nach Baevsky"),
              ("pns_index", "PNS-Index · höher = mehr Vagus", 1.0, (-2, 2), "Normbereich Gesunder")]
    fig, axes = plt.subplots(2, 2, figsize=(5.8, 4.4), sharex=True)
    for ax, (col, lab, minspan, band, band_lab) in zip(axes.flat, panels):
        _style(ax)
        y = pd.to_numeric(h[col], errors="coerce")
        lo, hi = np.nanmin(y), np.nanmax(y)
        if hi - lo < minspan:
            c = (hi + lo) / 2
            lo, hi = c - minspan / 2, c + minspan / 2
        if band:
            ax.axhspan(band[0], band[1], color=BAND1, lw=0, zorder=0)
            if col == "pns_index":
                ax.axhline(0, color="#c9cfd8", lw=1, zorder=0)
            # Band nur so weit einbeziehen, dass die Daten lesbar bleiben
            lo, hi = min(lo, band[0]) if band[0] > lo - 2 * minspan else lo, max(hi, band[1]) if band[1] < hi + 2 * minspan else hi
        ax.plot(h.zeit, y, color=BLUE, lw=1.6, marker="o", ms=5.5, mec="white", mew=1.4, zorder=2)
        cur = h[h.study_id == cur_id]
        ax.plot(cur.zeit, pd.to_numeric(cur[col], errors="coerce"), "o", ms=7.5, color=BLUE, mec=TEXT, mew=1.2, zorder=3)
        ax.set_title(lab, fontsize=8.5, color=TEXT2, loc="left")
        rng = hi - lo
        ax.set_ylim(lo - rng * 0.12, hi + rng * 0.12)
        if band:
            yb = min(band[1], hi + rng * 0.12)
            ax.text(0.02, yb, band_lab, transform=ax.get_yaxis_transform(), fontsize=7.5, color=TEXT2,
                    va="top" if band[1] <= hi + rng * 0.12 else "bottom")
        ax.tick_params(labelsize=8.5)
        ax.set_xlim(h.zeit.min() - pad, h.zeit.max() + pad)
        ax.xaxis.set_major_locator(mdates.AutoDateLocator(minticks=2, maxticks=4))
        ax.xaxis.set_major_formatter(mdates.DateFormatter("%d.%m." if span.days >= 3 else "%d.%m.\n%H:%M"))
    fig.tight_layout(h_pad=1.2, w_pad=1.5)
    return fig_to_b64(fig)


# ================================================================= Verlauf
HIST_COLS = ["study_id", "datum", "uhrzeit", "lage", "kontext", "notiz", "dauer_s", "puls", "rmssd", "ln_rmssd",
             "sdnn", "pnn50", "lf", "hf", "lf_hf", "atmung_min", "extraschlaege", "messfehler", "pns_index",
             "sns_index", "stressindex", "dfa_a1", "rsa_bpm", "puls_liegend", "anstieg_1min", "anstieg_3min",
             "anstieg_5min", "anstieg_10min", "befinden", "garmin_nacht_hrv", "protokoll", "strecke",
             "gehen_dauer_s", "gehen_puls_gleichmaessig", "gehen_puls_spitze", "gehen_zeit_ueber_grenze_s",
             "gehen_dfa_a1_median", "gehen_dfa_a1_min", "gehen_schwellenpuls", "erholung_60s", "erholung_120s"]
# ab Version 3.3 hinten angehaengt (in der App Teil von EXTRA_COLS)
EXTRA_COLS = ["kontaktverlust", "ekg_luecken", "ekg_luecken_s", "korrigiert_anteil_pct", "rr_luecken", "qualitaet_unsicher",
              "stehtest_min", "frequenz_unsicher",
              # ab Version 3.4
              "extraschlaege_kammer", "extraschlaege_vorhof", "unklare_abstaende"]
CSV_COLS = HIST_COLS + EXTRA_COLS


def update_history(path, row):
    hist = pd.read_csv(path) if os.path.exists(path) else pd.DataFrame(columns=CSV_COLS)
    hist = hist.reindex(columns=CSV_COLS)
    hist = hist[hist.study_id != row["study_id"]]
    hist = pd.concat([hist, pd.DataFrame([row]).reindex(columns=CSV_COLS)], ignore_index=True)[CSV_COLS]
    for c in CSV_COLS[6:]:
        if c in ("protokoll", "strecke"):
            continue
        hist[c] = pd.to_numeric(hist[c], errors="coerce").round(2)
    hist = hist.sort_values(["datum", "uhrzeit"]).reset_index(drop=True)
    hist.to_csv(path, index=False)
    return hist


def baseline_note(hist, row):
    prev = hist[(hist.study_id != row["study_id"]) & (hist.lage == row["lage"]) & (hist.kontext == row["kontext"])]
    prev = prev.dropna(subset=["ln_rmssd"])
    if len(prev) < 5:
        n = 5 - len(prev)
        return (f"Noch {n} Messung{'en' if n > 1 else ''} mit gleicher Lage und Tageszeit, "
                "dann zeigt der Bericht deinen persönlichen Normalbereich.")
    last = prev.tail(30)
    mu, sd = last.ln_rmssd.mean(), last.ln_rmssd.std(ddof=1)
    lo, hi = np.exp(mu - sd), np.exp(mu + sd)
    rec7 = pd.concat([prev.tail(6), pd.DataFrame([row])]).ln_rmssd.mean()
    lage = "im" if lo <= row["rmssd"] <= hi else ("unter dem" if row["rmssd"] < lo else "über dem")
    return (f"Dein persönlicher Normalbereich ({len(last)} Messungen, gleiche Lage und Tageszeit): RMSSD {lo:.0f}–{hi:.0f} ms. "
            f"Heute liegst du {lage} Bereich. Mittel der letzten 7 Messungen: {np.exp(rec7):.0f} ms.")


# ================================================================= Bericht
def fmt(x, n=0, unit=""):
    if x is None or (isinstance(x, (float, np.floating)) and np.isnan(x)):
        return "–"
    return f"{x:.{n}f}{unit}".replace(".", ",").replace("-", "−")


def f0(x):
    """Ganzzahl ohne deutsches Komma (wie f"{x:.0f}"), "–" fuer fehlende Werte."""
    return "–" if x is None or not np.isfinite(x) else f"{x:.0f}"


def signed(v, n=1):
    if v is None or not np.isfinite(v):
        return "–"
    if round(abs(v), n) == 0:
        return fmt(0.0, n)
    return ("+" if v > 0 else "−") + fmt(abs(v), n)


def zword(z):
    a = abs(z)
    if a < 1:
        return "im Mittelfeld"
    if a < 2:
        return "etwas über dem Mittel" if z > 0 else "etwas unter dem Mittel"
    return "deutlich über dem Mittel" if z > 0 else "deutlich unter dem Mittel"


CSS = f"""
:root{{color-scheme:light}}
body{{font-family:-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:{TEXT};background:#fff;max-width:780px;margin:0 auto;padding:20px 16px 48px;line-height:1.5}}
h1{{font-size:21px;margin:0 0 2px}} h2{{font-size:16px;margin:30px 0 6px;padding-top:12px;border-top:1px solid {GRID}}}
h3{{font-size:14px;margin:16px 0 4px}}
.sub{{color:{TEXT2};font-size:13px}}
.tiles{{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:14px 0 4px}}
.tile{{border:1px solid {GRID};border-radius:8px;padding:9px 10px}}
.k{{font-size:12px;color:{TEXT2}}} .v{{font-size:25px;font-weight:600;font-variant-numeric:tabular-nums;line-height:1.25}} .u{{font-size:11px;color:{TEXT2}}}
ul{{padding-left:18px;margin:6px 0}} li{{margin:4px 0}}
img{{width:100%;height:auto;display:block;margin:6px 0}}
.two{{display:grid;grid-template-columns:1fr 1fr;gap:14px;align-items:start}}
table{{border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums;width:100%;margin:6px 0}}
td,th{{padding:5px 10px 5px 0;text-align:left;border-bottom:1px solid {GRID};vertical-align:top}}
th{{color:{TEXT2};font-weight:500;font-size:12px}}
td.n{{text-align:right;white-space:nowrap}}
.expl{{font-size:13.5px;color:#333;margin:4px 0 8px}}
.small{{font-size:12px;color:{TEXT2}}}
.note{{background:#f6f7f9;border-radius:8px;padding:9px 12px;font-size:13px;margin:8px 0}}
.scroll{{overflow-x:auto}}
@media (max-width:600px){{.tiles{{grid-template-columns:repeat(2,1fr)}} .two{{grid-template-columns:1fr}}
 table{{font-size:13px}} td,th{{padding:5px 6px 5px 0}}}}
"""


def img(b64, alt):
    return f'<img src="data:image/png;base64,{b64}" alt="{alt}">' if b64 else ""


def table(rows, head=("Wert", "", "Bedeutung")):
    h = "".join(f"<th>{x}</th>" for x in head)
    body = "".join("<tr>" + "".join(f'<td{" class=n" if j == 1 else ""}>{c}</td>' for j, c in enumerate(r)) + "</tr>" for r in rows)
    return f"<table><tr>{h}</tr>{body}</table>"


def build_html(R):
    row, meta = R["row"], R["meta"]
    td, fd, bv, ecg = R["td"], R["fd"], R["bv"], R["ecg"]
    datum = datetime.strptime(row["datum"], "%Y-%m-%d").strftime("%d.%m.%Y")
    tiles = [("Puls", fmt(td["puls"]), "Schläge/min"),
             ("RMSSD", fmt(td["rmssd"]), "ms, bereinigt"),
             ("Atmung", fmt(row["atmung_min"], 1), "Züge/min, aus EKG"),
             ("Extraschläge", str(row["extraschlaege"]), "in dieser Messung"),
             ("PNS-Index", signed(R["pns"], 1), "Vagus-Seite, 0 = Mittel"),
             ("SNS-Index", signed(R["sns"], 1), "Aktivierung, 0 = Mittel"),
             ("Stressindex", fmt(bv["si"]), "nach Baevsky"),
             ("DFA α1", fmt(R["dfa"], 2), "Regelmuster")]
    tile_html = "".join(f'<div class="tile"><div class="k">{k}</div><div class="v">{v}</div><div class="u">{u}</div></div>' for k, v, u in tiles)
    msgs = "".join(f"<li>{m}</li>" for m in R["msgs"])

    # --- Normvergleich
    z_rmssd = (td["rmssd"] - NUNAN["rmssd"][0]) / NUNAN["rmssd"][1]
    norm_sec = f"""<h2>Einordnung gegenüber Gesunden</h2>
<p class="expl">Jeder Punkt zeigt, wo dein Wert im Vergleich zu gesunden Erwachsenen liegt. Grundlage ist eine Auswertung
von 44 Studien mit über 21 000 Teilnehmenden (Nunan et al. 2010). Die Werte dort sind nicht nach Alter getrennt; mit dem Alter
sinkt die HRV. Deine RMSSD liegt {zword(z_rmssd)}. Dunkles Band: ±1 Standardabweichung (etwa zwei Drittel aller
Gesunden), helles Band: ±2 (etwa 95 %).</p>
{img(R['imgs']['norms'], 'Vergleich mit Normwerten')}
{'<div class="note">Du hast in dieser Messung langsamer als 9-mal pro Minute geatmet. Dadurch landet die Atemschwankung im '
 'LF-Band: LF-Power und LF-Anteil wirken erhöht, der HF-Anteil erniedrigt. Das ist ein Effekt der Atmung, kein Zeichen von Stress.</div>'
 if not np.isnan(row['atmung_min']) and row['atmung_min'] < SLOW_BREATH else ''}"""

    # --- Autonome Indizes
    si_word = ("unter dem klassischen Ruhebereich, also viel Variabilität" if bv["si"] < 80 else
               ("im klassischen Ruhebereich" if bv["si"] <= 150 else "über dem Ruhebereich, also eher aktiviert"))
    sg = lambda v: signed(v, 2)
    auto_sec = f"""<h2>Autonomes Profil</h2>
<p class="expl">Drei zusammengesetzte Kennzahlen, wie sie auch die Forschungssoftware Kubios ausgibt. Sie fassen mehrere
Einzelwerte zusammen und eignen sich vor allem für den Vergleich deiner eigenen Messungen untereinander.</p>
{table([
    ("PNS-Index", sg(R['pns']), "Ruhenerv-Seite. Mittelwert aus RR-Abstand, RMSSD und SD1, jeweils gemessen in "
     "Standardabweichungen vom Mittel Gesunder. 0 = Durchschnitt, positiv = mehr Vagus-Aktivität. Zwischen −2 und +2 gilt als normal."),
    ("SNS-Index", sg(R['sns']), "Aktivierungs-Seite. Mittelwert aus Puls, Stressindex und SD2. Positiv = höherer Puls und "
     "weniger Schwankung. <b>Umstritten:</b> Die HRV kann den Sympathikus nur indirekt abbilden."),
    ("Stressindex (Baevsky)", fmt(bv['si']), f"Wie schmal die Verteilung der Herzschlag-Abstände ist. Nach Baevsky gelten 80–150 "
     f"in Ruhe als normal; Stress erhöht ihn auf das 1,5- bis 2-Fache. Feste Normwerte gibt es für moderne Messungen aber nicht. Dein Wert: {si_word}. Kubios zeigt die Wurzel davon: {fmt(bv['si_sqrt'], 1)}."),
])}
<p class="small">Bausteine Stressindex: häufigster RR-Abstand {fmt(bv['mo'])} ms, Anteil in dieser 50-ms-Klasse {fmt(bv['amo'])} %,
Spannweite {fmt(bv['mxdmn'])} ms.</p>"""

    # --- Spektrum
    br = row["atmung_min"]
    mayer = (not np.isnan(br) and br >= 10.5 and fd["lf"] >= fd["hf"] * 0.8 and MAYER_MIN <= fd["lf_peak"] < SLOW_BREATH
             and fd["lf_peak_rel"] >= MAYER_REL)
    border = (not np.isnan(br) and SLOW_BREATH <= br < 10.5)
    spec_sec = f"""<h2>Frequenzanalyse</h2>
<p class="expl">Der Puls schwankt in mehreren Tempi gleichzeitig. Das Spektrum zeigt, wie stark welches Tempo vertreten ist.
<b>HF</b> (9–24 pro Minute) entsteht durch die Atmung und wird fast nur vom Vagus gesteuert. <b>LF</b> (2–9 pro Minute) stammt
vor allem aus der Blutdruckregelung (Mayer-Wellen), Sympathikus und Vagus wirken beide mit. Die gestrichelte Linie zeigt deine
Atemfrequenz aus dem EKG.</p>
{img(R['imgs']['spec'], 'Frequenzspektrum')}
{table([
    ("LF-Power", fmt(fd['lf']) + " ms²", f"Gipfel bei {fmt(fd['lf_peak'], 1)} Wellen/min"),
    ("HF-Power", fmt(fd['hf']) + " ms²", f"Gipfel bei {fmt(fd['hf_peak'], 1)} Wellen/min"),
    ("LF / HF (normiert)", f"{fmt(fd['lfnu'])} % / {fmt(fd['hfnu'])} %", "Anteile an LF+HF"),
    ("LF/HF", fmt(fd['lf_hf'], 2), "nur bei Atmung über 9/min sinnvoll deutbar; als Stressmaß umstritten"),
    ("VLF-Power", fmt(fd['vlf']) + " ms²", "sehr langsame Schwankungen; in 5 Minuten kaum verlässlich"),
])}
{'<div class="note">Der LF-Gipfel liegt nicht bei deiner Atemfrequenz. Das sind vermutlich Blutdruck-Regelwellen (Mayer-Wellen), '
 'die bei Kreislaufbelastung, im Stehen oder nach dem Essen stärker werden.</div>' if mayer else ''}
{'<div class="note">Du hast nur knapp schneller als 9-mal pro Minute geatmet. Ein Teil der Atemschwankung kann deshalb '
 'ins LF-Band rutschen; LF und LF/HF fallen dann etwas zu hoch aus.</div>' if border else ''}"""

    # --- Atmung
    resp_sec = ""
    if ecg is not None:
        coh_word = "eng" if ecg["breath_coh"] >= 0.7 else ("mäßig" if ecg["breath_coh"] >= 0.4 else "schwach")
        resp_sec = f"""<h2>Atmung und Herz-Atem-Kopplung</h2>
<p class="expl">Beim Einatmen wird der Puls schneller, beim Ausatmen langsamer (respiratorische Sinusarrhythmie, RSA). Wie stark der
Puls im Atemtakt schwankt, ist ein direktes Zeichen für die Vagus-Aktivität. Die Atmung wird hier aus der Formänderung des
EKG bestimmt, nicht aus dem Puls.</p>
{img(R['imgs'].get('rsa'), 'Atmung und Puls im Vergleich')}
{table([
    ("Atemfrequenz", fmt(ecg['breath_min'], 1) + " /min", "Ruhe-Normalbereich etwa 10–20/min"),
    ("Gleichmäßigkeit", fmt(ecg['breath_cv']) + " %", "Schwankung der Atemzug-Dauer (Variationskoeffizient); niedrig = gleichmäßig"),
    ("Puls-Hub pro Atemzug", fmt(ecg['rsa_bpm'], 1) + " /min", "Median von höchstem minus niedrigstem Puls je Atemzug; größer = stärkere Vagus-Antwort"),
    ("Kopplung Herz–Atmung", fmt(ecg['breath_coh'], 2), f"Kohärenz bei der Atemfrequenz (0–1): {coh_word}"),
])}"""

    # --- Nichtlinear
    dfa = R["dfa"]
    dfa_word = ("typisch für Ruhe" if 0.75 <= dfa <= 1.5 else ("sehr glatt, langsame Wellen überwiegen" if dfa > 1.5
                else "eher zufällig, wie bei Belastung oder vielen Störungen"))
    nl_sec = f"""<h2>Muster der Herzschlagfolge</h2>
<div class="two"><div>{img(R['imgs']['poinc'], 'Poincaré-Diagramm')}</div><div>
<p class="expl">Im <b>Poincaré-Diagramm</b> steht jeder Punkt für zwei aufeinanderfolgende Herzschlag-Abstände. Die Breite der
Wolke quer zur Diagonale (SD1) zeigt die schnellen Schwankungen von Schlag zu Schlag, die Länge entlang der Diagonale (SD2)
die langsamen. Die Ellipse umfasst etwa 95 % der Punkte.</p></div></div>
{table([
    ("SD1", fmt(td['sd1']) + " ms", "schnelle Schwankung; rechnerisch RMSSD ÷ √2"),
    ("SD2", fmt(td['sd2']) + " ms", "langsame Schwankung"),
    ("SD1/SD2", fmt(td['sd_ratio'], 2), "Verhältnis kurz zu lang"),
    ("DFA α1", fmt(dfa, 2), f"Selbstähnlichkeit über 4–16 Schläge. In Ruhe meist um 1–1,5, bei intensiver Belastung unter 0,75. Dein Wert: {dfa_word}."),
    ("Bremsfähigkeit (DC)", fmt(R['dc'], 1) + " ms", "Wie stark das Herz von Schlag zu Schlag abbremst (Bauer et al. 2006). "
     "Die Referenzwerte stammen aus 24-h-EKGs; hier nur für deinen eigenen Verlauf geeignet."),
])}"""

    # --- EKG
    ecg_sec = ""
    if ecg is not None:
        ecto_rows = "".join(f"<tr><td>{int(r['t'] // 60)}:{int(r['t'] % 60):02d}</td><td>{r['form']}</td></tr>" for r in R["ecto_rows"])
        ecg_sec = f"""<h2>EKG: durchschnittlicher Herzschlag</h2>
<p class="expl">Median aus allen {ecg['n_beats']} Schlägen, gefiltert wie ein diagnostisches EKG (0,05–35 Hz).</p>
{img(R['imgs']['median'], 'Durchschnittlicher Herzschlag')}
{table([
    ("P-Welle (Vorhoferregung)", "im Mittelschlag erkennbar" if ecg['p_visible'] else "nicht sicher erkennbar",
     f"P-Welle vor dem QRS erkennbar (etwa {fmt(ecg['p_amp'])} µV, {fmt(ecg['p_snr'])}-fach über dem Grundrauschen)" if ecg['p_visible'] else "P-Welle nicht sicher erkennbar (oft nur Gurtlage oder Signalstärke)"),
    ("QRS-Dauer", f"≈ {fmt(round(ecg['qrs_ms'] / 5) * 5)} ms", "Orientierung, ±10 ms (130 Messpunkte pro Sekunde); normal unter 120 ms"),
    ("Extraschläge", str(row['extraschlaege']), "im EKG nachgesehen, falls vorhanden; sonst nach Muster (zu früh, danach Pause)"),
], head=("", "", ""))}
{'<table><tr><th>Zeitpunkt</th><th>Form im EKG</th></tr>' + ecto_rows + '</table>' if R['ecto_rows'] else ''}
<div class="note">QT-Zeit und ST-Strecke werden bewusst nicht ausgewertet. Ein einzelner Brustgurt-Kanal mit 130 Hz und
unbekannter Gerätefilterung kann sie nicht verlässlich messen. Dafür braucht es ein 12-Kanal-EKG.</div>"""

    # --- Stehtest
    stand_sec = ""
    if R["stand"]:
        st = R["stand"]
        cells = "".join(f"<tr><td>nach {m} min</td><td class=n>{fmt(st[f'puls_{m}min'])}</td><td class=n>{fmt(st[f'anstieg_{m}min'])}</td></tr>" for m in (1, 3, 5, 10))
        stand_sec = (f"<h2>Stehtest</h2><table><tr><th></th><th>Puls</th><th>Anstieg</th></tr>"
                     f"<tr><td>liegend</td><td class=n>{fmt(st['puls_liegend'])}</td><td></td></tr>{cells}</table>"
                     f"<p class='small'>Orientierung: Ein dauerhafter Anstieg ab {POTS_HINT} Schlägen/min innerhalb von 10 Minuten "
                     f"gehört ärztlich abgeklärt. Das ist keine Diagnose.</p>")

    # --- Verlauf
    hist = R["hist"]
    trend_sec = ""
    if len(hist[hist.lage != "gehend"]) >= 2:
        hh = hist[hist.lage != "gehend"].tail(10).iloc[::-1]
        trs = "".join(f"<tr><td>{datetime.strptime(r.datum, '%Y-%m-%d').strftime('%d.%m.')} {r.uhrzeit}</td><td>{r.lage}</td>"
                      f"<td class=n>{fmt(r.puls)}</td><td class=n>{fmt(r.rmssd)}</td><td class=n>{fmt(r.atmung_min)}</td>"
                      f"<td class=n>{fmt(r.lf_hf, 1)}</td><td class=n>{fmt(r.pns_index, 1)}</td><td class=n>{fmt(r.stressindex)}</td><td class=n>{fmt(r.befinden)}</td></tr>"
                      for r in hh.itertuples())
        trend_sec = f"""<h2>Verlauf</h2>
<p class="expl">Oben Puls und RMSSD, die verlässlichsten Werte für deinen Alltag. Unten die zwei aussagekräftigsten
zusammengesetzten Indizes: der <b>Stressindex nach Baevsky</b> (steigt, wenn der Körper aktiviert ist; hellblau der klassische
Ruhebereich 80–150) und der <b>PNS-Index</b> (steigt mit der Vagus-Aktivität; hellblau der Normbereich −2 bis +2). Beide
reagieren in entgegengesetzte Richtung: Aktivierung zeigt sich als Stressindex hoch, PNS-Index runter. Der umstrittene
SNS-Index und LF/HF fehlen hier bewusst.</p>
{img(R['imgs'].get('trend'), 'Verlauf von Puls, RMSSD, Stressindex und PNS-Index')}
<div class="scroll"><table><tr><th>Messung</th><th>Lage</th><th>Puls</th><th>RMSSD</th><th>Atmung</th><th>LF/HF</th><th>PNS</th><th>Stress</th><th>Befinden</th></tr>{trs}</table></div>
<p class="small">{R['base_txt']}</p>"""

    # --- Qualitaet
    q = R["quality"]
    qual_sec = f"""<h2>Datenqualität</h2>{table([
    ("Herzschläge", str(q['n']), f"{q['gaps']} Lücken im EKG; {q['err']} Erkennungsfehler korrigiert; "
     f"im Auswertefenster {fmt(q['pct'], 1)} % der Schläge korrigiert"),
    ("Pulstrend", ("+" if q['trend'] >= 0 else "−") + fmt(abs(q['trend']), 1), "Schläge/min je Minute: " + q['trend_txt']),
    ("Start", "unruhig" if q['drift'] else "ruhig", "Signal in den ersten Sekunden stark verschoben: Gurt vor dem Start 1–2 Minuten einschwingen lassen"
     if q['drift'] else "Signal von Beginn an stabil"),
], head=("", "", ""))}"""

    methods = f"""<h2>Methode und Grenzen</h2>
<p class="small">RR-Abstände vom Polar H10. Extraschläge nach festem Muster (zu früh, danach Pause) erkannt und rechnerisch
verschoben; übrige Fehler nach Lipponen &amp; Tarvainen (2019) über NeuroKit2. Spektrum nach Welch (kubischer Spline auf 4 Hz, Fenster 128 s).
Atmung aus der R-S-Amplitude des EKG. DFA α1 mit nicht überlappenden Fenstern. PNS-/SNS-Index angelehnt an Kubios (Bezugswerte nach Nunan et al. 2010; SD1/SD2 auf
den mittleren RR-Abstand normiert). Stressindex nach Baevsky mit 50-ms-Klassen. DFA α1 über 4–16 Schläge. Bremsfähigkeit
durch phasengleichgerichtete Mittelung (Bauer et al. 2006). Nicht enthalten: Ayurveda-, TCM-, Emotions- und
„Hirnwellen“-Profile, weil sie keine wissenschaftliche Grundlage haben, sowie QT und ST. Kein Medizinprodukt; ersetzt keine
ärztliche Untersuchung. Studie {meta.get('study_id', '')}</p>"""

    return f"""<!DOCTYPE html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>HRV-Bericht {datum} {row['uhrzeit']}</title>
<style>{CSS}</style></head><body>
<h1>HRV-Bericht</h1>
<div class="sub">{datum} · {row['uhrzeit']} Uhr · {row['lage']} · {row['kontext'].replace('ue', 'ü')}{(' · ' + row['notiz']) if row['notiz'] else ''} · {fmt(row['dauer_s'])} s</div>
<div class="tiles">{tile_html}</div>
<h2>Auf einen Blick</h2><ul>{msgs}</ul>
<h2>Puls während der Messung</h2>{img(R['imgs']['hr'], 'Pulsverlauf')}
{norm_sec}{auto_sec}{spec_sec}{resp_sec}{nl_sec}{ecg_sec}{stand_sec}{trend_sec}{qual_sec}{methods}
</body></html>"""


# ================================================================= Gehen
WALK_ALPHA_THR = 0.75     # DFA α1 ≈ erste ventilatorische Schwelle (VT1), Rogers et al. 2021
WALK_SAFE_PCT = 3.0       # %, Fenster mit mehr korrigierten Schlaegen gelten als unsicher (Rogers et al. 2021, Sensors)
PEAK_MARGIN_S = 1.0       # s; Spitze: 10-s-Fenster gestoert, wenn ein korrigierter Schlag bis zu so weit daneben endet
NOISY_PCT = 1.0           # %; viele Stoerungen beim Gehen: mehr korrigierte Schlaege ...
NOISY_WIN_PCT = 30.0      # % ... oder mehr unbrauchbare alpha1-Fenster


def hr_grid(t, hr, mask):
    """1-s-Raster des Pulses; Schlaege in Signalluecken (mask) fliessen nicht ein, Rasterpunkte in einer Luecke sind nan."""
    tg = np.arange(0, np.floor(t[-1]) + 1)
    if mask is None or not np.any(mask):
        return tg, np.interp(tg, t, hr)
    keep = ~mask
    hr_g = np.interp(tg, t[keep], hr[keep])
    n = len(t)
    for j in range(n):
        if not mask[j] or (j > 0 and mask[j - 1]):
            continue
        e = j
        while e + 1 < n and mask[e + 1]:
            e += 1
        a, b = t[j] - 60.0 / hr[j], t[e]
        hr_g[(tg > np.floor(a)) & (tg < b)] = np.nan
    return tg, hr_g


PAUSE_AFTER, PAUSE_MIN, PAUSE_DROP, PAUSE_WIN_MAX = 120.0, 30, 12.0, 20.0  # s, s, /min, s (siehe find_pauses)


def find_pauses(tg, hr_g, roll10, walk_end, manual=None):
    """Pausen unterwegs: gesetzte (Marker pause_start/pause_end, Vorrang) oder automatisch: ab PAUSE_AFTER s Gehzeit
    mindestens PAUSE_MIN s am Stueck, in denen das 10-s-Mittel mehr als PAUSE_DROP /min unter dem Median der Gehzeit liegt."""
    def hr_in(a, b):
        m = (tg >= a) & (tg < b) & np.isfinite(hr_g)
        return float(np.mean(hr_g[m])) if np.any(m) else np.nan
    out = []
    if manual:
        for a, b in manual:
            s0, e0 = max(0.0, a), min(b, walk_end)
            if e0 > s0:
                out.append(dict(start_s=s0, end_s=e0, hr=hr_in(s0, e0), source="gesetzt"))
        return out
    wv = roll10[(tg < walk_end) & np.isfinite(roll10)]
    if not len(wv):
        return out
    thr = float(np.median(wv)) - PAUSE_DROP
    c = (tg >= PAUSE_AFTER) & (tg < walk_end) & np.isfinite(roll10) & (roll10 < thr)
    run = -1
    for i in range(len(tg) + 1):
        ci = i < len(tg) and c[i]
        if ci and run < 0:
            run = i
        if not ci and run >= 0:
            if i - run >= PAUSE_MIN:
                a, b = float(tg[run]), float(tg[i - 1]) + 1
                out.append(dict(start_s=a, end_s=b, hr=hr_in(a, b), source="auto"))
            run = -1
    return out


def pauses_of(markers, walk_end=np.inf):
    """Gesetzte Pausen aus markers.csv (pause_start/pause_end); eine offene Pause dauert bis zum Ende des Gehens."""
    if markers is None or not {"label", "t_ms"} <= set(markers.columns):
        return []
    ev = [(float(t) / 1000, str(l).strip()) for t, l in zip(pd.to_numeric(markers.t_ms, errors="coerce"), markers.label)
          if str(l).strip() in ("pause_start", "pause_end") and np.isfinite(t)]
    out, opn = [], None
    for t, lab in sorted(ev):
        if lab == "pause_start" and opn is None:
            opn = t
        elif lab == "pause_end" and opn is not None:
            if t > opn:
                out.append((opn, t))
            opn = None
    if opn is not None and walk_end > opn:
        out.append((opn, walk_end))
    return out


START_RUN, START_TOL = 10, 0.2   # stabiler Start: 10 Roh-Schlaege, alle innerhalb +-20 % ihres Medians


def stable_start(rr_df):
    """Erster Lauf von START_RUN Roh-Schlaegen innerhalb +-START_TOL ihres Medians: (Index, Beginn in s); sonst (0, 0)."""
    x, tm = rr_df.rr_ms.to_numpy(float), rr_df.t_ms.to_numpy(float)
    for i in range(len(x) - START_RUN + 1):
        w = x[i:i + START_RUN]
        m = float(np.median(w))
        if np.all(np.abs(w - m) <= START_TOL * m):
            return i, (0.0 if i == 0 else float(tm[i] - x[i]) / 1000.0)
    return 0, 0.0


def art_from(art, i0):
    """Markierungen ab Roh-Schlag i0 (davor wird beim Gehen nichts ausgewertet)."""
    if not i0:
        return art
    return {k: [i for i in v if i >= i0] if isinstance(v, (list, tuple)) else v for k, v in art.items()}


def walk_analysis(rr_df, rr_clean, art, walk_end, hr_limit=None, pauses=None):
    """Auswertung einer Geh-Aufnahme. Zeitachse: bereinigte RR-Folge ab Aufnahmebeginn. pauses: gesetzte Pausen.
    Stoerungen am Anfang: ausgewertet wird erst ab dem stabilen Start (stable_start); die Zeitachse bleibt."""
    t = np.cumsum(rr_clean) / 1000.0
    hr = 60000.0 / rr_clean
    gm = gap_mask(rr_df, rr_clean)
    i0, start_s = stable_start(rr_df)
    art = art_from(art, i0)
    tg, hr_g = hr_grid(t, hr, gm)
    hr_g[tg < start_s] = np.nan
    roll10 = pd.Series(hr_g).rolling(10, center=True, min_periods=1).mean().to_numpy().copy()
    roll10[tg < start_s] = np.nan   # vor dem stabilen Start auch kein 10-s-Mittel
    walk_end = float(min(walk_end, tg[-1]))
    w = (tg < walk_end) & np.isfinite(roll10)
    def mean_in(a, b, skip=None):
        m = (tg >= a) & (tg < b) & np.isfinite(hr_g)
        if skip is not None:
            m &= ~skip
        return float(np.mean(hr_g[m])) if np.any(m) else np.nan
    pz = find_pauses(tg, hr_g, roll10, walk_end, pauses)
    in_pause = np.zeros(len(tg), bool)
    for p in pz:
        in_pause |= (tg >= p["start_s"]) & (tg < p["end_s"])
    minutes = [dict(minute=m + 1, hr=mean_in(60 * m, min(60 * (m + 1), walk_end)))
               for m in range(int(np.ceil(walk_end / 60)))]
    steady_start = 300.0 if walk_end >= 420 else (120.0 if walk_end >= 180 else 0.0)
    # markierte (korrigierte) Schlaege auf der Roh-Zeitachse t_ms
    t_raw = rr_df.t_ms.to_numpy() / 1000.0
    flagged = sorted(set(art["ectopic"]) | set(art["missed"]) | set(art["extra"]) | set(art["longshort"])
                     | set(art.get("contact", [])))
    t_flag = t_raw[[i for i in flagged if i < len(t_raw)]] if flagged else np.array([])
    # Spitze: hoechstes 10-s-Mittel aus Fenstern ohne korrigierten Schlag; gibt es keines, aus allen (unsicher)
    clean = np.array([not np.any((t_flag > g - 5 - PEAK_MARGIN_S) & (t_flag < g + 4 + PEAK_MARGIN_S)) for g in tg], bool)
    peak_all = float(np.max(roll10[w])) if np.any(w) else np.nan
    peak_unsure = not np.any(w & clean) and np.any(w)
    peak = float(np.max(roll10[w & clean])) if np.any(w & clean) else peak_all
    res = dict(walk_s=walk_end, steady_start_s=steady_start, minutes=minutes,
               hr_steady=mean_in(steady_start, walk_end, in_pause), hr_peak10=peak, pauses=pz, hr_peak10_unsure=bool(peak_unsure),
               hr_mean=mean_in(0, walk_end), hr_limit=hr_limit,
               time_above_s=float(np.sum(roll10[w] > hr_limit)) if hr_limit else np.nan)
    # Erholung: Puls der letzten 10 s vor dem Stehenbleiben minus Puls 50–60 s bzw. 110–120 s danach
    end_hr = mean_in(walk_end - 10, walk_end)
    have = lambda s: tg[-1] >= walk_end + s
    res["hr_end"] = end_hr
    res["hrr60"] = end_hr - mean_in(walk_end + 50, walk_end + 60) if have(60) else np.nan
    res["hrr120"] = end_hr - mean_in(walk_end + 110, walk_end + 120) if have(120) else np.nan
    # korrigierte Schlaege dort, wo die Erholung gemessen wird (letzte 10 s vor dem Stehenbleiben, 50-60 s danach)
    res["rec_disturbed"] = bool(np.any(((t_flag >= walk_end - 10) & (t_flag < walk_end))
                                       | ((t_flag >= walk_end + 50) & (t_flag < walk_end + 60))))
    # DFA α1 in 2-min-Fenstern, alle 30 s; Fenster mit > 3 % korrigierten Schlägen gelten als unsicher
    wins = []
    for s0 in np.arange(0, walk_end - 120 + 1e-9, 30):
        m = (t >= s0) & (t < s0 + 120) & (t - rr_clean / 1000.0 >= start_s - 1e-9)
        if m.sum() < 50:
            continue
        if sum(max(0.0, min(p["end_s"], s0 + 120) - max(p["start_s"], s0)) for p in pz) > PAUSE_WIN_MAX:
            continue
        n_art = int(np.sum((t_flag >= s0) & (t_flag < s0 + 120)))
        wins.append(dict(t_mid=float(s0 + 60), alpha=dfa_alpha1(detrend_rr(rr_clean[m])), hr=float(np.mean(hr[m])),
                         artifact_pct=100.0 * n_art / m.sum()))
    res["windows"] = wins
    ok = [x for x in wins if x["artifact_pct"] <= WALK_SAFE_PCT]
    steady = [x for x in ok if x["t_mid"] - 60 >= steady_start] or ok
    res["alpha_median"] = float(np.median([x["alpha"] for x in steady])) if steady else np.nan
    res["alpha_min"] = float(np.min([x["alpha"] for x in ok])) if ok else np.nan
    res["alpha_below_share"] = float(np.mean([x["alpha"] < WALK_ALPHA_THR for x in ok]) * 100) if ok else np.nan
    res["alpha_n_ok"], res["alpha_n_all"] = len(ok), len(wins)
    # nicht ueberlappende sichere Fenster unter der Schwelle (Fensterbeginn >= 120 s nach dem zuletzt gezaehlten)
    n_ind, last = 0, -np.inf
    for x in ok:
        if x["alpha"] < WALK_ALPHA_THR and x["t_mid"] >= last + 120:
            n_ind, last = n_ind + 1, x["t_mid"]
    res["alpha_below_indep"] = n_ind
    # Schwellenpuls: Regression α1 gegen Puls über alle sicheren Fenster, Puls bei α1 = 0,75
    res["hr_at_thr"] = np.nan
    res["hr_at_thr_r2"] = np.nan
    if len(ok) >= 4:
        x = np.array([v["hr"] for v in ok]); y = np.array([v["alpha"] for v in ok])
        if np.ptp(x) >= 5:
            b, a = np.polyfit(x, y, 1)
            r2 = float(np.corrcoef(x, y)[0, 1] ** 2)
            if b < 0 and r2 >= 0.5:
                h = (WALK_ALPHA_THR - a) / b
                if x.min() - 5 <= h <= x.max() + 5:
                    res["hr_at_thr"] = float(h)
                res["hr_at_thr_r2"] = r2
    res["start_idx"], res["start_s"] = i0, start_s
    res["grid_t"], res["grid_hr"], res["grid_roll10"] = tg, hr_g, roll10
    return res


def plot_walk(W):
    tg, roll = W["grid_t"], W["grid_roll10"]
    fig, axes = plt.subplots(2, 1, figsize=(5.6, 4.2), sharex=True, gridspec_kw=dict(hspace=0.35, height_ratios=[3, 2]))
    ax = axes[0]
    _style(ax)
    ax.axvspan(W["walk_s"] / 60, tg[-1] / 60, color=BAND2, lw=0)
    ax.text(W["walk_s"] / 60 + 0.15, 0.05, "Erholung", transform=ax.get_xaxis_transform(), va="bottom", fontsize=8.5, color=TEXT2)
    for p in W.get("pauses", []):
        ax.axvspan(p["start_s"] / 60, p["end_s"] / 60, color="#dcdcdc", lw=0)   # Pause unterwegs
    top = float(np.nanmax(roll))
    if W["hr_limit"]:
        top = max(top, W["hr_limit"])
        ax.axhline(W["hr_limit"], color=SERIOUS, lw=1.2, ls="--")
        ax.text(0.15, W["hr_limit"], f"Grenze {W['hr_limit']:.0f}", ha="left", va="bottom", fontsize=8.5, color=TEXT)
    ax.set_ylim(float(np.nanmin(roll)) - 3, top + 6)
    ax.plot(tg / 60, roll, color=BLUE, lw=1.6)
    ax.set_title("Puls (Mittel über 10 s), Schläge/min", fontsize=8.5, color=TEXT2, loc="left")
    ax.tick_params(labelsize=8.5)
    ax = axes[1]
    _style(ax)
    ax.axvspan(W["walk_s"] / 60, tg[-1] / 60, color=BAND2, lw=0)
    ax.axhline(WALK_ALPHA_THR, color="#c9cfd8", lw=1.2)
    ax.text(tg[-1] / 60 - 0.1, WALK_ALPHA_THR, "0,75 ≈ VT1", ha="right", va="bottom", fontsize=8, color=TEXT2)
    ws = W["windows"]
    if ws:
        good = [v for v in ws if v["artifact_pct"] <= WALK_SAFE_PCT]
        bad = [v for v in ws if v["artifact_pct"] > WALK_SAFE_PCT]
        ax.plot([v["t_mid"] / 60 for v in good], [v["alpha"] for v in good], "o-", color=BLUE, ms=5, lw=1.4, mec="white", mew=1.2)
        if bad:
            ax.plot([v["t_mid"] / 60 for v in bad], [v["alpha"] for v in bad], "o", ms=5, mfc="white", mec=BLUE, mew=1.2)
        lo = min(0.4, min(v["alpha"] for v in ws) - 0.1)
        hi = max(1.5, max(v["alpha"] for v in ws) + 0.1)
        ax.set_ylim(lo, hi)
    ax.set_title("DFA α1 (2-min-Fenster)", fontsize=8.5, color=TEXT2, loc="left")
    ax.tick_params(labelsize=8.5)
    _lab(ax, "Minuten")
    ax.set_xlim(0, tg[-1] / 60)
    return fig_to_b64(fig)


def plot_walk_trend(hist, cur_id):
    h = hist.copy()
    h["zeit"] = pd.to_datetime(h["datum"] + " " + h["uhrzeit"])
    h = h.sort_values("zeit")
    span = h.zeit.max() - h.zeit.min()
    pad = max(span * 0.08, pd.Timedelta(minutes=30))
    fig, axes = plt.subplots(1, 2, figsize=(5.6, 2.3))
    for ax, col, lab in ((axes[0], "gehen_puls_gleichmaessig", "Puls im Hauptabschnitt"),
                         (axes[1], "erholung_60s", "Abfall in 1 min nach dem Stehenbleiben")):
        _style(ax)
        y = pd.to_numeric(h[col], errors="coerce")
        ax.plot(h.zeit, y, color=BLUE, lw=1.6, marker="o", ms=5.5, mec="white", mew=1.4)
        cur = h[h.study_id == cur_id]
        ax.plot(cur.zeit, pd.to_numeric(cur[col], errors="coerce"), "o", ms=7.5, color=BLUE, mec=TEXT, mew=1.2)
        ax.set_title(lab, fontsize=8.5, color=TEXT2, loc="left")
        ax.tick_params(labelsize=8.5)
        ax.set_xlim(h.zeit.min() - pad, h.zeit.max() + pad)
        if len(h) <= 4:
            ax.set_xticks(list(h.zeit))
        else:
            ax.xaxis.set_major_locator(mdates.AutoDateLocator(minticks=2, maxticks=4))
        ax.xaxis.set_major_formatter(mdates.DateFormatter("%d.%m." if span.days >= 3 else "%d.%m.\n%H:%M"))
    fig.tight_layout()
    return fig_to_b64(fig)


def build_walk_html(R):
    row, meta, W = R["row"], R["meta"], R["W"]
    datum = datetime.strptime(row["datum"], "%Y-%m-%d").strftime("%d.%m.%Y")
    tiles = [("Gehdauer", fmt(W["walk_s"] / 60, 1), "Minuten"),
             ("Puls gleichmäßig", fmt(W["hr_steady"]), f"ab Minute {W['steady_start_s'] / 60:.0f}"),
             ("Puls Spitze", fmt(W["hr_peak10"]), "höchstes 10-s-Mittel"),
             ("Über der Grenze", (fmt(W["time_above_s"] / 60, 1) if W["hr_limit"] else "–"),
              (f"Minuten über {W['hr_limit']:.0f}" if W["hr_limit"] else "keine Grenze eingestellt")),
             ("DFA α1", fmt(W["alpha_median"], 2), "Median, gleichmäßiger Abschnitt"),
             ("Erholung 1 min", fmt(W["hrr60"]), "Schläge/min Abfall")]
    tile_html = "".join(f'<div class="tile"><div class="k">{k}</div><div class="v">{v}</div><div class="u">{u}</div></div>' for k, v, u in tiles)
    msgs = "".join(f"<li>{m}</li>" for m in R["msgs"])
    mins = "".join(f"<tr><td>Minute {m['minute']}</td><td class=n>{fmt(m['hr'])}</td></tr>" for m in W["minutes"])
    hist = R["hist"]
    walks = hist[hist.lage == "gehend"]
    route = row.get("strecke") or ""
    same_route = walks[walks.strecke.fillna("") == route] if route else walks
    trend_sec = ""
    if len(same_route) >= 2:
        trend_sec = (f"<h2>Verlauf{(' – ' + route) if route else ''}</h2><p class='expl'>Sinkt der Puls im Hauptabschnitt bei "
                     "gleicher Strecke und gleichem Tempo, kehrt die Belastbarkeit zurück. Ein größerer Abfall in der ersten Minute "
                     "spricht für eine schnellere Rückkehr des Vagus.</p>" + img(R["imgs"]["trend"], "Verlauf der Spaziergänge"))
    return f"""<!DOCTYPE html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Geh-Bericht {datum} {row['uhrzeit']}</title>
<style>{CSS}</style></head><body>
<h1>Geh-Bericht</h1>
<div class="sub">{datum} · {row['uhrzeit']} Uhr{(' · ' + route) if route else ''}{(' · ' + row['notiz']) if row['notiz'] else ''} · {fmt(row['dauer_s'])} s</div>
<div class="tiles">{tile_html}</div>
<h2>Auf einen Blick</h2><ul>{msgs}</ul>
<h2>Puls und DFA α1</h2>
<p class="expl">Oben der Puls, unten DFA α1. Der Wert sinkt mit steigender Anstrengung; bei etwa 0,75 liegt in Studien mit
Gesunden die erste ventilatorische Schwelle (VT1), also grob die Grenze zwischen locker und anstrengend. Hohle Punkte:
Fenster mit mehr als 3 % korrigierten Schlägen, unsicher.</p>
{img(R['imgs']['walk'], 'Puls und DFA alpha1 beim Gehen')}
<h2>Puls je Minute</h2><table><tr><th></th><th>Puls</th></tr>{mins}</table>
{trend_sec}
<h2>Methode und Grenzen</h2>
<p class="small">RR-Abstände vom Polar H10, Extraschläge und Messfehler wie im Ruhebericht korrigiert. Puls auf 1 s interpoliert,
Spitze als höchstes 10-s-Mittel. DFA α1 über 4–16 Schläge in 2-min-Fenstern alle 30 s (Rogers et al. 2021). Der Bezug von
α1 = 0,75 zu VT1 ist an Gesunden und Sportlern gezeigt und gilt nur ohne Ermüdung; für Menschen nach Virusinfekten ist er
nicht geprüft. Erholung = Puls der letzten 10 s vor dem Stehenbleiben minus Puls 50–60 s (bzw. 110–120 s) danach; nur mit
den eigenen Werten vergleichen. Kein Medizinprodukt. Bei Brustschmerz, Schwindel oder ungewöhnlicher Atemnot sofort anhalten,
im Notfall 112. Studie {meta.get('study_id', '')}</p>
</body></html>"""


MOVE_ECTO_NEAR = 3          # Bewegung: Extraschlag-Muster bis 3 Schlaege neben einem Erkennungsfehler zaehlen nicht


def moving_ectopic(art):
    """Bewegung (E-04): Extraschlag-Muster direkt neben einem Erkennungsfehler sind meist Stoerungen und zaehlen nicht
    als Extraschlag (korrigiert werden sie trotzdem)."""
    err = list(art["missed"]) + list(art["extra"])
    return [i for i in art["ectopic"] if not any(abs(i - j) <= MOVE_ECTO_NEAR for j in err)]


def walk_noise(W, art, idx, J=None):
    """Stoerungen beim Gehen. many: mehr als NOISY_PCT % der Schlaege korrigiert (ohne im EKG bestaetigte Extraschlaege) oder mehr als
    NOISY_WIN_PCT % der alpha1-Fenster unbrauchbar. noisy (schlechter Gurtkontakt) nur, wenn an mindestens der Haelfte dieser Stellen
    das EKG gestoert ist oder der Hautkontakt fehlte."""
    contact = set(art.get("contact", []))
    fl = set(art["ectopic"]) | set(art["missed"]) | set(art["extra"]) | set(art["longshort"]) | contact
    seen = {k for x in J["rows"] for k in range(x["i"] - 1, x["i"] + 3)} if J and J["has_ecg"] else set()
    bad = contact | set(J["disturbed"] if J else [])
    idx = [int(i) for i in idx]
    hit = [i for i in idx if i in fl and i not in seen]
    n, poor = len(hit), sum(1 for i in hit if i in bad)
    pct = 100.0 * n / len(idx) if idx else 0.0
    win_pct = 100.0 * (W["alpha_n_all"] - W["alpha_n_ok"]) / W["alpha_n_all"] if W["alpha_n_all"] else 0.0
    many = bool(pct > NOISY_PCT or win_pct > NOISY_WIN_PCT)
    return dict(noisy=many and n > 0 and poor >= n / 2, many=many, n=n, pct=pct, win_pct=win_pct)


def noisy_msg(n):
    return (f"Viele Störungen ({n} {'Schlag' if n == 1 else 'Schläge'}): vermutlich schlechter Gurtkontakt, das EKG ist dort gestört "
            "oder der Hautkontakt fehlte. Spitze und α1 unsicher. Tipp: Elektroden anfeuchten, Gurt enger.")


def beat_row(J):
    by = lambda k: sum(x["kind"] == k for x in J["rows"]) if J["has_ecg"] else np.nan
    return dict(extraschlaege=len(J["rows"]), messfehler=len(J["errors"]), unklare_abstaende=len(J["unclear"]),
                extraschlaege_kammer=by("kammer"), extraschlaege_vorhof=by("vorhof"))


def walk_beats(rr_df, ecg, meta, art, W, idx):
    """Gehen: auffaellige Abstaende im EKG nachsehen, erst danach ueber Stoerungen urteilen. Gibt (Zaehlung, Stoerungen) zurueck."""
    J = judge_beats(rr_df, ecg, meta, art, W["start_idx"], [] if walk_noise(W, art, idx)["many"] else moving_ectopic(art))
    return J, walk_noise(W, art, idx, J)


def pause_msg(p):
    return (f"Pause unterwegs von Minute {fmt(p['start_s'] / 60, 1)} bis {fmt(p['end_s'] / 60, 1)} (Puls um {p['hr']:.0f})"
            + (", mit „Pause“ gesetzt" if p["source"] == "gesetzt" else "") + "; aus Hauptabschnitt und α1 herausgenommen.")


def analyse_walk(meta, rr_df, ecg, args, when, kontext, notiz, markers=None):
    art, rr_clean = checked_rr(rr_df)
    total = float(np.sum(rr_clean)) / 1000
    walk_end = float(meta.get("walk_end_seconds") or max(total - 120, total * 0.8))
    hr_limit = meta.get("hr_limit_bpm")
    W = walk_analysis(rr_df, rr_clean, art, walk_end, hr_limit, pauses_of(markers, walk_end))
    art = art_from(art, W["start_idx"])            # vor dem stabilen Start nichts zaehlen
    idx = range(W["start_idx"], len(rr_df))
    J, noise = walk_beats(rr_df, ecg, meta, art, W, idx)
    msgs = []
    msgs.append(f"{W['walk_s'] / 60:.0f} Minuten gegangen, Puls im Hauptabschnitt {W['hr_steady']:.0f}, Spitze {W['hr_peak10']:.0f}"
                + (" (unsicher)." if W["hr_peak10_unsure"] else "."))
    if noise["noisy"]:
        msgs.append(noisy_msg(noise["n"]))
    for p in W["pauses"]:
        msgs.append(pause_msg(p))
    if hr_limit:
        msgs.append("Die ganze Zeit unter deiner Grenze von {:.0f}.".format(hr_limit) if W["time_above_s"] == 0 else
                    f"Etwa {fmt(W['time_above_s'] / 60, 1)} Minuten über deiner Grenze von {hr_limit:.0f}.")
    if not np.isnan(W["alpha_median"]):
        if W["alpha_min"] >= WALK_ALPHA_THR:
            msgs.append(f"DFA α1 blieb über 0,75 (Median {fmt(W['alpha_median'], 2)}): Die Belastung lag vermutlich unter VT1, also im lockeren Bereich.")
        elif W["alpha_below_indep"] >= 2 or W["alpha_median"] < WALK_ALPHA_THR:
            msgs.append(f"DFA α1 fiel zeitweise unter 0,75 (Minimum {fmt(W['alpha_min'], 2)}, {fmt(W['alpha_below_share'])} % der Fenster): "
                        "Die Belastung erreichte vermutlich zeitweise VT1 oder lag darüber.")
        else:
            msgs.append(f"DFA α1 lag nur in einem 2-min-Abschnitt unter 0,75 (Minimum {fmt(W['alpha_min'], 2)}, Median {fmt(W['alpha_median'], 2)}). "
                        "Ein einzelner Abschnitt ist zu unsicher für eine Aussage über VT1.")
        if W["alpha_n_ok"] < W["alpha_n_all"]:
            msgs.append(f"α1 aus {W['alpha_n_ok']} von {W['alpha_n_all']} 2-min-Fenstern; die übrigen hatten mehr als {WALK_SAFE_PCT:g} % korrigierte Schläge.")
        if not np.isnan(W["hr_at_thr"]):
            msgs.append(f"Geschätzter Puls bei α1 = 0,75: etwa {W['hr_at_thr']:.0f} (nur Orientierung, nicht für Menschen nach Infekten geprüft).")
    if not np.isnan(W["hrr60"]):
        # hrr = Puls am Ende minus Puls danach: positiv = Abfall, negativ = Anstieg
        chg = lambda v, lab: f"{lab} kaum verändert" if abs(v) < 0.5 else f"{lab} um {abs(v):.0f} {'gefallen' if v > 0 else 'gestiegen'}"
        rise = W["hrr60"] <= -0.5 or (not np.isnan(W["hrr120"]) and W["hrr120"] <= -0.5)
        msgs.append(f"Nach dem Stehenbleiben: Puls {chg(W['hrr60'], 'nach 1 Minute')}"
                    + (f", {chg(W['hrr120'], 'nach 2 Minuten')}." if not np.isnan(W["hrr120"]) else ".")
                    + (" Ein Anstieg nach dem Stehenbleiben ist ungewöhnlich; oft verfälscht eine Messstörung am Ende des Gehens den Ausgangswert."
                       if rise and W["rec_disturbed"] else ""))
        if not (rise and W["rec_disturbed"]) and meta.get("recovery_posture") in (None, "stehend") and abs(W["hrr60"]) <= 5:
            msgs.append("Im Stehen fällt der Puls oft kaum, weil die Wadenmuskeln nicht mehr pumpen und der Kreislauf das Stehen "
                        "ausgleichen muss. Für die Erholung selbst ist Sitzen aussagekräftiger.")
    msgs.extend(beat_msgs(J))
    qual = quality(rr_df, meta, art, idx)
    if quality_msg(qual) and (not noise["noisy"] or (qual["rr_luecken"] and qual["rr_luecken"] > 0)):
        msgs.append(quality_msg(qual))
    route = meta.get("route") or ""
    row = dict(study_id=meta.get("study_id"), datum=when.strftime("%Y-%m-%d"), uhrzeit=when.strftime("%H:%M"),
               lage="gehend", kontext=kontext, notiz=notiz, dauer_s=meta.get("actual_duration_seconds"),
               puls=W["hr_mean"], **beat_row(J), protokoll="gehen", strecke=route,
               gehen_dauer_s=W["walk_s"], gehen_puls_gleichmaessig=W["hr_steady"], gehen_puls_spitze=W["hr_peak10"],
               gehen_zeit_ueber_grenze_s=W["time_above_s"], gehen_dfa_a1_median=W["alpha_median"],
               gehen_dfa_a1_min=W["alpha_min"], gehen_schwellenpuls=W["hr_at_thr"], erholung_60s=W["hrr60"],
               erholung_120s=W["hrr120"], befinden=meta.get("wellbeing_0_10", np.nan),
               garmin_nacht_hrv=meta.get("garmin_night_hrv_ms", np.nan), **qual)
    os.makedirs(args.out, exist_ok=True)
    hist = update_history(os.path.join(args.out, "verlauf.csv"), row)
    imgs = dict(walk=plot_walk(W))
    walks = hist[hist.lage == "gehend"]
    same = walks[walks.strecke.fillna("") == route] if route else walks
    if len(same) >= 2:
        imgs["trend"] = plot_walk_trend(same, row["study_id"])
    R = dict(row=row, meta=meta, W=W, msgs=msgs, imgs=imgs, hist=hist)
    fn = os.path.join(args.out, f"Geh-Bericht {when.strftime('%Y-%m-%d %H%M')}.html")
    with open(fn, "w", encoding="utf-8") as fh:
        fh.write(build_walk_html(R))
    return fn, row, R


# ================================================================= Ablauf
def analyse(path, args):
    meta, rr_df, ecg = read_export(path)
    if len(rr_df) < 30:
        raise ValueError("Zu wenige Herzschläge für eine Auswertung")
    rr = rr_df["rr_ms"].to_numpy(float)
    tz = ZoneInfo(args.zeitzone)
    when = datetime.fromisoformat(meta["study_datetime"].replace("Z", "+00:00")).astimezone(tz)
    # Kontext: Kommandozeile > Angaben aus der App (study_meta.json) > Voreinstellung
    lage = args.lage or meta.get("posture") or "liegend"
    kontext = (args.kontext or meta.get("context")
               or ("morgens" if when.hour < 11 else "abends" if when.hour >= 18 else "tagsueber"))
    notiz = args.notiz or meta.get("note") or ""
    if (meta.get("protocol") == "gehen") or getattr(args, "protokoll", None) == "gehen" or args.lage == "gehend":
        return analyse_walk(meta, rr_df, ecg, args, when, kontext, notiz, read_markers(path))
    stand_at = args.aufstehen_bei if args.aufstehen_bei is not None else stand_time(meta, read_markers(path))
    befinden = meta.get("wellbeing_0_10")
    garmin = meta.get("garmin_night_hrv_ms")

    art, rr_clean = checked_rr(rr_df)
    stand = stand_test(rr_clean, stand_at, gap_mask(rr_df, rr_clean)) if stand_at is not None else None
    settle, end, seg_rr, raw_win = analysis_window(meta, rr_df, rr_clean, stand_at)
    td_raw = time_domain(raw_win.rr_ms.to_numpy(float))
    # Zeitbereich und Stressindex aus der bereinigten, nicht trendbereinigten Folge (Normwerte stammen aus unbereinigten
    # Kurzzeitmessungen); Spektrum, alpha1 und Bremsfaehigkeit aus der trendbereinigten Folge (Kubios). Siehe doku/AUDIT.md
    seg_d = detrend_rr(seg_rr)
    td = time_domain(seg_rr)
    fd, fp = spectrum(seg_d, rr_time=seg_rr)
    win_len = float(np.sum(seg_rr)) / 1000
    bv = baevsky(seg_rr)
    pns, sns = pns_sns(td, bv["si_sqrt"])
    dfa = dfa_alpha1(seg_d)
    dc = deceleration_capacity(seg_d)
    trend = hr_trend(seg_rr)   # aus der bereinigten Folge

    fs = float(meta.get("ecg_sampling_rate_estimated_hz") or meta.get("ecg_sampling_rate_hz", ECG_FS_DEFAULT))
    ecgres = None
    if ecg is not None and len(ecg):
        slots = ecg_slots(ecg, float(meta.get("ecg_sampling_rate_hz") or ECG_FS_DEFAULT))
        xw, pw, off = ecg_window(ecg, slots, settle, end, fs)
        if len(xw) > fs * 60:
            try:
                ecgres = ecg_analysis(xw, fs, pw)
                ecgres["offset_s"] = off
            except ValueError:
                ecgres = None
    J = judge_beats(rr_df, ecg, meta, art)
    ecto_rows = J["rows"]
    breath = ecgres["breath_min"] if ecgres else np.nan
    n_err = len(J["errors"])
    qual = quality(rr_df, meta, art, raw_win.index, stand_idx(rr_df, stand_at) if stand_at is not None else None)
    fd = freq_gate(fd, win_len, qual["korrigiert_anteil_pct"])
    # Atmung unter 9/min: Atemschwankung im LF-Band, LF/HF und n.u.-Anteile nicht ausgeben (doku/AUDIT.md)
    fd = gate_slow_breath(fd, breath)

    # ---------------- Klartext
    msgs = []
    bm = beat_msgs(J, f" (ohne Korrektur: RMSSD {td_raw['rmssd']:.0f} statt {td['rmssd']:.0f} ms)")
    msgs.append(bm[0] +
                (" P-Welle im Mittelschlag sichtbar (Vorhoferregung erkennbar; keine Rhythmusdiagnose)."
                 if ecgres and ecgres["p_visible"] else
                 " Die P-Welle ist je nach Gurtlage und Haltung, im Liegen oft, zu klein für eine sichere Erkennung."
                 if ecgres else ""))
    msgs.extend(bm[1:])
    if quality_msg(qual):
        msgs.append(quality_msg(qual))
    sign = lambda v: signed(v, 1)
    rmssd_txt = f"RMSSD {f0(td['rmssd'])} ms (Schlag-zu-Schlag-Schwankung, vor allem vom Vagus gesteuert)"
    if meta.get("protocol") == "uebung":   # langsames Atmen: kein Vergleich mit Ruhewerten Gesunder
        msgs.append(f"{rmssd_txt}; PNS-Index {sign(pns)}, Stressindex {f0(bv['si'])}.")
    else:
        msgs.append(f"{rmssd_txt} liegt {zword((td['rmssd'] - 42) / 15)} gesunder Erwachsener (Bezug nicht nach Alter "
                    f"getrennt); PNS-Index {sign(pns)}, Stressindex {f0(bv['si'])}.")
    if ecg is None or not len(ecg):
        msgs.append("Keine EKG-Aufnahme: Atmung nicht bestimmbar; LF/HF daher nur eingeschränkt deutbar.")
    elif np.isnan(breath):
        msgs.append("Atmung aus dem EKG nicht sicher bestimmbar; LF/HF daher nur eingeschränkt deutbar.")
    elif breath < SLOW_BREATH:
        msgs.append(f"Atmung etwa {f0(breath)}/min, also langsamer als 9/min. Die Atemschwankung fällt ins LF-Band; "
                    "LF/HF wird deshalb nicht angezeigt.")
    elif breath < 10.5:
        msgs.append(f"Atmung etwa {fmt(breath, 1)}/min, knapp über der Grenze von 9/min. Ein Teil der Atemschwankung "
                    "rutscht ins LF-Band; LF/HF" + ("" if np.isnan(fd["lf_hf"]) else f" ({fmt(fd['lf_hf'], 1)})")
                    + " fällt dadurch zu hoch aus.")
    else:
        msgs.append(f"Atmung etwa {f0(breath)}/min, im normalen Bereich"
                    + ("." if np.isnan(fd["lf_hf"]) else f"; LF/HF {fmt(fd['lf_hf'], 1)}."))
    if ecgres and not np.isnan(ecgres["rsa_bpm"]):
        msgs.append(f"Im Atemtakt schwankt dein Puls um etwa {f0(ecgres['rsa_bpm'])} Schläge/min.")
    dur = float(meta.get("actual_duration_seconds") or 0)
    planned = float(meta.get("planned_duration_seconds") or 0)
    msgs.extend(freq_msg(win_len, qual["korrigiert_anteil_pct"], planned, dur))
    if abs(trend) >= 1:
        msgs.append(f"Der Puls {'sank' if trend < 0 else 'stieg'} während der Messung um etwa {f0(abs(trend))}/min pro Minute – "
                    + ("du warst vermutlich noch nicht ganz zur Ruhe gekommen." if trend < 0 else "du wurdest vermutlich eher unruhiger."))
    if stand:
        rises = [(m, stand[f"anstieg_{m}min"]) for m in (3, 5, 10) if not np.isnan(stand[f"anstieg_{m}min"])]
        if rises:
            lo, hi = f0(min(v for _, v in rises)), f0(max(v for _, v in rises))
            span = lo if lo == hi else f"{lo}–{hi}"
            msgs.append(f"Stehtest: Anstieg {span} Schläge/min nach {rises[0][0]} Minuten Stehen." if len(rises) == 1 else
                        f"Stehtest: Anstieg {span} Schläge/min von Minute {rises[0][0]} bis {rises[-1][0]}.")

    trend_txt = ("stabil, du warst vermutlich zur Ruhe gekommen" if abs(trend) < 1 else
                 ("fallend: am Anfang vermutlich noch nicht ganz ruhig; nächstes Mal 1–2 Minuten länger warten" if trend < 0
                  else "steigend: vermutlich unruhiger geworden oder Bewegung"))

    row = dict(study_id=meta.get("study_id"), datum=when.strftime("%Y-%m-%d"), uhrzeit=when.strftime("%H:%M"),
               lage=lage, kontext=kontext, notiz=notiz, dauer_s=meta.get("actual_duration_seconds"),
               puls=td["puls"], rmssd=td["rmssd"], ln_rmssd=td["ln_rmssd"], sdnn=td["sdnn"], pnn50=td["pnn50"],
               lf=fd["lf"], hf=fd["hf"], lf_hf=fd["lf_hf"], atmung_min=breath, **beat_row(J),
               pns_index=pns, sns_index=sns, stressindex=bv["si"], dfa_a1=dfa, frequenz_unsicher=fd["unsicher"],
               rsa_bpm=ecgres["rsa_bpm"] if ecgres else np.nan,
               ekg_luecken=ecgres["gap_n"] if ecgres else np.nan, ekg_luecken_s=ecgres["gap_s"] if ecgres else np.nan,
               **qual)
    row["protokoll"] = meta.get("protocol") or ("stehtest" if stand_at is not None else "ruhe")
    row["strecke"] = ""
    row["befinden"] = befinden if befinden is not None else np.nan
    row["garmin_nacht_hrv"] = garmin if garmin is not None else np.nan
    for k in ("puls_liegend", "anstieg_1min", "anstieg_3min", "anstieg_5min", "anstieg_10min", "stehtest_min"):
        row[k] = stand.get(k) if stand else np.nan

    os.makedirs(args.out, exist_ok=True)
    hist = update_history(os.path.join(args.out, "verlauf.csv"), row)

    flagged = [("Extraschlag", sorted({x["i"] for x in J["rows"]})), ("Fehler", J["errors"])]
    imgs = dict(hr=plot_hr(rr_df, flagged, stand_at),
                norms=plot_norms(dict(ibi=td["mean_rr"], rmssd=td["rmssd"], sdnn=td["sdnn"], lf=fd["lf"],
                                      lfnu=fd["lfnu"], hfnu=fd["hfnu"])),
                spec=plot_spectrum(fp, breath),
                poinc=plot_poincare(seg_d, td))
    if ecgres:
        imgs["median"] = plot_median(ecgres)
        if not np.isnan(breath):
            imgs["rsa"] = plot_rsa(ecgres)
    same = hist[hist.lage == lage]
    if len(same) >= 2:
        imgs["trend"] = plot_trend(same, row["study_id"])

    q = dict(n=len(rr), gaps=meta.get("ble_ecg_sequence_gaps", 0), err=n_err, pct=qual["korrigiert_anteil_pct"], trend=trend, trend_txt=trend_txt,
             drift=bool(ecgres["start_drift"]) if ecgres else False)
    R = dict(row=row, meta=meta, td=td, fd=fd, bv=bv, ecg=ecgres, pns=pns, sns=sns, dfa=dfa, dc=dc, msgs=msgs,
             imgs=imgs, ecto_rows=ecto_rows, stand=stand, hist=hist, base_txt=baseline_note(hist, row), quality=q)
    html = build_html(R)
    fn = os.path.join(args.out, f"HRV-Bericht {when.strftime('%Y-%m-%d %H%M')}.html")
    with open(fn, "w", encoding="utf-8") as fh:
        fh.write(html)
    return fn, row, R


def main():
    ap = argparse.ArgumentParser(description="HRV-Bericht aus KardioAS-Rohdaten")
    ap.add_argument("exports", nargs="+", help="KardioAS-ZIP-Export(e) oder entpackte Ordner")
    ap.add_argument("--lage", choices=["liegend", "sitzend", "stehend", "gehend"], help="Voreinstellung: aus der App, sonst liegend")
    ap.add_argument("--protokoll", choices=["ruhe", "stehtest", "frei", "gehen"], help="Voreinstellung: aus der App")
    ap.add_argument("--kontext", choices=["morgens", "tagsueber", "abends"])
    ap.add_argument("--notiz", default="")
    ap.add_argument("--aufstehen-bei", type=float, dest="aufstehen_bei")
    ap.add_argument("--out", default="hrv_berichte")
    ap.add_argument("--zeitzone", default="Europe/Berlin")
    args = ap.parse_args()
    for p in args.exports:
        fn, row, _ = analyse(p, args)
        if row.get("protokoll") == "gehen":
            print(f"{fn}: Gehen {row['gehen_dauer_s'] / 60:.0f} min, Puls gleichmäßig {fmt(row['gehen_puls_gleichmaessig'])}, "
                  f"α1 {fmt(row['gehen_dfa_a1_median'], 2)}, Erholung 1 min {fmt(row['erholung_60s'])}")
        else:
            print(f"{fn}: Puls {row['puls']:.0f}, RMSSD {row['rmssd']:.0f} ms, Atmung {fmt(row['atmung_min'])}/min, "
                  f"PNS {row['pns_index']:+.1f}, Stressindex {row['stressindex']:.0f}, Extraschläge {row['extraschlaege']}")


if __name__ == "__main__":
    main()
