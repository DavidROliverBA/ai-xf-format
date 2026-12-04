// H7: guess column types from version 1, then load version 2.   bun infer.ts <v1 dir> <v2 dir>
// Fixed before the holdout was opened. The guess is generous: the most specific type that at least 80% of the
// non-empty version 1 values fit. A declared field with a value in version 2 counts as wrong when
//   (a) version 1 gave nothing to guess from,
//   (b) a version 2 value that follows the schema does not fit the guess, or
//   (c) the guess is plain text (or not a list) and the schema says otherwise.
import { parse } from "../../e13-canonical/canon";
import { readTree, Schemas } from "./bundle";
import { type Field, isEmpty, isMap, type Mapping, split, type Value } from "./classify";
const [v1, v2] = Bun.argv.slice(2).map(readTree) as [Map<string, Uint8Array>, Map<string, Uint8Array>];
const fits = (type: string, list: boolean, v: Value) => split([{ name: "v", type, list }], { v }).warnings.length === 0;
type Slot = { field: Field; values: Value[] };
function gather(tree: Map<string, Uint8Array>) {
  const s = new Schemas(tree), out = new Map<string, Slot>();
  for (const [p, b] of tree) {
    if (!p.endsWith(".md") || /(^|\/)(index|log)\.md$/.test(p)) continue;
    let fm: Mapping; try { fm = parse(new TextDecoder().decode(b)).fm as Mapping; } catch { continue; }
    if (typeof fm.type !== "string") continue;
    const add = (key: string, field: Field, v: Value | undefined) => { const x = out.get(key) ?? { field, values: [] }; out.set(key, x); if (v !== undefined && !isEmpty(v)) x.values.push(v); };
    for (const f of s.fields("types", s.rootOf(p)!.ns, fm.type)) {
      if (f.type !== "map") add(`${fm.type}.${f.name}`, f, fm[f.name]);
      else for (const g of f.fields ?? []) add(`${fm.type}.${f.name}.${g.name}`, g, isMap(fm[f.name]) ? (fm[f.name] as Mapping)[g.name] : undefined);
    }
  }
  return out;
}
const a = gather(v1), b = gather(v2), ORDER = ["boolean", "integer", "number", "date", "datetime", "decimal", "string"];
let total = 0; const wrong: string[] = []; const why = { a: 0, b: 0, c: 0 };
for (const [key, { field, values }] of b) {
  if (!values.length) continue; total++;
  const seen = a.get(key)?.values ?? []; if (!seen.length) { why.a++; wrong.push(`${key}: not seen in version 1`); continue; }
  const list = seen.filter(Array.isArray).length * 2 > seen.length;
  const type = ORDER.find((t) => (t !== "decimal" || seen.some((v) => /\./.test(String(v)))) && seen.filter((v) => fits(t, list, v)).length >= 0.8 * seen.length) ?? "string";
  const broken = values.find((v) => fits(field.type, !!field.list, v) && !fits(type, list, v));
  if (broken !== undefined) { why.b++; wrong.push(`${key}: guessed ${type}${list ? "[]" : ""}, schema ${field.type}${field.list ? "[]" : ""}, refuses ${JSON.stringify(broken)}`); }
  else if ((type === "string" && field.type !== "string") || (list !== !!field.list)) { why.c++; wrong.push(`${key}: guessed ${type}${list ? "[]" : ""}, schema ${field.type}${field.list ? "[]" : ""}`); }
}
console.log(`guessed wrongly ${wrong.length}/${total} declared fields (${Math.round((100 * wrong.length) / total)}%): not seen ${why.a}, refuses a valid value ${why.b}, type lost ${why.c}`); wrong.forEach((x) => console.log("  ", x));
