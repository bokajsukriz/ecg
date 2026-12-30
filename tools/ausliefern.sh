#!/bin/bash
# Überträgt docs/apk in den Ordner ecg/apk/ des öffentlichen Repositorys bokajsukriz.github.io: ausliefern.sh ORDNER-DES-KLONS
# Legt dort nur einen Commit an; das Pushen übernimmt .github/workflows/ausliefern.yml. Quellcode und Commit-Texte von hier gelangen nicht hinüber.
set -euo pipefail
Z=$(cd "${1:?Ordner des öffentlichen Repositorys fehlt}" && pwd); cd "$(dirname "$0")/.."
[ -e "$Z/.git" ] && [ "$Z" != "$(pwd)" ] || { echo 'Das Ziel ist kein eigener Klon.'; exit 1; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
git archive HEAD:docs/apk | tar x -C "$T" # nur eingecheckte Dateien
V=$(python3 -c 'import hashlib, json, os, sys
d = sys.argv[1]; j = json.load(open(d + "/paispace.json", encoding="utf-8")); f = "paispace-%s.apk" % j["version"]
if sorted(os.listdir(d)) != [f, "paispace.json"]: sys.exit("In docs/apk liegt etwas anderes als paispace.json und " + f)
if hashlib.sha256(open(d + "/" + f, "rb").read()).hexdigest() != j["sha256"]: sys.exit("Prüfsumme passt nicht zu " + f)
print(j["version"])' "$T")
rm -rf "$Z/ecg"; mkdir -p "$Z/ecg/apk"; cp "$T"/* "$Z/ecg/apk/"
touch "$Z/.nojekyll"
git -C "$Z" add -A
if git -C "$Z" diff --cached --quiet; then echo 'Nichts Neues.'; else git -C "$Z" commit -qm "PAISPace $V"; echo "PAISPace $V übertragen."; fi
