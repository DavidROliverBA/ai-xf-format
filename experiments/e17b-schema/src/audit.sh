#!/usr/bin/env bash
# H2 for one corpus already loaded by route_a.sh.  audit.sh <original> <dir holding the independent implementation> <workdir of route_a.sh>
# The independent implementation is run by its own run.sh, which reads cases-input.json and prints the results (INTERFACE.md).
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; source "$HERE/db.sh"; J="$(mktemp -d)"; cp -R "$2"/. "$J/"; rm -f "$J/results-indep.jsonl"
bun "$HERE/audit.ts" cases "$1" "$J/cases-input.json"; (cd "$J" && bash run.sh > out.txt)
R="$J/out.txt"
bun "$HERE/audit.ts" check "$1" "$R" pg "$PG2"; bun "$HERE/audit.ts" check "$1" "$R" neo "$NEO"; bun "$HERE/audit.ts" check "$1" "$R" duck "$3/store.duckdb"
