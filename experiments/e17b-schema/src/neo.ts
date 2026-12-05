// The records in Neo4j: a node per concept labelled with its type, an edge per link.
import { type Concept, CONCEPT, ENTRY, ENTRY_KEYS, type Item, LINK, Schemas, type Spec, specs, type Store } from "./bundle";
import { type Mapping, unitsOf } from "./classify";

export const cypher = (url: string) => async (statement: string, parameters: object = {}): Promise<any[][]> => {
  const r = await fetch(`${url}/db/neo4j/tx/commit`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ statements: [{ statement, parameters }] }) });
  const j: any = await r.json();
  if (j.errors?.length) throw new Error(`${j.errors[0].message}\n${statement.slice(0, 300)}`);
  return j.results[0].data.map((d: any) => d.row);
};
const q = (n: string) => `\`${n.replaceAll("`", "``")}\``;
// Neo4j has no exact decimal type. PROPOSED-SCHEMA §5: a decimal is held as its units (a whole number) when it
// has them, and otherwise as text. It is never held as a float. `r.u` carries the units, as strings of digits.
const CONV: Record<string, string> = { string: "", boolean: "", integer: "toInteger", number: "toFloat", decimal: "", date: "date", datetime: "datetime" };
const set = (v: string, cols: Spec[]) => cols.map((s) => {
  const k = JSON.stringify(s.col), x = `r.c[${k}]`, f = CONV[s.type]!;
  if (s.type === "decimal" && s.scale != null) return `${v}.${q(s.col)} = CASE WHEN r.u[${k}] IS NULL THEN ${x} ELSE ${s.list ? `[v IN r.u[${k}] | toInteger(v)]` : `toInteger(r.u[${k}])`} END`;
  return `${v}.${q(s.col)} = ${s.list ? `[v IN ${x} | ${f}(v)]` : `${f}(${x})`}`;
}).join(", ");
/** The units of every decimal column that has them, for one record. */
export const unitsFor = (cols: Spec[], c: Mapping): Mapping => {
  const out: Mapping = {};
  for (const s of cols) if (s.type === "decimal" && s.scale != null && c[s.col] != null) {
    const us = (s.list ? (c[s.col] as string[]) : [c[s.col] as string]).map((x) => unitsOf(x, s.scale!));
    if (us.every((u) => u !== null && u !== "many")) out[s.col] = s.list ? (us as string[]) : (us[0] as string);
  }
  return out;
};
const U = "@units:";   // read back, a decimal held as units is marked, since a large whole number does not survive JSON
const get = (v: string, cols: Spec[]) => `{${cols.map((s) => { const x = `${v}.${q(s.col)}`, f = (e: string) => (s.type === "datetime" ? `${e}.epochSeconds` : s.type === "date" ? `toString(${e})` : s.type === "decimal" ? `CASE WHEN ${e} IS :: INTEGER THEN '${U}' + toString(${e}) ELSE ${e} END` : e); return `${q(s.col)}: ${s.list ? `[v IN ${x} | ${f("v")}]` : f(x)}`; }).join(", ")}}`;
/** Units back to decimal text: 1250 at scale 2 is "12.50". */
export const fromUnits = (u: string, scale: number): string => { const neg = u.startsWith("-"), d = u.replace("-", "").padStart(scale + 1, "0"); return (neg ? "-" : "") + (scale ? `${d.slice(0, -scale)}.${d.slice(-scale)}` : d); };
const back = (cols: Spec[], r: Mapping): Mapping => {
  const out: Mapping = {}, ts = (n: any) => `${new Date(n * 1000).toISOString().slice(0, 19)}Z`, dec = (s: Spec) => (x: any) => (typeof x === "string" && x.startsWith(U) ? fromUnits(x.slice(U.length), s.scale ?? 0) : x);
  for (const s of cols) { const v: any = r[s.col]; if (v !== null && v !== undefined) { const f = s.type === "datetime" ? ts : s.type === "decimal" ? dec(s) : (x: any) => x; out[s.col] = s.list ? v.map(f) : f(v); } }
  return out;
};
const CS = specs(CONCEPT), LS = specs(LINK);

async function each<T>(rows: T[], f: (part: T[]) => Promise<unknown>) { for (let i = 0; i < rows.length; i += 2000) await f(rows.slice(i, i + 2000)); }
const groups = <T,>(rows: T[], key: (r: T) => string) => { const m = new Map<string, T[]>(); for (const r of rows) (m.get(key(r)) ?? m.set(key(r), []).get(key(r))!).push(r); return m; };

