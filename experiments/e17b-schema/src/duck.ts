// The records in DuckDB: the same shape as Postgres (shared tables, plus a table per type and per rel for declared
// fields), in one file with no server.
//
// DuckDB's exact decimal needs a fixed scale and holds at most 38 digits (PLAN.md, amendment 1). So a decimal field
// with a `scale` gets a DECIMAL(38, scale) column for the values that have units (PROPOSED-SCHEMA §5), and a text
// column beside it, `<name>@text`, for the values that do not. A decimal field with no `scale` is held as text.
import { DuckDBInstance } from "@duckdb/node-api";
import { type Concept, CONCEPT, ENTRY, ENTRY_KEYS, type Item, LINK, Schemas, type Spec, specs, type Store } from "./bundle";
import { type Mapping, unitsOf } from "./classify";

export const id = (name: string) => `"${name.replaceAll('"', '""')}"`;
const TEXT = "@text";
const exact = (s: Spec) => s.type === "decimal" && s.scale != null;
const DUCK: Record<string, string> = { string: "VARCHAR", integer: "BIGINT", number: "DOUBLE", decimal: "VARCHAR", boolean: "BOOLEAN", date: "DATE", datetime: "TIMESTAMPTZ" };
const typeOf = (s: Spec) => `${exact(s) ? `DECIMAL(38,${s.scale})` : DUCK[s.type]}${s.list ? "[]" : ""}`;
/** The columns a spec needs: one, or two for an exact decimal. */
const phys = (s: Spec): { name: string; type: string }[] => (exact(s) ? [{ name: s.col, type: typeOf(s) }, { name: s.col + TEXT, type: `VARCHAR${s.list ? "[]" : ""}` }] : [{ name: s.col, type: typeOf(s) }]);
const KEY: Spec = { col: "@path", type: "string", list: false }, t = (col: string, type = "string"): Spec => ({ col, type, list: false });
const C = [KEY, t("@ns"), t("@body"), t("@overflow"), t("@stale_at", "datetime"), ...specs(CONCEPT)];
const L = [KEY, t("@pos", "integer"), t("@target"), t("@overflow"), ...specs(LINK)];
const E = (k: (typeof ENTRY_KEYS)[number]) => [KEY, t("@pos", "integer"), t("@overflow"), ...specs(ENTRY[k])];

export async function open(path: string) {
  const db = await DuckDBInstance.create(path), c = await db.connect();
  await c.run("SET TimeZone = 'UTC'");
  const all = async (q: string, p: string[] = []): Promise<any[][]> => { const s = await c.prepare(q); p.forEach((v, i) => s.bindVarchar(i + 1, v)); return (await s.runAndReadAll()).getRows(); };
  return { run: (q: string, p: string[] = []) => all(q, p).then(() => {}), all, close: () => { c.closeSync(); db.closeSync(); } };
}

/** One record as DuckDB takes it: an exact decimal goes to its number column when it has units, else to its text column. */
function place(cols: Spec[], r: Mapping): Mapping {
  const out: Mapping = {};
  for (const s of cols) {
    const v = r[s.col] ?? null;
    if (!exact(s)) { out[s.col] = v; continue; }
    const fits = v !== null && (s.list ? (v as string[]) : [v as string]).every((x) => { const u = unitsOf(x, s.scale!); return u !== null && u !== "many"; });
    out[s.col] = fits ? v : null; out[s.col + TEXT] = fits ? null : v;
  }
  return out;
}

