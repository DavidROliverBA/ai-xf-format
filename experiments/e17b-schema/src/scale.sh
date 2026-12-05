#!/usr/bin/env bash
# Time and size of Route B by number of rows.  scale.sh <workdir> <rows>...
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; source "$HERE/db.sh"; W="$1"; shift
for N in "$@"; do
  rm -rf "$W"; mkdir -p "$W"; db_up 2>/dev/null
  container exec -i aixf-e17b-pg1 psql -q -U postgres >/dev/null <<SQL
create table item (id integer primary key, name text not null, price numeric(10,2) not null, made timestamptz not null, notes text, parent_id integer references item);
insert into item select i, 'Item ' || i, (i % 900) + 0.25, '2026-01-01'::timestamptz + i * interval '1 minute', repeat('Some words about this item. ', 8), nullif(i / 10, 0) from generate_series(1, $N) i;
SQL
  echo "== $N rows; table $(container exec aixf-e17b-pg1 psql -U postgres -Atc "select pg_size_pretty(pg_total_relation_size('item'))")"
  t0=$(date +%s); bun "$HERE/dbexport.ts" "$PG1" scale "$W/x1" >/dev/null; echo "export to AI-XF: $(($(date +%s)-t0)) s; $(du -sh "$W/x1" | cut -f1) on disk, $(find "$W/x1" -type f -print0 | xargs -0 cat | wc -c | awk '{printf "%.1f", $1/1e6}') MB of text"
  bun "$HERE/move.ts" import pg "$PG2" "$W/x1"; bun "$HERE/move.ts" import neo "$NEO" "$W/x1"; bun "$HERE/move.ts" import duck "$W/store.duckdb" "$W/x1"; bun "$HERE/move.ts" export duck "$W/store.duckdb" "$W/x2"
  echo "DuckDB file: $(du -h "$W/store.duckdb" | cut -f1)"
done