export async function save(url: string, s: Store) {
  const run = cypher(url), schemas = new Schemas(s.files);
  await run("CREATE INDEX FOR (n:AixfConcept) ON (n.`@path`)"); await run("CREATE INDEX FOR (n:AixfMissing) ON (n.ref)"); await run("CALL db.awaitIndexes()");
  await each([...s.files].map(([p, b]) => ({ p, b: Buffer.from(b).toString("base64") })), (rows) => run("UNWIND $rows AS r CREATE (:AixfFile {path: r.p, data: r.b})", { rows }));
  for (const [type, list] of groups(s.concepts, (c) => c.columns.type as string)) {
    const cols = [...CS, ...schemas.columns("types", type)];
    await each(list, (part) => run(`UNWIND $rows AS r CREATE (n:AixfConcept:${q(type)}) SET n.\`@path\` = r.p, n.\`@ns\` = r.ns, n.\`@body\` = r.body, n.\`@overflow\` = r.o, n.\`@stale_at\` = datetime(r.stale), ${set("n", cols)}`,
      { rows: part.map((c) => ({ p: c.path, ns: c.ns, body: c.body, o: c.overflow, stale: c.staleAt, c: { ...c.columns, ...c.own }, u: unitsFor(cols, { ...c.columns, ...c.own }) })) }));
  }
  for (const [rel, list] of groups(s.links, (l) => (l.columns.rel as string) || "@none")) {
    const cols = [...LS, ...schemas.columns("rels", rel)], body = `SET e.\`@pos\` = r.pos, e.\`@overflow\` = r.o, ${set("e", cols)}`;
    const row = (l: Item) => ({ p: l.path, t: l.target, pos: l.pos, o: l.overflow, ref: String(l.columns.to ?? "withheld"), c: l.columns, u: unitsFor(cols, l.columns) });
    await each(list.filter((l) => l.target).map(row), (rows) => run(`UNWIND $rows AS r MATCH (a:AixfConcept {\`@path\`: r.p}) MATCH (b:AixfConcept {\`@path\`: r.t}) CREATE (a)-[e:${q(rel)}]->(b) ${body}`, { rows }));
    await each(list.filter((l) => !l.target).map(row), (rows) => run(`UNWIND $rows AS r MATCH (a:AixfConcept {\`@path\`: r.p}) MERGE (b:AixfMissing {ref: r.ref}) CREATE (a)-[e:${q(rel)}]->(b) ${body}`, { rows }));
  }
  for (const k of ENTRY_KEYS) await each(s.entries[k], (part) => run(`UNWIND $rows AS r MATCH (a:AixfConcept {\`@path\`: r.p}) CREATE (a)-[:AixfHas]->(e:AixfEntry {key: $k, \`@pos\`: r.pos}) SET e.\`@overflow\` = r.o, ${set("e", specs(ENTRY[k]))}`, { k, rows: part.map((e) => ({ p: e.path, pos: e.pos, o: e.overflow, c: e.columns })) }));
}

export async function load(url: string): Promise<Store> {
  const run = cypher(url), files = new Map<string, Uint8Array>();
  for (const [p, b] of await run("MATCH (f:AixfFile) RETURN f.path, f.data")) files.set(p, Buffer.from(b, "base64"));
  const schemas = new Schemas(files), concepts: Concept[] = [], links: Item[] = [], entries = {} as Store["entries"];
  for (const [type] of await run("MATCH (n:AixfConcept) RETURN DISTINCT n.type")) {
    const own = schemas.columns("types", type);
    for (const [p, ns, body, o, c, w] of await run(`MATCH (n:AixfConcept) WHERE n.type = $type RETURN n.\`@path\`, n.\`@ns\`, n.\`@body\`, n.\`@overflow\`, ${get("n", CS)}, ${get("n", own)}`, { type }))
      concepts.push({ path: p, ns, body, overflow: o, staleAt: null, columns: back(CS, c), own: back(own, w) });
  }
  for (const [rel] of await run("MATCH (:AixfConcept)-[e]->() WHERE e.`@pos` IS NOT NULL RETURN DISTINCT type(e)")) {
    const cols = [...LS, ...schemas.columns("rels", rel)];
    for (const [p, pos, o, c, t] of await run(`MATCH (a:AixfConcept)-[e:${q(rel)}]->(b) RETURN a.\`@path\`, e.\`@pos\`, e.\`@overflow\`, ${get("e", cols)}, b.\`@path\``)) links.push({ path: p, pos, overflow: o, columns: back(cols, c), target: t });
  }
  for (const k of ENTRY_KEYS) { const cols = specs(ENTRY[k]); entries[k] = (await run(`MATCH (a:AixfConcept)-[:AixfHas]->(e:AixfEntry {key: $k}) RETURN a.\`@path\`, e.\`@pos\`, e.\`@overflow\`, ${get("e", cols)}`, { k })).map(([p, pos, o, c]) => ({ path: p, pos, overflow: o, columns: back(cols, c) })); }
  return { files, concepts, links, entries, warnings: [] };
}