export async function save(path: string, s: Store) {
  const db = await open(path);
  const put = async (table: string, cols: Spec[], rows: Mapping[]) => {
    const ph = cols.flatMap(phys);
    await db.run(`create table ${id(table)} (${ph.map((p) => `${id(p.name)} ${p.type}`).join(", ")})`);
    const shape = JSON.stringify([Object.fromEntries(ph.map((p) => [p.name, p.type]))]);
    for (let i = 0; i < rows.length; i += 2000)
      await db.run(`insert into ${id(table)} select ${ph.map((p) => `r.${id(p.name)}`).join(", ")} from (select unnest(from_json($1::json, $2)) as r)`, [JSON.stringify(rows.slice(i, i + 2000).map((r) => place(cols, r))), shape]);
  };
  const schemas = new Schemas(s.files);
  await db.run("create table files (path VARCHAR primary key, data BLOB not null)");
  for (const [p, b] of s.files) await db.run("insert into files values ($1, from_base64($2))", [p, Buffer.from(b).toString("base64")]);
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
  db.close();
}
const link = (l: Item): Mapping => ({ "@path": l.path, "@pos": l.pos, "@target": l.target ?? null, "@overflow": l.overflow, ...l.columns });

/** A zoned timestamp as DuckDB prints it in UTC (`2026-09-21 07:00:00.5+00`), as whole seconds ending Z. */
const stamp = (v: string) => `${v.slice(0, 10)}T${v.slice(11, 19)}Z`;
const read = (s: Spec) => {
  const txt = (e: string) => `cast(${e} as VARCHAR${s.list ? "[]" : ""})`, c = id(s.col);
  if (exact(s)) return `coalesce(${txt(c)}, ${id(s.col + TEXT)}) as ${c}`;
  return `${s.type === "datetime" || s.type === "date" ? txt(c) : c} as ${c}`;
};
const fix = (cols: Spec[], r: Mapping): Mapping => { for (const s of cols) if (s.type === "datetime" && r[s.col] != null) r[s.col] = s.list ? (r[s.col] as string[]).map(stamp) : stamp(r[s.col] as string); return r; };

export async function load(path: string): Promise<Store> {
  const db = await open(path);
  const get = async (table: string, cols: Spec[]): Promise<Mapping[]> =>
    (await db.all(`select cast(to_json(x) as VARCHAR) from (select ${cols.map(read).join(", ")} from ${id(table)}) x`)).map((r) => fix(cols, JSON.parse(r[0])));
  const files = new Map<string, Uint8Array>();
  for (const [p, b] of await db.all("select path, to_base64(data) from files")) files.set(p, Buffer.from(b, "base64"));
  const schemas = new Schemas(files), data = (r: Mapping) => Object.fromEntries(Object.entries(r).filter(([k, v]) => !k.startsWith("@") && v !== null)) as Mapping;
  const item = (r: Mapping): Item => ({ path: r["@path"] as string, pos: r["@pos"] as number, target: (r["@target"] as string) ?? null, columns: data(r), overflow: r["@overflow"] as string | null });
  const concepts: Concept[] = (await get("concepts", C)).map((r) => ({ path: r["@path"] as string, ns: r["@ns"] as string, body: r["@body"] as string, overflow: r["@overflow"] as string | null, staleAt: r["@stale_at"] as string | null, columns: data(r), own: {} }));
  const at = new Map(concepts.map((c) => [c.path, c]));
  for (const type of new Set(concepts.map((c) => c.columns.type as string))) { const cols = schemas.columns("types", type); if (cols.length) for (const r of await get(`type:${type}`, [KEY, ...cols])) at.get(r["@path"] as string)!.own = data(r); }
  const links = (await get("links", L)).map(item), lat = new Map(links.map((l) => [`${l.path}\n${l.pos}`, l]));
  for (const rel of new Set(links.map((l) => l.columns.rel as string))) { const cols = rel ? schemas.columns("rels", rel) : []; if (cols.length) for (const r of await get(`rel:${rel}`, [KEY, t("@pos", "integer"), ...cols])) Object.assign(lat.get(`${r["@path"]}\n${r["@pos"]}`)!.columns, data(r)); }
  const entries = {} as Store["entries"]; for (const k of ENTRY_KEYS) entries[k] = (await get(k, E(k))).map(item);
  db.close();
  return { files, concepts, links, entries, warnings: [] };
}
