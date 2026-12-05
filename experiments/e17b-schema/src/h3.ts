// H3: every custom type, field and rel name in the given corpora, looked for in the loader and exporter source.
import { readTree } from "./bundle";
const code = (await Promise.all(["classify", "bundle", "pg", "neo", "duck", "move", "dbexport", "views"].map((f) => Bun.file(`${import.meta.dir}/${f}.ts`).text()))).join("\n"), names = new Set<string>();
const core = new Set("relates-to part-of has-part depends-on depended-on-by references referenced-by derived-from source-of supersedes superseded-by contradicts supports supported-by merged-into merged-from split-from split-into imported exported-to authored-by author-of describes described-by".split(" "));
for (const d of Bun.argv.slice(2)) for (const [p, b] of readTree(d)) if (/vocab\/[^/]+\.json$/.test(p)) {
  const j = JSON.parse(new TextDecoder().decode(b)), add = (l?: any[]) => l?.forEach((f) => { names.add(f.name); add(f.fields); }); add(j.fields); for (const v of j.values ?? []) { names.add(v.name); add(v.fields); }
}
const hits = [...names].filter((n) => n && !core.has(n) && ['"', "'", "`"].some((q) => code.includes(q + n + q)));
console.log(`${names.size} custom names, ${hits.length} found in the source`, hits);
