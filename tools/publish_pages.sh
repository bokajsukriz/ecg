#!/usr/bin/env bash
# Veröffentlicht ekg-logger/ ohne GitHub Actions: Der Inhalt des Ordners wird als neuer Commit auf den Branch gh-pages
# gelegt (jede Veröffentlichung ein Commit, ältere bleiben im Verlauf). GitHub Pages zeigt ihn dann unter https://bokajsukriz.github.io/ecg/ an
# (Settings → Pages → Source: „Deploy from a branch“, Branch gh-pages, Ordner / (root)).
#
#   tools/publish_pages.sh            # prüft, baut gh-pages aus main und pusht
#   tools/publish_pages.sh --dry-run  # nur prüfen und lokal bauen, nichts pushen
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

SRC=main
[ "$(git rev-parse --abbrev-ref HEAD)" = "$SRC" ] || { echo "Bitte auf $SRC ausführen (git switch $SRC)."; exit 1; }
git diff --quiet && git diff --cached --quiet || { echo "Es gibt nicht committete Änderungen."; exit 1; }

python3 tools/check_no_real_data.py --all
npx vitest run

# gh-pages = nur der Inhalt von ekg-logger/; .nojekyll, damit GitHub die Dateien unverändert ausliefert
git fetch -q origin +gh-pages:refs/remotes/origin/gh-pages 2>/dev/null || true
TREE=$(git rev-parse "$SRC:ekg-logger")
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
GIT_INDEX_FILE="$TMP/index" git read-tree "$TREE"
GIT_INDEX_FILE="$TMP/index" git update-index --add --cacheinfo 100644,"$(git hash-object -w /dev/null)",.nojekyll
TREE=$(GIT_INDEX_FILE="$TMP/index" git write-tree)
PARENT=$(git rev-parse -q --verify origin/gh-pages || true)
MSG="Veröffentlichung von $(git rev-parse --short "$SRC") ($(grep -o "PREFIX + '[^']*'" ekg-logger/sw.js))"
COMMIT=$(git commit-tree "$TREE" ${PARENT:+-p "$PARENT"} -m "$MSG")
git branch -f gh-pages "$COMMIT"
echo "gh-pages → $COMMIT ($MSG)"

if [ "${1:-}" = "--dry-run" ]; then echo "Nur geprüft, nichts gepusht."; exit 0; fi
git push origin gh-pages
echo "Fertig. Nach 1–2 Minuten: https://bokajsukriz.github.io/ecg/"
