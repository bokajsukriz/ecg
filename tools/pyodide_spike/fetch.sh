#!/usr/bin/env bash
# Lädt Pyodide 314.0.8 (Kern + benötigte Pakete) und neurokit2 0.3.0 nach tools/pyodide_spike/web/ (ignoriert).
# Nur für den Spike – die App nutzt Pyodide nicht (docs/SPIKE_PYODIDE.md).
set -euo pipefail
V=314.0.8
D="$(cd "$(dirname "$0")" && pwd)/web"
mkdir -p "$D" && cd "$D"
curl -sL "https://github.com/pyodide/pyodide/releases/download/$V/pyodide-core-$V.tar.bz2" | tar xjf -
python3 -I - <<'PY' > need.txt
import json
p = json.load(open('pyodide/pyodide-lock.json'))['packages']
need, st = set(), ['numpy', 'scipy', 'pandas', 'scikit-learn', 'matplotlib', 'pywavelets', 'requests', 'tzdata']
while st:
    n = st.pop()
    if n not in need:
        need.add(n); st += p[n]['depends']
print('\n'.join(p[n]['file_name'] for n in sorted(need)))
PY
curl -sL "https://github.com/pyodide/pyodide/releases/download/$V/pyodide-$V.tar.bz2" | tar xjf - $(sed 's#^#pyodide/#' need.txt)
python3 -m pip download --no-deps neurokit2==0.3.0 -d . -q
cp ../index.html ../spike.js ../../../reference/kardio_report.py .
cp ../../../tests/fixtures/synthetic/synth_01_ruhe_normal.zip a.zip
echo "Fertig. Starten: python3 -m http.server 8130 --directory $D  → http://127.0.0.1:8130/"
