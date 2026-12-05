// DATABASE-EXPORT.md: any Postgres database as an AI-XF bundle, from its catalogue and rows alone.
//   bun dbexport.ts <url> <namespace> <out dir> [--leave-out table,table.column]
import { createHash } from "node:crypto";
import { SQL } from "bun";
import { serialise } from "../../e13-canonical/canon";
import { writeTree } from "./bundle";
import type { Field, Mapping, Value } from "./classify";

export interface Col { name: string; num: number; base: string; array: boolean; values?: string[]; definition: string; field: Field; coarse: boolean }
export interface Fk { cols: string[]; table: string; refs: string[]; rel: string }
export interface Table { name: string; sql: string; cols: Col[]; pk: string[]; fks: Fk[]; join: boolean; rel?: string }
export const connect = (url: string) => new SQL(url, { max: 1 });
const q = (s: string) => `"${s.replaceAll('"', '""')}"`;
const kebab = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export async function plan(sql: SQL, ns: string, leaveOut: string[] = []): Promise<{ tables: Table[]; noKey: string[] }> {
  await sql.unsafe("set timezone = 'UTC'"); await sql.unsafe("set datestyle = 'ISO'");
  const rel = await sql.unsafe(`select c.oid::int as oid, n.nspname as s, c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and not c.relispartition and n.nspname !~ '^pg_' and n.nspname <> 'information_schema' order by n.nspname collate "C", c.relname collate "C"`);
  const nameOf = new Map<number, string>(rel.map((r: any) => [r.oid, r.s === "public" ? r.t : `${r.s}.${r.t}`]));
  const tables: Table[] = [], noKey: string[] = [];
  for (const r of rel) {
    const name = nameOf.get(r.oid)!; if (leaveOut.includes(name)) continue;
    const cols = (await sql.unsafe(`with recursive b(num, name, typ, descr, tm) as (
        select a.attnum, a.attname, a.atttypid, col_description(a.attrelid, a.attnum), a.atttypmod from pg_attribute a where a.attrelid = ${r.oid} and a.attnum > 0 and not a.attisdropped
        union all select b.num, b.name, t.typbasetype, b.descr, case when b.tm = -1 then t.typtypmod else b.tm end from b join pg_type t on t.oid = b.typ where t.typtype = 'd')
      select b.num::int, b.name, b.descr, b.tm::int as tm, coalesce(e.typname, t.typname) as base, t.typcategory = 'A' as arr,
        (select json_agg(l.enumlabel order by l.enumsortorder) from pg_enum l where l.enumtypid = coalesce(e.oid, t.oid))::text as vals
      from b join pg_type t on t.oid = b.typ left join pg_type e on e.oid = t.typelem and t.typcategory = 'A' where t.typtype <> 'd' order by b.num`)).filter((c: any) => !leaveOut.includes(`${name}.${c.name}`));
    const cons = await sql.unsafe(`select contype as k, conkey::int[]::text as cols, confrelid::int as ref, confkey::int[]::text as refs from pg_constraint where conrelid = ${r.oid} and contype in ('p', 'f') order by conkey`);
    const nums = (t: string) => t.slice(1, -1).split(",").map(Number), at = (n: number) => cols.find((c: any) => c.num === n)?.name as string;
    const pk = cons.find((c: any) => c.k === "p"); if (!pk) { noKey.push(name); continue; }
    const T: Table = { name, sql: `${q(r.s)}.${q(r.t)}`, pk: nums(pk.cols).map(at), fks: [], join: false, cols: [] };
    for (const c of cons) if (c.k === "f" && nameOf.has(c.ref)) {
      const refs = (await sql.unsafe(`select attnum::int as n, attname as a from pg_attribute where attrelid = ${c.ref}`)), keys = nums(c.refs).map((n) => refs.find((x: any) => x.n === n).a);
      const names = nums(c.cols).map(at); if (names.every(Boolean)) T.fks.push({ cols: names, table: nameOf.get(c.ref)!, refs: keys, rel: "" });
    }
    for (const c of cols) {
      const base = c.base as string; let type = "string", coarse = false, array = c.arr as boolean, scale: number | undefined;
      if (array) { const [x] = await sql.unsafe(`select exists(select 1 from ${T.sql} where array_ndims(${q(c.name)}) > 1 or array_position(${q(c.name)}, null) is not null) as bad`); if (x.bad) { array = false; coarse = true; } }
      if (!coarse) switch (base) {
        case "int2": case "int4": type = "integer"; break;
        case "int8": { const e = array ? `(select max(abs(v::numeric)) from unnest(${q(c.name)}) v)` : `abs(${q(c.name)}::numeric)`, [x] = await sql.unsafe(`select coalesce(max(${e}) <= 9007199254740991, true) as ok from ${T.sql}`); type = x.ok ? "integer" : "decimal"; if (!x.ok) scale = 0; break; }
        case "numeric": { type = "decimal"; const s = c.tm >= 4 ? (c.tm - 4) & 0xffff : -1; if (s >= 0 && s <= 18) scale = s; break; }   // numeric(p, s) keeps its scale in the type modifier
        case "float4": case "float8": type = "number"; break;
        case "bool": type = "boolean"; break;
        case "date": type = "date"; break;
        case "timestamptz": type = "datetime"; break;
        case "text": case "varchar": case "bpchar": case "name": case "citext": break;
        default: coarse = !c.vals;
      }
      const values = c.vals ? JSON.parse(c.vals) : undefined, definition = c.descr ?? c.name;
      T.cols.push({ name: c.name, num: c.num, base, array, values, definition, coarse, field: { name: `x-${ns}-${c.name}`, type, ...(array ? { list: true } : {}), ...(values ? { values } : {}), ...(scale !== undefined ? { scale } : {}), ...(T.pk.includes(c.name) ? { key: true } : {}), origin: c.name, definition } });
    }
    tables.push(T);
  }
  const known = new Set(tables.map((t) => t.name)), used = new Map<string, number>(), referred = new Set(tables.flatMap((t) => t.fks.map((k) => k.table)));
  const unique = (n: string) => { const c = (used.get(n) ?? 0) + 1; used.set(n, c); return c > 1 ? `${n}-${c}` : n; };
  for (const t of tables) {
    t.fks = t.fks.filter((k) => known.has(k.table));
    const key = [...t.pk].sort().join("\n");
    t.join = t.fks.length === 2 && !referred.has(t.name) && [...t.fks[0]!.cols, ...t.fks[1]!.cols].sort().join("\n") === key;
    if (t.join) t.rel = unique(kebab(t.name));
    else for (const k of t.fks) k.rel = unique(kebab(`${t.name}-${k.cols.map((c) => c.replace(/_id$/, "")).join("-")}`));
  }
  return { tables, noKey };
}

