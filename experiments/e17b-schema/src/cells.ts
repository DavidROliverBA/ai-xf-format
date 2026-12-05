// H8 (b): every non-null value of the source against the final Postgres, and every foreign key against all three stores.
// Compares text as Postgres prints it. Uses the exporter's names, never its values.
//   bun cells.ts <source url> <namespace> <final pg url> <neo url> <duckdb file>
import { fromText } from "./classify";
import { type Col, conceptId, connect, plan, type Row, rows, type Table } from "./dbexport";
import { open } from "./duck";
import { cypher } from "./neo";
import { id } from "./pg";
const [src, ns, fin, neo, duckFile] = Bun.argv.slice(2) as [string, string, string, string, string];
const duck = await open(duckFile), duckCount = async (rel: string) => Number((await duck.all(`select count(*) from links where rel = $1 and "@target" is not null`, [rel]))[0]![0]);
const a = connect(src), b = connect(fin), run = cypher(neo), { tables } = await plan(a, ns), by = new Map(tables.map((t) => [t.name, t]));
await b.unsafe("set timezone = 'UTC'");
const get = async (q: string) => (await b.unsafe(`select row_to_json(x)::text as j from (${q}) x`)).map((r: any) => JSON.parse(r.j));
const concepts = new Map<string, any>((await get(`select id, "@path" as p, "@overflow" as o from concepts`)).map((r: any) => [r.id, { p: r.p, o: fromText(r.o) }]));
const idAt = new Map([...concepts].map(([i, c]) => [c.p, i]));
const links = new Map<string, any[]>();
for (const l of await get(`select "@path" as p, "@pos" as pos, rel, "@target" as t, "@overflow" as o from links`)) { const k = `${idAt.get(l.p)}\n${l.rel}`; (links.get(k) ?? links.set(k, []).get(k)!).push({ ...l, o: fromText(l.o) }); }
const text = (c: Col, v: any) => `${id(c.field.name)}::text as ${id(c.name)}`;
const own = new Map<string, Map<string, any>>(), join = new Map<string, Map<string, any>>();
for (const t of tables) {
  if (!t.join) own.set(t.name, new Map((await get(`select "@path" as "@p", ${t.cols.map((c) => text(c, 0)).join(", ")} from ${id(`type:${t.name}`)}`).catch(() => [])).map((r: any) => [idAt.get(r["@p"]), r])));
  else { const cs = t.cols.filter((c) => !t.pk.includes(c.name)); join.set(t.name, new Map(cs.length ? (await get(`select "@path" as "@p", "@pos" as "@n", ${cs.map((c) => text(c, 0)).join(", ")} from ${id(`rel:${t.rel}`)}`).catch(() => [])).map((r: any) => [`${r["@p"]}\n${r["@n"]}`, r]) : [])); }
}
const spill = (v: any) => (v === undefined || v === null ? null : Array.isArray(v) && !v.length ? "{}" : String(v));
/** The text the final database holds for one column of one concept, following links for foreign keys. */
function held(t: Table, cid: string, col: string): string | null {
  const c = t.cols.find((x) => x.name === col)!, v = own.get(t.name)?.get(cid)?.[col] ?? spill(concepts.get(cid)?.o[c.field.name]);
  if (v !== null && v !== undefined) return v;
  for (const k of t.fks) { const i = k.cols.indexOf(col), l = i >= 0 ? links.get(`${cid}\n${k.rel}`)?.[0] : null; if (l?.t) return held(by.get(k.table)!, idAt.get(l.t)!, k.refs[i]!); }
  return null;
}
let cells = 0, good = 0, fks = 0, pgLinks = 0, neoLinks = 0, duckLinks = 0; const bad: string[] = [];
const check = (label: string, want: string, got: string | null) => { cells++; if (want === got) good++; else bad.push(`${label}: ${JSON.stringify(want)} -> ${JSON.stringify(got)}`); };
for (const t of tables) {
  const list = await rows(a, t, false) as Record<string, string | null>[];
  if (t.join) {
    const [x, y] = t.fks as [Table["fks"][0], Table["fks"][0]], find = (k: typeof x, r: any) => [...own.get(k.table)!.keys()].find((i) => k.refs.every((c, n) => held(by.get(k.table)!, i, c) === r[k.cols[n]!]));
    for (const r of list) {
      fks += 2; const from = find(x, r), to = find(y, r), l = links.get(`${from}\n${t.rel}`)?.find((m) => idAt.get(m.t) === to);
      for (const c of t.cols) if (r[c.name] !== null) check(`${t.name}.${c.name}`, r[c.name]!, !l ? null : t.pk.includes(c.name) ? r[c.name]! : join.get(t.name)!.get(`${l.p}\n${l.pos}`)?.[c.name] ?? spill(l.o[c.field.name]));
    }
    pgLinks += 2 * [...links].filter(([k]) => k.endsWith(`\n${t.rel}`)).flatMap(([, l]) => l).filter((l) => l.t).length;
    neoLinks += 2 * (await run(`MATCH (:AixfConcept)-[e]->(:AixfConcept) WHERE type(e) = $r RETURN count(e)`, { r: t.rel }))[0]![0];
    duckLinks += 2 * await duckCount(t.rel!);
    continue;
  }
  for (const r of list) { const cid = conceptId(t.name, t.pk.map((c) => r[c]!)); for (const c of t.cols) if (r[c.name] !== null) check(`${t.name}.${c.name}`, r[c.name]!, held(t, cid, c.name)); }
  for (const k of t.fks) {
    fks += list.filter((r) => k.cols.every((c) => r[c] !== null)).length;
    pgLinks += [...links].filter(([x]) => x.endsWith(`\n${k.rel}`)).flatMap(([, l]) => l).filter((l) => l.t).length;
    neoLinks += (await run(`MATCH (:AixfConcept)-[e]->(:AixfConcept) WHERE type(e) = $r RETURN count(e)`, { r: k.rel }))[0]![0];
    duckLinks += await duckCount(k.rel);
  }
}
console.log(`values ${good}/${cells} the same; foreign keys: source ${fks}, Postgres ${pgLinks}, Neo4j ${neoLinks}, DuckDB ${duckLinks}`); bad.slice(0, 20).forEach((x) => console.log("  ", x));
duck.close(); await a.end(); await b.end(); process.exit(bad.length || fks !== pgLinks || fks !== neoLinks || fks !== duckLinks ? 1 : 0);
