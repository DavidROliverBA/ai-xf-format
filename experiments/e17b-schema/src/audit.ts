// H2: are declared values really in columns, and is anything in the overflow that §5 doesn't send there?
// Two steps, so that the judge is the independent implementation, not this loader:
//   bun audit.ts cases <original dir> <out json>            declared values, as H4 cases
//   bun audit.ts check <original dir> <judged jsonl> <pg|neo|duck> <url or file>
// For Neo4j it also checks that every decimal the judge gives units for is held as that whole number (PROPOSED-SCHEMA §5).
// For DuckDB it reports how many decimals went to a text column (PLAN.md, amendment 1).
import { parse } from "../../e13-canonical/canon";
import { CONCEPT, ENTRY_KEYS, LINK, readTree, Schemas, toStore } from "./bundle";
import { fromText, isMap, type Mapping, toText, type Value } from "./classify";
import * as duck from "./duck";
import * as neo from "./neo";
import * as pg from "./pg";
const [step, dir, file, kind, url] = Bun.argv.slice(2) as [string, string, string, string, string];
const tree = readTree(dir), schemas = new Schemas(tree);
const STD = new Set([...CONCEPT.map((f) => f.name), "links", "usage_window", ...ENTRY_KEYS]), LK = new Set([...LINK.map((f) => f.name), "verified"]);
const without = (m: Mapping, drop: Set<string>) => Object.fromEntries(Object.entries(m).filter(([k]) => !drop.has(k))) as Mapping;
const cases: any[] = []; let linkCount = 0;
for (const [p, b] of tree) {
  if (!p.endsWith(".md") || /(^|\/)(index|log)\.md$/.test(p)) continue;
  let fm: Mapping; try { fm = parse(new TextDecoder().decode(b)).fm as Mapping; } catch { continue; }
  if (typeof fm.type !== "string" || !schemas.rootOf(p)) continue;
  const ns = schemas.rootOf(p)!.ns;
  cases.push({ id: p, fields: schemas.fields("types", ns, fm.type), yaml: toText(without(fm, STD)) ?? "{}\n" });
  if (Array.isArray(fm.links) && fm.links.every(isMap)) (fm.links as Mapping[]).forEach((l, n) => { linkCount++; cases.push({ id: `${p}#${n}`, fields: schemas.fields("rels", ns, String(l.rel)), yaml: toText(without(l, LK)) ?? "{}\n" }); });
}
if (step === "cases") { await Bun.write(file, JSON.stringify(cases)); console.log(cases.length, "records to judge"); process.exit(); }
const judged = new Map((await Bun.file(file).text()).trim().split("\n").map((l) => { const j = JSON.parse(l); return [j.id, j]; }));
const s = await (kind === "neo" ? neo : kind === "duck" ? duck : pg).load(url);
// Read back, a datetime column shows whole seconds and a decimal may have gained or lost zeros; the value is what is compared.
// Decimals are compared as text, digit for digit, so that a large amount cannot hide behind a rounded float.
const plain = (d: string) => { const m = /^(-?)0*(\d+?)(?:\.(\d*?)0*)?$/.exec(d)!; const t = `${m[2]}${m[3] ? `.${m[3]}` : ""}`; return (m[1] && /[1-9]/.test(t) ? "-" : "") + t; };
const norm = (v: Value): Value => (Array.isArray(v) ? v.map(norm) : typeof v === "string" ? (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v) ? v.replace(/\.\d+Z$/, "Z") : /^-?\d+(\.\d+)?$/.test(v) ? plain(v) : v) : typeof v === "number" ? String(v) : v);
let values = 0, native = 0, wrong = 0; const bad: string[] = [];
const one = (id: string, cols: Mapping, overflow: string | null, drop: Set<string>) => {
  const j = judged.get(id), got = without(cols, drop); if (!j) { bad.push(`no record ${id}`); wrong++; return; }
  for (const [k, v] of Object.entries(j.columns as Mapping)) { values++; if (Bun.deepEquals(norm(v), norm(got[k] ?? null))) native++; else bad.push(`${id} ${k}: ${JSON.stringify(v)} -> ${JSON.stringify(got[k])}`); }
  for (const k of Object.keys(got)) if (!(k in j.columns)) { wrong++; bad.push(`${id} ${k}: unexpected column`); }
  if (toText(without(fromText(overflow), drop)) !== j.overflow) { wrong++; bad.push(`${id} overflow: ${JSON.stringify(j.overflow)} -> ${JSON.stringify(toText(without(fromText(overflow), drop)))}`); }
};
for (const c of s.concepts) one(c.path, c.own, c.overflow, STD);
const stdLink = new Set([...LK, "resolved.by", "resolved.at", "resolved.outcome"]);
for (const l of s.links) one(`${l.path}#${l.pos}`, l.columns, l.overflow, stdLink);
let extra = "", unitsBad = 0;
if (kind === "neo") {
  const run = neo.cypher(url); let n = 0;
  for (const [rid, j] of judged) for (const [col, want] of Object.entries((j.units ?? {}) as Record<string, string | string[]>)) {
    n++; const [p, pos] = rid.split("#") as [string, string?];
    const q = pos === undefined ? "MATCH (x:AixfConcept {`@path`: $p})" : "MATCH (:AixfConcept {`@path`: $p})-[x]->() WHERE x.`@pos` = toInteger($pos)";
    const [row] = await run(`${q} WITH x[$col] AS v RETURN CASE WHEN v IS :: LIST<ANY> THEN [i IN v | toString(i)] ELSE toString(v) END, CASE WHEN v IS :: LIST<ANY> THEN all(i IN v WHERE i IS :: INTEGER) ELSE v IS :: INTEGER END`, { p, pos: pos ?? null, col });
    if (!row || row[1] !== true || !Bun.deepEquals(row[0], want)) { unitsBad++; bad.push(`${rid} ${col}: units ${JSON.stringify(want)} -> ${JSON.stringify(row)}`); }
  }
  extra = `, decimals with units held as whole numbers ${n - unitsBad}/${n}`;
}
if (kind === "duck") {
  const db = await duck.open(url); let text = 0;
  for (const [t, c] of await db.all("select table_name, column_name from information_schema.columns where column_name like '%@text'")) text += Number((await db.all(`select count(*) from ${duck.id(t)} where ${duck.id(c)} is not null`))[0]![0]);
  db.close(); extra = `, decimals with a scale held as text ${text}`;
}
console.log(`${kind}: declared values in columns ${native}/${values}, links as rows or edges ${s.links.length}/${linkCount}, misplaced ${wrong}${extra}`); bad.slice(0, 15).forEach((x) => console.log("  ", x));
process.exit(native !== values || wrong || unitsBad || s.links.length !== linkCount ? 1 : 0);
