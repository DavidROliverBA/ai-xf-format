// H2: are declared values really in columns, and is anything in the overflow that §5 doesn't send there?
// Two steps, so that the judge is the independent implementation, not this loader:
//   bun audit.ts cases <original dir> <out json>            declared values, as H4 cases
//   bun audit.ts check <original dir> <judged jsonl> <pg|neo> <url>
import { parse } from "../../e13-canonical/canon";
import { CONCEPT, ENTRY_KEYS, LINK, readTree, Schemas, toStore } from "./bundle";
import { fromText, isMap, type Mapping, toText, type Value } from "./classify";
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
  cases.push({ id: p, fields: schemas.fields("types", ns, fm.type), yaml: toText(without(fm, STD)) ?? "{}" });
  if (Array.isArray(fm.links) && fm.links.every(isMap)) (fm.links as Mapping[]).forEach((l, n) => { linkCount++; cases.push({ id: `${p}#${n}`, fields: schemas.fields("rels", ns, String(l.rel)), yaml: toText(without(l, LK)) ?? "{}" }); });
}
if (step === "cases") { await Bun.write(file, JSON.stringify(cases)); console.log(cases.length, "records to judge"); process.exit(); }
const judged = new Map((await Bun.file(file).text()).trim().split("\n").map((l) => { const j = JSON.parse(l); return [j.id, j]; }));
const s = await (kind === "neo" ? neo : pg).load(url);
// Read back, a datetime column shows whole seconds and a decimal may be a float; the value is what is compared.
const norm = (v: Value): Value => (Array.isArray(v) ? v.map(norm) : typeof v === "string" ? (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v) ? v.replace(/\.\d+Z$/, "Z") : /^-?\d+(\.\d+)?$/.test(v) ? String(Number(v)) : v) : typeof v === "number" ? String(v) : v);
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
console.log(`${kind}: declared values in columns ${native}/${values}, links as rows or edges ${s.links.length}/${linkCount}, misplaced ${wrong}`); bad.slice(0, 15).forEach((x) => console.log("  ", x));
process.exit(native !== values || wrong || s.links.length !== linkCount ? 1 : 0);
