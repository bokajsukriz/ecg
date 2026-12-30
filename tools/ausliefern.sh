#!/bin/bash
# Überträgt docs/ in den Ordner ecg/ des öffentlichen Repositorys bokajsukriz.github.io: ausliefern.sh ORDNER-DES-KLONS
# Legt dort nur einen Commit an; das Pushen übernimmt .github/workflows/ausliefern.yml. Commit-Texte von hier gelangen nicht hinüber.
set -euo pipefail
Z=$(cd "${1:?Ordner des öffentlichen Repositorys fehlt}" && pwd); cd "$(dirname "$0")/.."
[ -s docs/index.html ] && [ -s docs/sw.js ] && [ -s docs/apk/paispace.json ] || { echo 'docs/ ist unvollständig.'; exit 1; }
[ -e "$Z/.git" ] && [ "$Z" != "$(pwd)" ] || { echo 'Das Ziel ist kein eigener Klon.'; exit 1; }
python3 tools/check_no_real_data.py --all
V=$(sed -n "s/.*APP_VERSION = '\([0-9.]*\)'.*/\1/p" docs/recfiles.js)
rm -rf "$Z/ecg"; mkdir "$Z/ecg"
git archive HEAD:docs | tar x -C "$Z/ecg" # nur eingecheckte Dateien
touch "$Z/.nojekyll"
git -C "$Z" add -A
if git -C "$Z" diff --cached --quiet; then echo 'Nichts Neues.'; else git -C "$Z" commit -qm "Web-App $V"; echo "Web-App $V übertragen."; fi
