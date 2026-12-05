#!/usr/bin/env bash
# H5: the validator, DO Notes and Longview, with the schema keys and with them removed.  h5.sh <corpus> <workdir> [a bundle exported from a database]
# E17b: the keys removed now include scale, key, origin and via, and the exported bundle carries all four.
# Both apps run from scratch copies with no .env, under env -i, against a throwaway database.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; H="$2"; V="$HERE/../../../tools/ai-xf-validate.py"
DN="${DONOTES:-$HOME/Developer/do-notes}"; LV="${LONGVIEW:-$HOME/Documents/GitHub/longview}"; U=postgres://postgres:e17@127.0.0.1:55475
[ -d "$DN" ] && [ -d "$LV" ] || { echo "H5 skipped: needs DO Notes and Longview"; exit 0; }
rm -rf "$H"; mkdir -p "$H"; cp -R "$1" "$H/schema"; cp -R "$HERE/../holdout/a/v1" "$H/schema/holdout-a"; [ -n "${3:-}" ] && cp -R "$3" "$H/schema/exported"; cp -R "$H/schema" "$H/plain"
find "$H/plain" -path '*/vocab/*.json' | while read -r f; do bun -e 'const p=process.argv[1],j=JSON.parse(await Bun.file(p).text());delete j.fields;for(const v of j.values)for(const x of ["fields","from","to","max","origin","via"])delete v[x];await Bun.write(p,JSON.stringify(j,null,2)+"\n")' "$f"; done
find "$H/schema" -path '*/vocab/*.json' | while read -r f; do bun -e 'const p=process.argv[1];await Bun.write(p,JSON.stringify(JSON.parse(await Bun.file(p).text()),null,2)+"\n")' "$f"; done
trap 'container rm -f aixf-e17b-app >/dev/null 2>&1 || true' EXIT
container rm -f aixf-e17b-app >/dev/null 2>&1 || true
container run -d --name aixf-e17b-app -e POSTGRES_PASSWORD=e17 -p 127.0.0.1:55475:5432 docker.io/pgvector/pgvector:pg18 >/dev/null 2>&1
for _ in $(seq 60); do container exec aixf-e17b-app psql -h 127.0.0.1 -U postgres -c 'select 1' >/dev/null 2>&1 && break; perl -e 'select(undef,undef,undef,0.5)'; done
for d in dn_schema dn_plain lv; do container exec aixf-e17b-app createdb -U postgres $d; done
rsync -a --exclude .git --exclude node_modules --exclude '.env*' "$DN/" "$H/dn/"; ln -s "$DN/node_modules" "$H/dn/node_modules"; cp "$HERE/importer_dn.ts" "$H/dn/e17.ts"
rsync -a --exclude .git --exclude node_modules --exclude '.env*' --exclude briefings --exclude business-plan "$LV/" "$H/lv/"; ln -s "$LV/node_modules" "$H/lv/node_modules"
for n in psychology sharepoint-payments-platform confluence-nwp "$(sed -n 's/^namespace: //p' "$H/schema/holdout-a/manifest.ai-xf.yaml")"; do printf '  - namespace: %s\n    source: git\n    repo: https://github.com/example/%s\n    ref: "0000000000000000000000000000000000000000"\n    weight: 1\n    category: practitioner\n' "$n" "$n"; done >> "$H/lv/topics/ai/federation.ai-xf.yaml"
lv() { (cd "$H/lv" && env -i HOME="$HOME" PATH="$PATH" DATABASE_URL="$U/lv" bun --no-env-file run "$@"); }
lv src/db-migrate.ts >/dev/null 2>&1
for v in schema plain; do
  rm -rf "$H/cur"; cp -R "$H/$v" "$H/cur"; : > "$H/validator-$v"; : > "$H/longview-$v"
  for b in "$H"/cur/*/; do [ -f "$b/manifest.ai-xf.yaml" ] || continue; for P in "python3" "uv run -q --with pyyaml python3"; do $P "$V" "$b" --level 3 --json >> "$H/validator-$v" 2>&1 || true; done; done
  (cd "$H/dn" && env -i HOME="$HOME" PATH="$PATH" DATABASE_URL="$U/dn_$v" EMBEDDING_PROVIDER=none SECRETS_KEY=e17 AIXF_IDS=false bun --no-env-file e17.ts "$H/cur" "$H/donotes-$v" >/dev/null 2>&1)
  for b in psychology sharepoint-payments-platform confluence-nwp holdout-a; do lv scripts/import-ai-xf.ts "$H/cur/$b" --mode federate --dry-run --json >> "$H/longview-$v" 2>/dev/null; done
done
for x in validator donotes longview; do cmp -s "$H/$x-schema" "$H/$x-plain" && echo "$x: identical ($(wc -c < "$H/$x-plain" | tr -d ' ') bytes)" || echo "$x: DIFFERENT"; done
