#!/usr/bin/env python3
"""
Baut einen Backup-Container (Format hrv-backup, Version 1) aus Einzel-Exporten und einer
CSV mit Messungen ohne Rohdaten.

Aufruf:
  python make_backup.py ZIEL.zip --recording export.zip[::json-mit-meta-ergaenzungen] ...
                        [--summaries summaries.csv] [--created-by TEXT] [--note TEXT]
"""
import argparse, hashlib, io, json, zipfile
from datetime import datetime, timezone

SUMMARY_COLS = ["entry_id", "datetime", "source", "quality", "protocol", "posture", "context", "hr_bpm",
                "rmssd_ms", "sdnn_ms", "lf_ms2", "hf_ms2", "lf_hf", "stressindex", "extra_beats",
                "stand_rise_bpm", "garmin_night_hrv_ms", "wellbeing_0_10", "note",
                "walk_hr_steady_bpm", "walk_hrr60_bpm", "route"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("target")
    ap.add_argument("--recording", action="append", default=[])
    ap.add_argument("--summaries")
    ap.add_argument("--created-by", default="manuell")
    ap.add_argument("--note", default="")
    ap.add_argument("--settings", help="settings.json (hrv-settings) mitpacken; muss \"synthetic\": true haben")
    ap.add_argument("--synthetic", action="store_true", help='Container als synthetisch kennzeichnen ("synthetic": true im Manifest)')
    a = ap.parse_args()
    entries = []
    with zipfile.ZipFile(a.target, "w", zipfile.ZIP_DEFLATED) as out:
        for spec in a.recording:
            path, _, extra = spec.partition("::")
            src = zipfile.ZipFile(path)
            names = src.namelist()
            meta_name = next(n for n in names if n.split("/")[-1] == "study_meta.json")
            meta = json.loads(src.read(meta_name))
            if extra:
                meta.update(json.loads(extra))
            buf = io.BytesIO()
            with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as rz:
                for n in names:
                    if n.endswith("/"):
                        continue
                    base = n.split("/")[-1]
                    data = json.dumps(meta, indent=1, ensure_ascii=False).encode() if base == "study_meta.json" else src.read(n)
                    rz.writestr(base, data)
            data = buf.getvalue()
            fn = f"recordings/{meta['study_id']}.zip"
            out.writestr(fn, data)
            entries.append(dict(study_id=meta["study_id"], file=fn, study_datetime=meta.get("study_datetime"),
                                source=meta.get("source", meta.get("app", "unbekannt")),
                                sha256=hashlib.sha256(data).hexdigest()))
        manifest = dict(format="hrv-backup", format_version=1,
                        created=datetime.now(timezone.utc).isoformat(timespec="seconds"),
                        created_by=a.created_by, note=a.note, recordings=entries,
                        summaries="summaries.csv" if a.summaries else None)
        if a.synthetic:
            manifest["synthetic"] = True
        if a.settings:
            st = json.load(open(a.settings, encoding="utf-8"))
            if st.get("synthetic") is not True:
                raise SystemExit("settings.json ohne \"synthetic\": true wird nicht in Testdaten gepackt")
            out.writestr("settings.json", json.dumps(st, indent=2, ensure_ascii=False))
            manifest["settings"] = "settings.json"
        if a.summaries:
            out.write(a.summaries, "summaries.csv")
        out.writestr("manifest.json", json.dumps(manifest, indent=1, ensure_ascii=False))
    print(a.target, len(entries), "Aufnahmen")


if __name__ == "__main__":
    main()
