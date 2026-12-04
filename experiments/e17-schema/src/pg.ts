// The records in Postgres: shared tables, plus a table per type for its declared fields.
import { createHash } from "node:crypto";
import { SQL } from "bun";
import { type Concept, CONCEPT, ENTRY, ENTRY_KEYS, type Item, LINK, Schemas, type Spec, specs, type Store } from "./bundle";
import type { Mapping } from "./classify";

const PG: Record<string, string> = { string: "text", integer: "bigint", number: "double precision", decimal: "numeric", boolean: "boolean", date: "date", datetime: "timestamptz" };
/** A quoted identifier. Postgres cuts names at 63 bytes, so a longer one gets a hash. */
export const id = (name: string) => {
  if (Buffer.byteLength(name) > 63) { let cut = name; while (Buffer.byteLength(cut) > 54) cut = cut.slice(0, -1); name = `${cut}_${createHash("sha256").update(name).digest("hex").slice(0, 8)}`; }
  return `"${name.replaceAll('"', '""')}"`;
};
const ddl = (s: Spec) => `${id(s.col)} ${PG[s.type]}${s.list ? "[]" : ""}`;
const read = (s: Spec) => {
  const one = (e: string) => (s.type === "datetime" ? `to_char(${e} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')` : s.type === "date" ? `to_char(${e}, 'YYYY-MM-DD')` : s.type === "decimal" ? `${e}::text` : e);
  return `${s.list ? `(select json_agg(${one("u.e")} order by u.o) from unnest(${id(s.col)}) with ordinality u(e, o))` : one(id(s.col))} as ${id(s.col)}`;
};
const KEY: Spec = { col: "@path", type: "string", list: false }, t = (col: string, type = "string"): Spec => ({ col, type, list: false });
const C = [KEY, t("@ns"), t("@body"), t("@overflow"), t("@stale_at", "datetime"), ...specs(CONCEPT)];
const L = [KEY, t("@pos", "integer"), t("@target"), t("@overflow"), ...specs(LINK)];
const E = (k: (typeof ENTRY_KEYS)[number]) => [KEY, t("@pos", "integer"), t("@overflow"), ...specs(ENTRY[k])];

export async function save(url: string, s: Store) {
  const sql = new SQL(url), run = (q: string, p: unknown[] = []) => sql.unsafe(q, p);
  const put = async (table: string, cols: Spec[], rows: Mapping[]) => {
    await run(`create table ${id(table)} (${cols.map(ddl).join(", ")})`);
    for (let i = 0; i < rows.length; i += 2000)
      await run(`insert into ${id(table)} select * from json_to_recordset($1::text::json) as x(${cols.map(ddl).join(", ")})`, [JSON.stringify(rows.slice(i, i + 2000))]);
  };
  const schemas = new Schemas(s.files);
  await run("create table files (path text primary key, data bytea not null)");
  for (const [p, b] of s.files) await run("insert into files values ($1, decode($2, 'base64'))", [p, Buffer.from(b).toString("base64")]);
  await put("concepts", C, s.concepts.map((c) => ({ "@path": c.path, "@ns": c.ns, "@body": c.body, "@overflow": c.overflow, "@stale_at": c.staleAt, ...c.columns })));
  await put("links", L, s.links.map(link));
  for (const k of ENTRY_KEYS) await put(k, E(k), s.entries[k].map((e) => ({ "@path": e.path, "@pos": e.pos, "@overflow": e.overflow, ...e.columns })));
  for (const type of new Set(s.concepts.map((c) => c.columns.type as string))) {
    const cols = schemas.columns("types", type);
    if (cols.length) await put(`type:${type}`, [KEY, ...cols], s.concepts.filter((c) => c.columns.type === type).map((c) => ({ "@path": c.path, ...c.own })));
  }
  for (const rel of new Set(s.links.map((l) => l.columns.rel as string))) {
    const cols = rel ? schemas.columns("rels", rel) : [];
    if (cols.length) await put(`rel:${rel}`, [KEY, t("@pos", "integer"), ...cols], s.links.filter((l) => l.columns.rel === rel).map((l) => ({ "@path": l.path, "@pos": l.pos, ...l.columns })));
  }
  for (const [tb, c] of [["concepts", "@path"], ["links", "@path"], ["links", "@target"]]) await run(`create index on ${id(tb!)} (${id(c!)})`);
  await run("analyze"); await sql.end();
}
const link = (l: Item): Mapping => ({ "@path": l.path, "@pos": l.pos, "@target": l.target ?? null, "@overflow": l.overflow, ...l.columns });

export async function load(url: string): Promise<Store> {
  const sql = new SQL(url);
  const get = async (table: string, cols: Spec[]): Promise<Mapping[]> =>
    (await sql.unsafe(`select row_to_json(x)::text as j from (select ${cols.map(read).join(", ")} from ${id(table)}) x`)).map((r: any) => JSON.parse(r.j));
  const files = new Map<string, Uint8Array>();
  for (const r of await sql.unsafe("select path, encode(data, 'base64') as b from files")) files.set(r.path, Buffer.from(r.b, "base64"));
  const schemas = new Schemas(files), data = (r: Mapping) => Object.fromEntries(Object.entries(r).filter(([k, v]) => !k.startsWith("@") && v !== null)) as Mapping;
  const item = (r: Mapping): Item => ({ path: r["@path"] as string, pos: r["@pos"] as number, target: (r["@target"] as string) ?? null, columns: data(r), overflow: r["@overflow"] as string | null });
  const concepts: Concept[] = (await get("concepts", C)).map((r) => ({ path: r["@path"] as string, ns: r["@ns"] as string, body: r["@body"] as string, overflow: r["@overflow"] as string | null, staleAt: r["@stale_at"] as string | null, columns: data(r), own: {} }));
  const at = new Map(concepts.map((c) => [c.path, c]));
  for (const type of new Set(concepts.map((c) => c.columns.type as string))) { const cols = schemas.columns("types", type); if (cols.length) for (const r of await get(`type:${type}`, [KEY, ...cols])) at.get(r["@path"] as string)!.own = data(r); }
  const links = (await get("links", L)).map(item), lat = new Map(links.map((l) => [`${l.path}\n${l.pos}`, l]));
  for (const rel of new Set(links.map((l) => l.columns.rel as string))) { const cols = rel ? schemas.columns("rels", rel) : []; if (cols.length) for (const r of await get(`rel:${rel}`, [KEY, t("@pos", "integer"), ...cols])) Object.assign(lat.get(`${r["@path"]}\n${r["@pos"]}`)!.columns, data(r)); }
  const entries = {} as Store["entries"]; for (const k of ENTRY_KEYS) entries[k] = (await get(k, E(k))).map(item);
  await sql.end();
  return { files, concepts, links, entries, warnings: [] };
}
