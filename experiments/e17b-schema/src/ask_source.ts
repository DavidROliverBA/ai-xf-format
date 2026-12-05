// H8 (c): the source database's own questions, asked of the final Postgres (through views) and of Neo4j.
//   bun ask_source.ts <source url> <namespace> <final pg url> <neo url> <queries.sql> <cypher json>
import { connect, plan } from "./dbexport";
import { cypher } from "./neo";
import { id } from "./pg";
const [src, ns, fin, neo, file, cyFile] = Bun.argv.slice(2) as [string, string, string, string, string, string];
const a = connect(src), b = connect(fin), run = cypher(neo), { tables } = await plan(a, ns), by = new Map(tables.map((t) => [t.name, t]));
await b.unsafe("set timezone = 'UTC'"); await b.unsafe("drop schema if exists again cascade; create schema again"); 
const f = (t: string, c: string) => id(by.get(t)!.cols.find((x) => x.name === c)!.field.name);
// One view per source table, in the source's own names. A foreign key is read from the concept its link reaches.
for (const t of tables) {
  const fk = (c: string, from: string, tail: string) => { const k = t.fks.find((x) => x.cols.includes(c)); if (!k) return null; const ref = k.refs[k.cols.indexOf(c)]!; return `(select z.${f(k.table, ref)} from ${id(`type:${k.table}`)} z where z."@path" = ${from}${tail})`; };
  const cols = t.cols.map((c) => {
    const k = t.fks.find((x) => x.cols.includes(c.name));
    if (t.join && k) return `${k === t.fks[0] ? fk(c.name, 'l."@path"', "") : fk(c.name, 'l."@target"', "")} as ${id(c.name)}`;
    if (t.join) return `r.${id(c.field.name)} as ${id(c.name)}`;
    return k ? `${fk(c.name, `(select m."@target" from links m where m."@path" = t."@path" and m.rel = '${k.rel}')`, "")} as ${id(c.name)}` : `t.${id(c.field.name)} as ${id(c.name)}`;
  });
  const join = `left join ${id(`rel:${t.rel}`)} r on r."@path" = l."@path" and r."@pos" = l."@pos"`;
  await b.unsafe(`create view again.${id(t.name)} as select ${cols.join(", ")} from ${t.join ? `links l ${t.cols.some((c) => !t.pk.includes(c.name)) ? join : ""} where l.rel = '${t.rel}'` : `${id(`type:${t.name}`)} t`}`);
}
await b.unsafe("set search_path = again");
const norm = (v: any): any => (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : typeof v === "string" ? v.replace(/^(\d{4}-\d\d-\d\d)T00:00:00(Z|\+00:00)$/, "$1") : v);
const rows = async (db: typeof a, q: string) => (await db.unsafe(`select row_to_json(x)::text as j from (${q}) x`)).map((r: any) => Object.values(JSON.parse(r.j)).map(norm));
const cy = await Bun.file(cyFile).json(); let n = 0, pg = 0, g = 0;
for (const m of (await Bun.file(file).text()).matchAll(/-- (q\d+) (.*)\n(.*);/g)) {
  n++; const want = await rows(a, m[3]!); let p: any, c: any;
  try { p = await rows(b, m[3]!); } catch (e) { p = (e as Error).message; }
  try { c = (await run(cy[m[1]!]!)).map((r) => r.map(norm)); } catch (e) { c = (e as Error).message; }
  const x = Bun.deepEquals(p, want), y = Bun.deepEquals(c, want); pg += +x; g += +y;
  console.log(`${m[1]}: ${want.length} rows, Postgres ${x ? "same" : "DIFFERENT"}, Neo4j ${y ? "same" : "DIFFERENT"}`);
  const first = (got: any) => (Array.isArray(got) ? JSON.stringify(got.find((r: any, i: number) => !Bun.deepEquals(r, want[i])) ?? `${got.length} rows`) : got);
  if (!x) console.log("   pg  ", first(p), "wanted", JSON.stringify(want.find((r: any, i: number) => !Bun.deepEquals(r, p?.[i])))); if (!y) console.log("   neo ", first(c), "wanted", JSON.stringify(want.find((r: any, i: number) => !Bun.deepEquals(r, c?.[i]))));
}
console.log(`Postgres ${pg}/${n}, Neo4j ${g}/${n}`); await a.end(); await b.end();
