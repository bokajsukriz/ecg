#!/usr/bin/env bash
# Lädt Pyodide 314.0.8 (Kern + die Pakete der Referenz-Nachrechnung) und neurokit2 0.3.0 nach tools/pyodide_local/ (ignoriert).
# Nur für den E2E-Test tests/e2e/referenz.spec.js: Er leitet die CDN-Adressen auf diese Dateien um (kein Netz zum CDN nötig).
# Die Pakete sind dieselben wie in tools/pyodide_spike/fetch.sh und docs/referenz.js (Liste PAKETE).
set -euo pipefail
V=314.0.8
D="$(cd "$(dirname "$0")" && pwd)/pyodide_local"
mkdir -p "$D" && cd "$D"
curl -sfL "https://github.com/pyodide/pyodide/releases/download/$V/pyodide-core-$V.tar.bz2" | tar xjf -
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
curl -sfL "https://github.com/pyodide/pyodide/releases/download/$V/pyodide-$V.tar.bz2" | tar xjf - $(sed 's#^#pyodide/#' need.txt)
python3 -m pip download --no-deps neurokit2==0.3.0 -d . -q
rm -f need.txt
echo "Fertig: $D"
