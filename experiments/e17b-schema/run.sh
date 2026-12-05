#!/usr/bin/env bash
# E17b, end to end. Needs Apple's `container`, bun, uv and python3; psychology-kb and ai-concepts-kb beside this repository.
# Throwaway Postgres and Neo4j on ports 55471-55475, removed at the end; DuckDB as a file. Scratch files in a temporary directory.
# Parts whose material does not exist yet (the independent implementation, holdouts C and D) are skipped and say so.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; X="$HERE/src"; source "$X/db.sh"; W="$(mktemp -d -t e17b)"; trap 'db_down; rm -rf "$W"' EXIT; cd "$HERE"
[ -d node_modules ] || bun install --frozen-lockfile >/dev/null
PY=(uv run -q --with 'python-docx>=1.2' --with 'markitdown[docx]' --with pyyaml python3)
"${PY[@]}" ../e11-migration/make_corpus.py "$W/c" >/dev/null; "${PY[@]}" ../e11-migration/convert.py "$W/c" "$W/e11" >/dev/null
bun "$X/corpus.ts" "$W/a" "$W/e11"; for v in v1 v2; do mkdir -p "$W/h$v"; cp -R "holdout/a/$v" "$W/h$v/bundle"; done
CORPORA="hv1 hv2 a"; [ -d holdout/d ] && { mkdir -p "$W/hd"; cp -R holdout/d "$W/hd/bundle"; CORPORA="$CORPORA hd"; } || echo "skipped: holdout D is not written yet"
IND=independent; [ -f "$IND/run.sh" ] || { IND=""; echo "skipped: no independent implementation yet, so H4 and H2 have no judge"; }
echo "# H4"; bun "$X/classify.ts" cases-input.json > "$W/loader.jsonl"
if [ -n "$IND" ]; then J="$(mktemp -d)"; cp -R "$IND"/. "$J/"; cp cases-input.json "$J/"; (cd "$J" && bash run.sh) > "$W/indep.jsonl"; bun "$X/compare_cases.ts" "$W/loader.jsonl" "$W/indep.jsonl" cases.json | tail -1
else bun "$X/compare_cases.ts" "$W/loader.jsonl" "$W/loader.jsonl" cases.json | tail -1 | sed 's/three ways/with the expected results (loader only)/'; fi
for c in $CORPORA; do echo "# H1 and H2: $c"; bash "$X/route_a.sh" "$W/$c" "$W/$c-work" 2>/dev/null; [ -n "$IND" ] && bash "$X/audit.sh" "$W/$c" "$IND" "$W/$c-work"; done
echo "# Sensitivity: each of these must report a change"; bun "$X/move.ts" import pg "$PG1" "$W/a" >/dev/null 2>&1 || { source "$X/db.sh"; db_up 2>/dev/null; bun "$X/move.ts" import pg "$PG1" "$W/a" >/dev/null; }
for f in links verified offset; do rm -rf "$W/f"; bun "$X/fault.ts" "$PG1" "$W/f" $f; uv run -q --with pyyaml python3 "$X/compare.py" "$W/a" "$W/f" | head -1; done
echo "# H6"; cp -R "$W/a" "$W/q"; rm -rf "$W/q/adversarial"; sed -i.bak '/namespace: adversarial/,/path: .\/adversarial/d' "$W/q/federation.ai-xf.yaml"; rm "$W/q/federation.ai-xf.yaml.bak"
uv run -q --with pyyaml python3 "$X/answers.py" "$W/q" "$W/answers.json"; bash "$X/route_a.sh" "$W/q" "$W/q-work" >/dev/null 2>&1; bun "$X/ask.ts" "$W/answers.json" "$PG2" "$NEO" "$W/q-work/store.duckdb"
echo "# H8 and H9: museum"; bash "$X/route_b_ask.sh" source-db/source.sql museum source-db/queries.sql source-db/queries.cypher.json "$W/b1"; head -1 "$W/b1/validate.txt"; tail -1 "$W/b1/validate.txt"
echo "# Sensitivity: a decimal changed must show in H1, and a via pair dropped in H9"
db_up 2>/dev/null; bun "$X/move.ts" import pg "$PG1" "$W/b1/x1" >/dev/null; rm -rf "$W/f"; bun "$X/fault.ts" "$PG1" "$W/f" decimal; uv run -q --with pyyaml python3 "$X/compare.py" "$W/b1/x1" "$W/f" | head -1
bash "$X/route_b.sh" source-db/source.sql museum "$W/b1" >/dev/null 2>&1; DROP_VIA=artwork-artist bun "$X/ask_source.ts" "$PG1" "$PG2" "$NEO" "$W/b1/store.duckdb" source-db/queries.sql source-db/queries.cypher.json | tail -1
echo "# H8 and H9: holdout B"; bash "$X/route_b_ask.sh" holdout/b/source.sql holdout holdout/b/queries.sql holdout/b/queries.cypher.json "$W/b2"; tail -1 "$W/b2/validate.txt"
if [ -f holdout/c/source.sql ]; then echo "# H8 and H9: holdout C"; bash "$X/route_b_ask.sh" holdout/c/source.sql holdoutc holdout/c/queries.sql holdout/c/queries.cypher.json "$W/b3"; tail -1 "$W/b3/validate.txt"; else echo "skipped: holdout C is not written yet"; fi
echo "# H5"; bash "$X/h5.sh" "$W/a" "$W/h5" "$W/b1/x1/museum"
echo "# H3"; bun "$X/h3.ts" "$W/a" "$W/hv1" "$W/hv2" $([ -d "$W/hd" ] && echo "$W/hd") "$W/b1/x1" "$W/b2/x1" $([ -d "$W/b3/x1" ] && echo "$W/b3/x1")
