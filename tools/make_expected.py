#!/usr/bin/env python3
"""Berechnet Sollwerte aller Kennzahlen mit dem Referenzskript.
Aufruf: python tools/make_expected.py AUFNAHME.zip [...] > expected_values.json

Ohne Dateiangabe und mit gesetzter Umgebungsvariable HRV_PRIVATE_DIR (Ordner AUSSERHALB des Repos,
z. B. mit echten Aufnahmen): schreibt HRV_PRIVATE_DIR/expected_values.json fuer alle ZIPs dort.
Danach laufen die Paritaetstests (npx vitest run tests/parity) zusaetzlich auf diesen Daten.
Nichts davon gehoert ins Repository."""
import sys, os, json, warnings, numpy as np
warnings.filterwarnings("ignore")
sys.dont_write_bytecode = True   # keine __pycache__ in docs/reference (würde ausgeliefert, sw.test.js schlägt an)
_here = os.path.dirname(os.path.abspath(__file__))
# Referenzskript aus reference/, gemeinsamer Sollwert-Code aus docs/reference/ (dort liegt auch eine Kopie des Skripts, die ein Test abgleicht)
sys.path[:0] = [_here, os.path.join(_here, "..", "reference"), os.path.join(_here, "..", "docs", "reference")]
import kardio_report as k
import expected_values as ev

out = {"_info": ev.info(k), "fixtures": {}}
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
    out["fixtures"][os.path.basename(fn)] = ev.fixture_values(k, fn)
text = json.dumps(out, ensure_ascii=False, indent=1)
if target:
    with open(target, "w", encoding="utf-8") as fh:
        fh.write(text)
    print(f"{target}: {len(files)} Aufnahmen", file=sys.stderr)
else:
    print(text)