export type Row = Record<string, string | string[] | null>;
/** Every value as Postgres prints it; arrays as lists of their printed items. */
export async function rows(sql: SQL, t: Table, lists = true): Promise<Row[]> {
  const cols = t.cols.map((c) => `${c.array && lists ? `to_json(${q(c.name)}::text[])` : `${q(c.name)}::text`} as ${q(c.name)}`).join(", ");
  return (await sql.unsafe(`select row_to_json(x)::text as j from (select ${cols} from ${t.sql}) x`)).map((r: any) => JSON.parse(r.j));
}
export const conceptId = (table: string, key: string[]) =>
  `${(kebab(`${table}-${key.join("-")}`).slice(0, 40).replace(/-+$/, "") || "row")}-${createHash("sha256").update(JSON.stringify([table, key])).digest("hex").slice(0, 12)}`;
const pathOf = (table: string, id: string) => `${table}/${id}.md`;

function value(type: string, v: string): Value {
  if (type === "integer") return Number(v);
  if (type === "number") return /^-?[0-9.]+(e[-+]?\d+)?$/.test(v) ? Number(v) : v;
  if (type === "boolean") return v === "true" || v === "t";
  if (type === "datetime") { const m = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d(?:\.\d+)?)\+00$/.exec(v); return m ? `${m[1]}T${m[2]}Z` : v; }
  return v;
}
const cell = (c: Col, v: string | string[]): Value => (Array.isArray(v) ? v.map((x) => value(c.field.type, x)) : value(c.field.type, v));

