#!/usr/bin/env bash
# H2 for one corpus already loaded by route_a.sh.  audit.sh <original> <dir holding the independent resolve.py>
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; source "$HERE/db.sh"; J="$(mktemp -d)"; cp "$2/resolve.py" "$J/"
bun "$HERE/audit.ts" cases "$1" "$J/cases-input.json"; (cd "$J" && uv run -q --with pyyaml python3 resolve.py > out.txt)
R="$J/results-indep.jsonl"; [ -s "$R" ] || R="$J/out.txt"
bun "$HERE/audit.ts" check "$1" "$R" pg "$PG2"; bun "$HERE/audit.ts" check "$1" "$R" neo "$NEO"
