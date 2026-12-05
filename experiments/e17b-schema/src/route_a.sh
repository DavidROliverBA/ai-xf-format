#!/usr/bin/env bash
# Route A: files -> Postgres -> AI-XF -> Neo4j -> AI-XF -> DuckDB -> AI-XF -> a new Postgres -> AI-XF.  route_a.sh <original> <workdir>
# The DuckDB file is left at <workdir>/store.duckdb for the audit and the questions.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; source "$HERE/db.sh"
O="$1"; W="$2"; rm -rf "$W"/x1 "$W"/x2 "$W"/x3 "$W"/x4 "$W"/store.duckdb*; mkdir -p "$W"
m() { bun "$HERE/move.ts" "$@"; }
check() { uv run -q --with pyyaml python3 "$HERE/compare.py" "$O" "$1" || FAILED=1; }
FAILED=0; db_up
m import pg "$PG1" "$O";    m export pg "$PG1" "$W/x1";  check "$W/x1"
m import neo "$NEO" "$W/x1"; m export neo "$NEO" "$W/x2"; check "$W/x2"
m import duck "$W/store.duckdb" "$W/x2"; m export duck "$W/store.duckdb" "$W/x3"; check "$W/x3"
m import pg "$PG2" "$W/x3"; m export pg "$PG2" "$W/x4";  check "$W/x4"
exit $FAILED
