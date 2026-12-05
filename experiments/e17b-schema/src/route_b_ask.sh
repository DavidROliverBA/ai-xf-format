#!/usr/bin/env bash
# Route B, then the source's own questions.  route_b_ask.sh <source.sql> <namespace> <queries.sql> <cypher.json> <workdir>
HERE="$(cd "$(dirname "$0")" && pwd)"; source "$HERE/db.sh"
bash "$HERE/route_b.sh" "$1" "$2" "$5" 2>/dev/null | tail -3
bun "$HERE/ask_source.ts" "$PG1" "$PG2" "$NEO" "$5/store.duckdb" "$3" "$4"
