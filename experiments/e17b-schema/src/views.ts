// H9: give a database back the shape it had, from the bundle alone. Reads only vocab/types.json and vocab/rels.json
// (`origin`, `key`, `via`: PROPOSED-SCHEMA §2 and §3) and the store's own tables. It never sees the source database.
// One view per type, and one per rel that has an `origin` (a join table), in a schema called `again`.
import { posix } from "node:path";
import { Schemas, type Spec } from "./bundle";
import type { Field } from "./classify";

export interface Sql { all(q: string, p?: string[]): Promise<any[][]>; run(q: string, p?: string[]): Promise<unknown> }
type Via = { field: string; key: string; end?: string };
type Rel = { name: string; origin?: string; from?: string[]; to?: string[]; fields?: Field[]; via?: Via[] };
type Type = { name: string; origin?: string; fields?: Field[] };
const id = (n: string) => `"${n.replaceAll('"', '""')}"`, lit = (s: string) => `'${s.replaceAll("'", "''")}'`;

/** kind "duck": a decimal with no scale is held as text there, so the view reads it at the most digits any value has. */
export async function build(db: Sql, files: Map<string, Uint8Array>, kind: "pg" | "duck"): Promise<string[]> {
  const schemas = new Schemas(files), made: string[] = [], dec = new TextDecoder();
  const have = new Set((await db.all("select table_name from information_schema.tables")).map((r) => String(r[0])));
  await db.run("drop schema if exists again cascade"); await db.run("create schema again");
  for (const root of schemas.roots) {
    const read = (f: string) => { const b = files.get(posix.join(root.dir, "vocab", f)); return b ? JSON.parse(dec.decode(b)) : {}; };
    const types: Type[] = read("types.json").values ?? [], rels: Rel[] = read("rels.json").values ?? [], typeOf = new Map(types.map((t) => [t.name, t]));
    const cols = (kindOf: "types" | "rels", name: string) => new Map(schemas.columns(kindOf, name).map((s) => [s.col, s]));
    const column = async (table: string, s: Spec, alias: string) => {
      if (kind !== "duck" || s.type !== "decimal" || s.scale != null || s.list) return `${alias}.${id(s.col)}`;
      const [[n]] = await db.all(`select coalesce(max(len(split_part(${id(s.col)}, '.', 2))), 0) from ${id(table)}`) as [[number]];
      return `try_cast(${alias}.${id(s.col)} as DECIMAL(38, ${Math.min(Number(n), 18)}))`;
    };
    /** The value of one field of the concept at `path`: its own column, or, for a referring field, the key of the concept its link reaches. */
    const value = async (type: string, field: string, path: string, depth = 0): Promise<string> => {
      const table = `type:${type}`, s = cols("types", type).get(field);
      const own = s && have.has(table) ? `(select ${await column(table, s, "x")} from ${id(table)} x where x."@path" = ${path})` : "null";
      if (depth > 3) return own;
      for (const r of rels) if (!r.origin && r.from?.includes(type)) for (const v of r.via ?? []) if (v.field === field && r.to?.[0])
        return `coalesce(${own}, ${await value(r.to[0], v.key, `(select m."@target" from links m where m."@path" = ${path} and m.rel = ${lit(r.name)})`, depth + 1)})`;
      return own;
    };
    for (const t of types) {
      const fs = (t.fields ?? []).filter((f) => f.origin); if (!fs.length || !have.has(`type:${t.name}`)) continue;
      const list = []; for (const f of fs) list.push(`${await value(t.name, f.name, 'c."@path"')} as ${id(f.origin!)}`);
      await db.run(`create view again.${id(t.origin ?? t.name)} as select ${list.join(", ")} from ${id(`type:${t.name}`)} c`); made.push(t.origin ?? t.name);
    }
    for (const r of rels) {
      if (!r.origin || !r.from?.[0] || !r.to?.[0]) continue;
      const table = `rel:${r.name}`, own = cols("rels", r.name), list = [];
      for (const f of (r.fields ?? []).filter((x) => x.origin)) {
        const v = r.via?.find((x) => x.field === f.name), s = own.get(f.name);
        list.push(`${v ? await value(v.end === "from" ? r.from[0] : r.to[0], v.key, v.end === "from" ? 'l."@path"' : 'l."@target"') : s && have.has(table) ? await column(table, s, "r") : "null"} as ${id(f.origin!)}`);
      }
      const join = have.has(table) ? `left join ${id(table)} r on r."@path" = l."@path" and r."@pos" = l."@pos"` : "";
      await db.run(`create view again.${id(r.origin)} as select ${list.join(", ")} from links l ${join} where l.rel = ${lit(r.name)}`); made.push(r.origin);
    }
    void typeOf;
  }
  return made;
}
