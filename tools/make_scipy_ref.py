#!/usr/bin/env python3
"""Erzeugt tests/unit/scipy_ref.json: Vergleichswerte von SciPy für die Unit-Tests der JS-Signalfunktionen.
Aufruf: python tools/make_scipy_ref.py > tests/unit/scipy_ref.json   (benötigt numpy, scipy)"""
import json
import numpy as np
from scipy.signal import butter, sosfiltfilt, filtfilt, welch, find_peaks, coherence, detrend

x = np.sin(np.arange(200) * 0.3) + 0.01 * np.arange(200) + np.cos(np.arange(200) * 0.05) * 2
out = {"x": x.tolist()}
b, a = butter(2, [0.04, 0.3], "band"); out["band"] = filtfilt(b, a, x)[::20].tolist()
sos = butter(5, 0.5 / 65, "high", output="sos"); out["hp5"] = sosfiltfilt(sos, x)[::20].tolist()
b, a = butter(2, 35 / 65, "low"); out["lp2"] = filtfilt(b, a, x)[::20].tolist()
f, p = welch(detrend(x), fs=4, nperseg=128, noverlap=96); out["welch"] = p[::8].tolist()
f, p = welch(x, fs=4, nperseg=200, noverlap=150); out["welch200"] = p[::10].tolist()
f, c = coherence(x, np.roll(x, 3) + np.sin(np.arange(200)), fs=4, nperseg=64); out["coh"] = c[::4].tolist()
pk, pr = find_peaks(x, distance=6, prominence=0.3); out["peaks"] = pk.tolist(); out["prom"] = pr["prominences"].tolist()
print(json.dumps(out))
