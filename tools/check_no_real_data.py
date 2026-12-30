#!/usr/bin/env python3
"""
Schutz gegen echte Daten im Repository (die App-Datei aus docs/ ist öffentlich).

Lehnt ab:
  * jede ZIP-Datei, die (auch verschachtelt, z. B. in einem Backup-Container unter recordings/)
    eine study_meta.json ohne "synthetic": true enthält,
  * jede lose study_meta.json ohne "synthetic": true,
  * jede Backup-Datei (manifest.json mit "format": "hrv-backup") mit summaries.csv, deren Datei
    nicht ausdrücklich in tests/fixtures/synthetic/ liegt,
  * jeden Backup-Container, dessen manifest.json kein "synthetic": true hat (auch verschachtelt),
  * jede settings.json / app_settings.json ohne "synthetic": true (lose oder in ZIP-Dateien),
    weil dort persönliche Werte stehen (Pulsgrenze, Startwerte, Alter, Strecken),
  * ZIP-Dateien, die sich nicht lesen lassen (lieber einmal zu viel ablehnen).

Aufruf:
  python tools/check_no_real_data.py --staged      (Pre-Commit: prüft die vorgemerkten Inhalte)
  python tools/check_no_real_data.py --all         (CI: prüft alle versionierten Dateien)
  python tools/check_no_real_data.py DATEI [...]   (einzelne Dateien)

Nur Standardbibliothek.
"""
import io
import json
import subprocess
import sys
import zipfile

MAX_DEPTH = 4


def meta_ok(raw):
    try:
        m = json.loads(raw.decode("utf-8-sig"))
    except Exception:
        return False, "study_meta.json nicht lesbar"
    if isinstance(m, dict) and m.get("synthetic") is True:
        return True, ""
    return False, 'study_meta.json ohne "synthetic": true'


def json_synth_ok(raw, name):
    try:
        m = json.loads(raw.decode("utf-8-sig"))
    except Exception:
        return False, f"{name} nicht lesbar"
    if isinstance(m, dict) and m.get("synthetic") is True:
        return True, ""
    return False, f'{name} ohne "synthetic": true'


def manifest_ok(raw):
    """Nur Backup-Container (format hrv-backup) brauchen das Kennzeichen; andere manifest.json bleiben unberührt."""
    try:
        m = json.loads(raw.decode("utf-8-sig"))
    except Exception:
        return True, ""
    if isinstance(m, dict) and m.get("format") == "hrv-backup" and m.get("synthetic") is not True:
        return False, 'Backup-Container (manifest.json) ohne "synthetic": true'
    return True, ""


SETTINGS_NAMES = ("settings.json", "app_settings.json")


def check_zip(data, label, path, depth=0):
    problems = []
    if depth > MAX_DEPTH:
        return [f"{label}: zu tief verschachtelt"]
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
        names = z.namelist()
    except Exception as e:
        return [f"{label}: ZIP nicht lesbar ({e})"]
    for n in names:
        if n.endswith("/"):
            continue
        base = n.rsplit("/", 1)[-1].lower()
        try:
            inner = z.read(n)
        except Exception as e:
            problems.append(f"{label}!{n}: nicht lesbar ({e})")
            continue
        if base == "study_meta.json":
            ok, why = meta_ok(inner)
            if not ok:
                problems.append(f"{label}!{n}: {why}")
        elif base in SETTINGS_NAMES:
            ok, why = json_synth_ok(inner, base)
            if not ok:
                problems.append(f"{label}!{n}: {why}")
        elif base == "manifest.json":
            ok, why = manifest_ok(inner)
            if not ok:
                problems.append(f"{label}!{n}: {why}")
        elif base.endswith(".zip") or inner[:4] == b"PK\x03\x04":
            problems += check_zip(inner, f"{label}!{n}", path, depth + 1)
        elif base == "summaries.csv" and not path.replace("\\", "/").startswith("tests/fixtures/synthetic/"):
            problems.append(f"{label}!{n}: summaries.csv außerhalb von tests/fixtures/synthetic/")
    return problems


def check_blob(path, data):
    p = path.replace("\\", "/")
    low = p.lower()
    if low.endswith(".zip") or data[:4] == b"PK\x03\x04":
        return check_zip(data, p, p)
    base = low.rsplit("/", 1)[-1]
    if base == "study_meta.json":
        ok, why = meta_ok(data)
        return [] if ok else [f"{p}: {why}"]
    if base in SETTINGS_NAMES:
        ok, why = json_synth_ok(data, base)
        return [] if ok else [f"{p}: {why}"]
    if base == "manifest.json":
        ok, why = manifest_ok(data)
        return [] if ok else [f"{p}: {why}"]
    return []


def git(*args):
    return subprocess.run(["git", *args], capture_output=True, check=True).stdout


def main(argv):
    items = []
    if not argv or argv[0] == "--staged":
        names = git("diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z").split(b"\0")
        for n in filter(None, names):
            path = n.decode()
            items.append((path, git("cat-file", "blob", f":{path}")))
    elif argv[0] == "--all":
        for n in filter(None, git("ls-files", "-z").split(b"\0")):
            path = n.decode()
            try:
                with open(path, "rb") as fh:
                    items.append((path, fh.read()))
            except FileNotFoundError:
                pass
    else:
        for path in argv:
            with open(path, "rb") as fh:
                items.append((path, fh.read()))
    problems = []
    for path, data in items:
        problems += check_blob(path, data)
    if problems:
        print("ABGELEHNT: mögliche echte Daten. Ins Repository gehören nur synthetische Testdaten.", file=sys.stderr)
        for p in problems:
            print("  - " + p, file=sys.stderr)
        print('Testdaten brauchen "synthetic": true (study_meta.json, settings.json, manifest.json). Echte Daten gehören nach private/.', file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
