// H6: the same 12 questions in SQL (Postgres and DuckDB) and Cypher, against answers.py.   bun ask.ts <answers.json> <pg url> <neo url> <duckdb file>
import { SQL } from "bun";
import { open } from "./duck";
import { cypher } from "./neo";
const [file, pgUrl, neoUrl, duckFile] = Bun.argv.slice(2) as [string, string, string, string], want = await Bun.file(file).json(), sql = new SQL(pgUrl), run = cypher(neoUrl), duck = await open(duckFile);
// SPEC §7.1 (v0.6.1): a concept has a `generated` when either of its columns is filled or the key is in its overflow.
const GEN = "(^|\\n)generated:";
const near = (k: number) => `with recursive e as (select "@path" a, "@target" b from links where "@target" is not null union all select "@target", "@path" from links where "@target" is not null),
  r(p, d) as (select "@path", 0 from concepts where "@ns" = 'psychology' and id = 'action-bias' union select e.b, r.d + 1 from r join e on e.a = r.p where r.d < ${k})
  select distinct ref(p) from r where ref(p) <> 'psychology/action-bias'`;
const L = `from links l join concepts a on a."@path" = l."@path" join concepts b on b."@path" = l."@target"`;
const PG: Record<string, string> = {
  1: `select ref("@path") from sources where resource like 'https://internal.example.com/%'`,
  2: `select ref("@path") from concepts where "@stale_at" < '2026-12-31T00:00:00Z'`,
  3: `select ref(c."@path") from concepts c join verified v using ("@path") where v.by like 'human:%' and v.at is not null and (v.at >= "generated.at" or ("generated.at" is null and "generated.by" is null and not HAS_GEN))`,
  4: `select ref(l."@path") || ' ' || ref("@target") ${L} where l.rel = 'contradicts' and coalesce(l.state, 'open') = 'open'`,
  5: `select ref(l."@path") ${L} where l.rel = 'depends-on' and ref("@target") = 'example-payments/orders-table'`,
  6: near(2), 7: near(3),
  8: `select ref(l."@path") || ' ' || l.rel || ' ' || ref("@target") ${L} where a."@ns" <> b."@ns"`,
  9: `with recursive s as (select "@path" p, max("@target") t from links where rel in ('superseded-by', 'merged-into') and "@target" is not null group by 1 having count(distinct "@target") = 1),
     r(o, x, d) as (select c."@path", s.t, 1 from concepts c left join s on s.p = c."@path" where c.status = 'deprecated' union select r.o, s.t, d + 1 from r join concepts c on c."@path" = r.x and c.status = 'deprecated' left join s on s.p = r.x where d < 20)
     select ref(o) || ' ' || coalesce(ref(t), 'none') from (select o, (array_agg(x order by d desc))[1] as t from r group by o) y`,
  10: "", 11: `select "conceptType" || ' ' || count(*) from "type:Concept" t join concepts c using ("@path") where c."@ns" = 'psychology' and "conceptType" is not null group by "conceptType"`,
  12: `select a."@ns" || ' ' || sum(l.withheld) from links l join concepts a using ("@path") where l.withheld is not null group by a."@ns"`,
};
const id = (v: string) => `${v}.\`@ns\` + '/' + ${v}.id`;
const CY: Record<string, string> = {
  1: `MATCH (a:AixfConcept)-[:AixfHas]->(s:AixfEntry {key: 'sources'}) WHERE s.resource STARTS WITH 'https://internal.example.com/' RETURN ${id("a")}`,
  2: `MATCH (a:AixfConcept) WHERE a.\`@stale_at\` < datetime('2026-12-31T00:00:00Z') RETURN ${id("a")}`,
  3: `MATCH (a:AixfConcept)-[:AixfHas]->(v:AixfEntry {key: 'verified'}) WHERE v.by STARTS WITH 'human:' AND v.at IS NOT NULL AND (v.at >= a.\`generated.at\` OR (a.\`generated.at\` IS NULL AND a.\`generated.by\` IS NULL AND NOT coalesce(a.\`@overflow\`, '') =~ '(?s)(.*\\n)?generated:.*')) RETURN ${id("a")}`,
  4: `MATCH (a:AixfConcept)-[e:contradicts]->(b:AixfConcept) WHERE coalesce(e.state, 'open') = 'open' RETURN ${id("a")} + ' ' + ${id("b")}`,
  5: `MATCH (a:AixfConcept)-[:\`depends-on\`]->(b:AixfConcept {id: 'orders-table', \`@ns\`: 'example-payments'}) RETURN ${id("a")}`,
  6: `MATCH (s:AixfConcept {id: 'action-bias', \`@ns\`: 'psychology'}) MATCH p = (s)-[*1..2]-(b:AixfConcept) WHERE b <> s AND all(n IN nodes(p) WHERE n:AixfConcept) RETURN DISTINCT ${id("b")}`,
  7: `MATCH (s:AixfConcept {id: 'action-bias', \`@ns\`: 'psychology'}) MATCH p = (s)-[*1..3]-(b:AixfConcept) WHERE b <> s AND all(n IN nodes(p) WHERE n:AixfConcept) RETURN DISTINCT ${id("b")}`,
  8: `MATCH (a:AixfConcept)-[e]->(b:AixfConcept) WHERE a.\`@ns\` <> b.\`@ns\` RETURN ${id("a")} + ' ' + type(e) + ' ' + ${id("b")}`,
  9: `MATCH (a:AixfConcept {status: 'deprecated'}) OPTIONAL MATCH (a)-[:\`superseded-by\`|\`merged-into\`*1..20]->(b:AixfConcept) WHERE coalesce(b.status, '') <> 'deprecated' RETURN ${id("a")} + ' ' + coalesce(${id("b")}, 'none')`,
  10: `MATCH (a:AixfConcept) WHERE a.\`sharepoint.pending_changes\` > 0 RETURN ${id("a")}`,
  11: `MATCH (a:AixfConcept {\`@ns\`: 'psychology'}) WHERE a.conceptType IS NOT NULL WITH a.conceptType AS k, count(*) AS n RETURN k + ' ' + toString(n)`,
  12: `MATCH (a:AixfConcept)-[e]->() WHERE e.withheld IS NOT NULL WITH a.\`@ns\` AS k, sum(e.withheld) AS n RETURN k + ' ' + toString(n)`,
};
await sql.unsafe(`create or replace function ref(p text) returns text language sql stable as $$ select "@ns" || '/' || id from concepts where "@path" = p $$`);
// A DuckDB macro's argument is bound inside the macro, so its own columns are renamed: a caller's "@path" must not match them.
await duck.run(`create or replace macro ref(p) as (select first(z.r) from (select "@path" as k, "@ns" || '/' || id as r from concepts) z where z.k = p)`);
// The two SQL stores get the same statement. Only the test for a regular expression is spelt differently.
const forPg = (q: string) => q.replace("HAS_GEN", `coalesce(c."@overflow", '') ~ '${GEN}'`), forDuck = (q: string) => q.replace("HAS_GEN", `regexp_matches(coalesce(c."@overflow", ''), '${GEN}')`);
// Question 10 crosses types, and declared fields live in a table per type.
const tables = (await sql.unsafe(`select table_name as t from information_schema.columns where column_name = 'sharepoint.pending_changes'`)).map((r: any) => r.t);
PG[10] = tables.map((t: string) => `select ref("@path") from "${t}" where "sharepoint.pending_changes" > 0`).join(" union all ");
const sort = (l: string[]) => [...new Set(l)].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
let ok = { pg: 0, duck: 0, neo: 0 };
for (const k of Object.keys(want)) {
  const got: Record<string, string[] | string> = {};
  try { got.pg = sort((await sql.unsafe(forPg(PG[k]!))).map((r: any) => Object.values(r)[0] as string)); } catch (e) { got.pg = (e as Error).message.split("\n")[0]!; }
  try { got.duck = sort((await duck.all(forDuck(PG[k]!))).map((r) => String(r[0]))); } catch (e) { got.duck = (e as Error).message.split("\n")[0]!; }
  try { got.neo = sort((await run(CY[k]!)).map((r) => r[0])); } catch (e) { got.neo = (e as Error).message.split("\n")[0]!; }
  const same = (n: string) => Bun.deepEquals(got[n], want[k]);
  for (const n of ["pg", "duck", "neo"] as const) ok[n] += +same(n);
  console.log(`q${k}: ${want[k].length} answers, Postgres ${same("pg") ? "same" : "DIFFERENT"}, DuckDB ${same("duck") ? "same" : "DIFFERENT"}, Neo4j ${same("neo") ? "same" : "DIFFERENT"}`);
  for (const n of ["pg", "duck", "neo"]) if (!same(n)) { const g = got[n]!; console.log(`   ${n}`, Array.isArray(g) ? `missing ${JSON.stringify(want[k].filter((x: string) => !g.includes(x)).slice(0, 5))} extra ${JSON.stringify(g.filter((x) => !want[k].includes(x)).slice(0, 5))}` : g); }
}
console.log(`Postgres ${ok.pg}/12, DuckDB ${ok.duck}/12, Neo4j ${ok.neo}/12`); duck.close(); await sql.end();
