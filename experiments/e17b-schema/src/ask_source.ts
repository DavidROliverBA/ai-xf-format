// H8 (c) and H9: the source database's own questions, asked of the final Postgres and of DuckDB through views built
// from the bundle alone (views.ts), and of Neo4j in Cypher.
//   bun ask_source.ts <source url> <final pg url> <neo url> <duckdb file> <queries.sql> <cypher json>
// With DROP_VIA=<rel name> the first `via` pair of that rel is left out before the views are built: the sensitivity check for H9.
import { SQL } from "bun";
import { open } from "./duck";
import { cypher } from "./neo";
import { build } from "./views";
const [src, fin, neo, duckFile, file, cyFile] = Bun.argv.slice(2) as [string, string, string, string, string, string];
const a = new SQL(src, { max: 1 }), b = new SQL(fin, { max: 1 }), run = cypher(neo), d = await open(duckFile);
await a.unsafe("set timezone = 'UTC'"); await b.unsafe("set timezone = 'UTC'");
const pgSql = { all: async (q: string) => (await b.unsafe(q)).map((r: any) => Object.values(r)), run: (q: string) => b.unsafe(q) };
const drop = process.env.DROP_VIA;
const filesOf = async (rows: any[][]) => {
  const m = new Map<string, Uint8Array>(rows.map(([p, x]) => [p, Buffer.from(x, "base64")]));
  if (drop) for (const [p, b] of m) if (p.endsWith("vocab/rels.json")) { const j = JSON.parse(new TextDecoder().decode(b)), r = j.values.find((v: any) => v.name === drop); if (r?.via?.length) { r.via.shift(); m.set(p, new TextEncoder().encode(JSON.stringify(j))); } }
  return m;
};
const made = await build(pgSql, await filesOf(await pgSql.all("select path, encode(data, 'base64') from files")), "pg");
const madeDuck = await build(d, await filesOf(await d.all("select path, to_base64(data) from files")), "duck");
await b.unsafe("set search_path = again"); await d.run("use again");
console.log(`views from the bundle alone: Postgres ${made.length}, DuckDB ${madeDuck.length}`);
// Numbers compare as numbers, and a timestamp at midnight as its date, whichever database printed it.
const norm = (v: any): any => (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : typeof v === "string" ? v.replace(/^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d:\d\d(?:\.\d+)?)(Z|\+00(:00)?)$/, "$1T$2Z").replace(/^(\d{4}-\d\d-\d\d)T00:00:00Z$/, "$1") : v);
const pgRows = async (db: SQL, q: string) => (await db.unsafe(`select row_to_json(x)::text as j from (${q}) x`)).map((r: any) => Object.values(JSON.parse(r.j)).map(norm));
const duckRows = async (q: string) => (await d.all(`select cast(to_json(x) as VARCHAR) from (${q}) x`)).map((r) => Object.values(JSON.parse(r[0])).map(norm));
const cy = await Bun.file(cyFile).json(); let n = 0; const ok = { pg: 0, duck: 0, neo: 0 };
for (const m of (await Bun.file(file).text()).matchAll(/-- (q\d+) (.*)\n(.*);/g)) {
  n++; const want = await pgRows(a, m[3]!), got: Record<string, any> = {};
  try { got.pg = await pgRows(b, m[3]!); } catch (e) { got.pg = (e as Error).message; }
  try { got.duck = await duckRows(m[3]!); } catch (e) { got.duck = (e as Error).message.split("\n")[0]; }
  try { got.neo = (await run(cy[m[1]!]!)).map((r) => r.map(norm)); } catch (e) { got.neo = (e as Error).message.split("\n")[0]; }
  const same = (k: string) => Bun.deepEquals(got[k], want);
  for (const k of ["pg", "duck", "neo"] as const) ok[k] += +same(k);
  console.log(`${m[1]}: ${want.length} rows, Postgres ${same("pg") ? "same" : "DIFFERENT"}, DuckDB ${same("duck") ? "same" : "DIFFERENT"}, Neo4j ${same("neo") ? "same" : "DIFFERENT"}`);
  for (const k of ["pg", "duck", "neo"]) if (!same(k)) { const g = got[k]; console.log(`   ${k.padEnd(4)}`, Array.isArray(g) ? JSON.stringify(g.find((r: any, i: number) => !Bun.deepEquals(r, want[i])) ?? `${g.length} rows`) : g, "wanted", JSON.stringify(want.find((r: any, i: number) => !Bun.deepEquals(r, Array.isArray(g) ? g[i] : undefined)))); }
}
console.log(`Postgres ${ok.pg}/${n}, DuckDB ${ok.duck}/${n}, Neo4j ${ok.neo}/${n}`); d.close(); await a.end(); await b.end();
