#!/usr/bin/env bash
# E17, end to end. Needs Apple's `container`, bun, uv and python3; psychology-kb and ai-concepts-kb beside this repository.
# Throwaway databases on ports 55471-55475, removed at the end. Scratch files in a temporary directory.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; X="$HERE/src"; source "$X/db.sh"; W="$(mktemp -d -t e17)"; trap 'db_down; rm -rf "$W"' EXIT; cd "$HERE"
PY=(uv run -q --with 'python-docx>=1.2' --with 'markitdown[docx]' --with pyyaml python3)
"${PY[@]}" ../e11-migration/make_corpus.py "$W/c" >/dev/null; "${PY[@]}" ../e11-migration/convert.py "$W/c" "$W/e11" >/dev/null
bun "$X/corpus.ts" "$W/a" "$W/e11"; for v in v1 v2; do mkdir -p "$W/h$v"; cp -R "holdout/a/$v" "$W/h$v/bundle"; done
echo "# H4"; bun "$X/classify.ts" cases-input.json > "$W/loader.jsonl"; bun "$X/compare_cases.ts" "$W/loader.jsonl" independent/results-indep.jsonl cases.json | tail -1
for c in hv1 hv2 a; do echo "# H1 and H2: $c"; bash "$X/route_a.sh" "$W/$c" "$W/$c-work" 2>/dev/null; bash "$X/audit.sh" "$W/$c" independent; done
echo "# Sensitivity: each of these must report a change"; for f in links verified offset; do rm -rf "$W/f"; bun "$X/fault.ts" "$PG1" "$W/f" $f; uv run -q --with pyyaml python3 "$X/compare.py" "$W/a" "$W/f" | head -1; done
echo "# H5"; bash "$X/h5.sh" "$W/a" "$W/h5"
echo "# H6"; cp -R "$W/a" "$W/q"; rm -rf "$W/q/adversarial"; sed -i.bak '/namespace: adversarial/,/path: .\/adversarial/d' "$W/q/federation.ai-xf.yaml"; rm "$W/q/federation.ai-xf.yaml.bak"
uv run -q --with pyyaml python3 "$X/answers.py" "$W/q" "$W/answers.json"; bash "$X/route_a.sh" "$W/q" "$W/q-work" >/dev/null 2>&1; bun "$X/ask.ts" "$W/answers.json" "$PG2" "$NEO"
echo "# H7"; bun "$X/infer.ts" "$W/hv1" "$W/hv2"
echo "# H8: museum"; bash "$X/route_b_ask.sh" source-db/source.sql museum source-db/queries.sql source-db/queries.cypher.json "$W/b1"; head -1 "$W/b1/validate.txt"; tail -1 "$W/b1/validate.txt"
echo "# H8: holdout B"; bash "$X/route_b_ask.sh" holdout/b/source.sql holdout holdout/b/queries.sql holdout/b/queries.cypher.json "$W/b2"; tail -1 "$W/b2/validate.txt"
echo "# H3"; bun "$X/h3.ts" "$W/a" "$W/hv1" "$W/hv2" "$W/b1/x1" "$W/b2/x1"
