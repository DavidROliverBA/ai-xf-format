#!/usr/bin/env bash
# Route B: an existing Postgres -> AI-XF -> Neo4j -> AI-XF -> DuckDB -> AI-XF -> a new Postgres.  route_b.sh <source.sql> <namespace> <workdir>
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; source "$HERE/db.sh"; SQL="$1"; NS="$2"; W="$3"; rm -rf "$W"; mkdir -p "$W"
db_up 2>/dev/null
container exec -i aixf-e17b-pg1 psql -q -U postgres -v ON_ERROR_STOP=1 < "$SQL" >/dev/null
bun "$HERE/dbexport.ts" "$PG1" "$NS" "$W/x1"
python3 "$HERE/../../../tools/ai-xf-validate.py" "$W/x1/$NS" --level 3 > "$W/validate.txt" || true; tail -1 "$W/validate.txt"
bun "$HERE/move.ts" import neo "$NEO" "$W/x1"; bun "$HERE/move.ts" export neo "$NEO" "$W/x2"
bun "$HERE/move.ts" import duck "$W/store.duckdb" "$W/x2"; bun "$HERE/move.ts" export duck "$W/store.duckdb" "$W/x3"
bun "$HERE/move.ts" import pg "$PG2" "$W/x3"
uv run -q --with pyyaml python3 "$HERE/compare.py" "$W/x1" "$W/x3"
bun "$HERE/cells.ts" "$PG1" "$NS" "$PG2" "$NEO" "$W/store.duckdb"
