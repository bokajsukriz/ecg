#!/usr/bin/env python3
"""Referenz fuer die Live-RMSSD der App (docs/live.js: LiveFilter, LiveRmssd). Nur Standardbibliothek, nur synthetische Folgen.

live_metrics(rr_ms, settle_seconds, pacer_start_seconds) rechnet offline ueber die ganze Folge, was die App Schlag fuer Schlag zeigt:
  * Zeitachse = Gurtzeit, Summe der Roh-Abstaende
  * Startpunkt t0: Ende des Einschwingens; mit Taktstart zwei Abschnitte, ab 0 und ab pacer_start_seconds
  * alle 5 s ab T = 60 s: "session" ueber (t0, T], "last60" ueber (max(T - 60, t0), T]
  * erst ab T - t0 >= 30 s und 20 Schlaegen; grau bei mehr als 5 % ersetzten Schlaegen im jeweiligen Fenster

Aufruf: python3 reference/live_metrics.py      schreibt tests/fixtures/synthetic/expected_live.json"""
import json
import math
import os
from statistics import median

WIN, STEP, FIRST, LEAD, MIN_BEATS, MAX_PCT = 60, 5, 60, 30, 20, 5


def live_filter(rr):
    """Live-Filter mit einem Schlag Vorausschau; der letzte Abstand bleibt offen. Rueckgabe: [Abstand, ersetzt]"""
    out, forced = [], {}
    for i in range(len(rr) - 1):
        x, nx = rr[i], rr[i + 1]
        if i in forced:
            out.append([forced[i], True])
            continue
        if i < 5:
            out.append([x, False])
            continue
        ref = median(rr[max(0, i - 11):i])
        d, dn = (x - ref) / ref, (nx - ref) / ref
        if abs(d) <= 0.20:
            out.append([x, False])
            continue
        if x < ref and nx < ref and abs(x + nx - ref) <= 0.20 * ref:      # faelschlich geteilter Schlag
            forced[i + 1] = ref
            out.append([ref, True])
            continue
        smooth = (not out[i - 1][1] and abs(rr[i - 1] - x) <= 0.10 * ref) or abs(nx - x) <= 0.5 * abs(x - ref) \
            or (d * dn > 0 and abs(dn) >= 0.7 * abs(d))
        if smooth:                                                        # echte Pulsaenderung
            out.append([x, False])
            continue
        if d < 0 and nx > ref:                                            # Pause nach zu kurzem Abstand
            forced[i + 1] = ref
        out.append([ref, True])
    return out


def check_head(rr, beats):
    """Abstaende 1-5 nachtraeglich gegen den Median der Abstaende 6-16 pruefen"""
    if len(beats) >= 16:
        ref = median(rr[5:16])
        for i in range(5):
            if rr[i] > 1.6 * ref or rr[i] < 0.65 * ref:
                beats[i] = [ref, True]
    return beats


def window(ends, beats, a, b):
    sel = [bt for t, bt in zip(ends, beats) if a < t <= b]
    if len(sel) < MIN_BEATS:
        return None
    v = [x for x, _ in sel]
    pct = 100 * sum(r for _, r in sel) / len(sel)
    rmssd = math.sqrt(sum((q - p) ** 2 for p, q in zip(v, v[1:])) / (len(v) - 1))
    return {"rmssd": round(rmssd, 4), "n": len(sel), "replaced_pct": round(pct, 4), "grey": pct > MAX_PCT}


def live_metrics(rr_ms, settle_seconds=0, pacer_start_seconds=None):
    ends, acc = [], 0.0
    for x in rr_ms:
        acc += x
        ends.append(acc / 1000)
    beats = check_head(rr_ms, live_filter(rr_ms))
    values, T = [], FIRST
    while T < ends[-1]:
        t0 = settle_seconds or 0
        if pacer_start_seconds is not None:
            t0 = pacer_start_seconds if T > pacer_start_seconds else 0
        if T - t0 >= LEAD:
            session = window(ends, beats, t0, T)
            if session:
                values.append({"T": T, "t0": t0, "session": session, "last60": window(ends, beats, max(T - WIN, t0), T)})
        T += STEP
    return {"replaced": sum(r for _, r in beats), "values": values}


def alt(n, a, b):
    return [b if i % 2 else a for i in range(n)]


def cases():
    b = alt(200, 920, 880)
    b[2] = 1800
    d = alt(260, 1010, 990)
    for i in range(120, 160, 8):
        d[i] = 2000
    e = [round(900 + 45 * math.sin(i / 2.1) + 30 * math.sin(i / 9.7), 1) for i in range(300)]
    e[1], e[90], e[150], e[151] = 430, 1790, 640, 1130
    return {
        "A Ruhe mit Einschwingen": ([800, 700, 700, 710, 720, 950, 1050, 980, 900, 450, 430, 900] + alt(220, 920, 880), 30, None),
        "B falscher 3. Abstand": (b, 0, None),
        "C Atemuebung mit zwei Abschnitten": (alt(67, 910, 890) + alt(200, 940, 860), 0, 60.3),
        "D viele ersetzte Schlaege": (d, 0, None),
        "E Schwankung mit Stoerungen": (e, 60, None),
    }


if __name__ == "__main__":
    out = {"synthetic": True, "_info": "Sollwerte der Live-RMSSD aus reference/live_metrics.py, erfundene Folgen", "cases": {}}
    for name, (rr, settle, pacer) in cases().items():
        out["cases"][name] = {"settle_seconds": settle, "pacer_start_seconds": pacer, "rr_ms": rr, **live_metrics(rr, settle, pacer)}
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tests", "fixtures", "synthetic", "expected_live.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False)
        fh.write("\n")