export async function exportDb(url: string, ns: string, leaveOut: string[], at: string) {
  const sql = connect(url), { tables, noKey } = await plan(sql, ns, leaveOut), tree = new Map<string, Uint8Array>(), enc = new TextEncoder();
  const put = (p: string, s: string) => tree.set(`${ns}/${p}`, enc.encode(s)), data = new Map<string, Row[]>();
  for (const t of tables) data.set(t.name, await rows(sql, t));
  await sql.end();
  const by = new Map(tables.map((t) => [t.name, t])), idOf = (t: Table, r: Row) => conceptId(t.name, t.pk.map((c) => r[c] as string));
  const ref = new Map<string, Map<string, string>>();   // a foreign key may name any unique columns, not only the primary key
  const look = (k: Fk, r: Row): string | null => {
    const want = k.cols.map((c) => r[c]); if (want.some((v) => v === null)) return null;
    const slot = `${k.table}\n${k.refs.join("\n")}`; let m = ref.get(slot);
    if (!m) { m = new Map(data.get(k.table)!.map((x) => [JSON.stringify(k.refs.map((c) => x[c])), idOf(by.get(k.table)!, x)])); ref.set(slot, m); }
    return m.get(JSON.stringify(want)) ?? null;
  };
  const extra = new Map<string, Mapping[]>();
  for (const t of tables.filter((x) => x.join)) for (const r of data.get(t.name)!) {
    const [a, b] = t.fks.map((k) => look(k, r)) as [string, string], l: Mapping = { rel: t.rel!, to: b };
    for (const c of t.cols) if (!t.pk.includes(c.name) && r[c.name] !== null) l[c.field.name] = cell(c, r[c.name]!);
    (extra.get(a) ?? extra.set(a, []).get(a)!).push(l);
  }
  const where = new Map<string, string>();
  for (const t of tables) if (!t.join) for (const r of data.get(t.name)!) where.set(idOf(t, r), pathOf(t.name, idOf(t, r)));
  let concepts = 0;
  for (const t of tables) if (!t.join) for (const r of data.get(t.name)!) {
    const id = idOf(t, r), title = ["title", "name"].map((n) => r[n]).find((v) => typeof v === "string" && v.trim()) as string | undefined;
    const fm: Mapping = { type: t.name, id, title: title ?? id, generated: { by: "process:db-export", at }, status: "stable" }, links: Mapping[] = [], gone = new Set<string>();
    for (const k of t.fks) { const to = look(k, r); if (to) { links.push({ rel: k.rel, to }); k.cols.forEach((c) => gone.add(c)); } }
    links.push(...(extra.get(id) ?? []));
    for (const c of t.cols) if (!gone.has(c.name) && r[c.name] !== null) fm[c.field.name] = cell(c, r[c.name]!);
    if (links.length) fm.links = links;
    const body = links.length ? `## Related\n\n${[...new Set(links.map((l) => l.to as string))].map((x) => `- [${x}](../${where.get(x)!.split("/").map(encodeURIComponent).join("/")})`).join("\n")}\n` : "";
    put(pathOf(t.name, id), serialise(fm as never, body)); concepts++;
  }
  const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`, fieldOf = (t: Table, col: string) => t.cols.find((c) => c.name === col)!.field.name;
  const types = tables.filter((t) => !t.join).map((t) => ({ name: t.name, definition: `A row of ${t.name}.`, fields: t.cols.map((c) => c.field) }));
  const rels = tables.flatMap((t): object[] => t.join
    ? [{ name: t.rel, inverse: `${t.rel}-of`, origin: t.name, definition: `A row of ${t.name}.`, from: [t.fks[0]!.table], to: [t.fks[1]!.table], fields: t.cols.map((c) => c.field),
        via: t.fks.flatMap((k, n) => k.cols.map((c, i) => ({ field: fieldOf(t, c), key: fieldOf(by.get(k.table)!, k.refs[i]!), end: n ? "to" : "from" }))) }]
    : t.fks.map((k) => ({ name: k.rel, inverse: `${k.rel}-of`, definition: `${t.name}.${k.cols.join(", ")}`, from: [t.name], to: [k.table], max: 1,
        via: k.cols.map((c, i) => ({ field: fieldOf(t, c), key: fieldOf(by.get(k.table)!, k.refs[i]!) })) })));
  put("vocab/types.json", json({ version: 1, values: types })); put("vocab/rels.json", json({ version: 1, values: rels }));
  put("manifest.ai-xf.yaml", `ai-xf: "0.4"\nname: ${ns}\nnamespace: ${ns}\ndescription: Exported from a database.\nproducer: process:db-export\ngenerated: ${at}\nconformance: 3\nvocabularies:\n  types: ./vocab/types.json\n  rels: ./vocab/rels.json\n`);
  put("index.md", `---\nokf_version: "0.3"\ntitle: ${ns}\ndescription: Exported from a database.\n---\n\n# ${ns}\n\n${types.map((t) => `- ${t.name}`).join("\n")}\n`);
  const coarse = tables.flatMap((t) => t.cols.filter((c) => c.coarse).map((c) => `${t.name}.${c.name} (${c.base}${c.array ? "[]" : ""})`));
  return { tree, report: { concepts, tables: tables.length, noKey, coarse, leftOut: leaveOut } };
}

if (import.meta.main) {
  const [url, ns, out, flag, list] = Bun.argv.slice(2) as [string, string, string, string?, string?];
  const r = await exportDb(url, ns, flag === "--leave-out" ? list!.split(",") : [], "2026-12-04T00:00:00Z");
  writeTree(out, r.tree); console.log(JSON.stringify(r.report));
}
