// A directory of bundles <-> the records every store holds (PROPOSED-SCHEMA.md §4 and §6).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join as pjoin, posix } from "node:path";
import { parse as parseYaml } from "yaml";
import { parse, serialise } from "../../e13-canonical/canon";
import { type Field, fromText, instant, isMap, join, type Mapping, scaleOf, split, toText, type Value } from "./classify";

export interface Spec { col: string; type: string; list: boolean; scale?: number | null }
export interface Item { path: string; pos: number; columns: Mapping; overflow: string | null; target?: string | null }
export interface Concept { path: string; ns: string; columns: Mapping; own: Mapping; body: string; overflow: string | null; staleAt: string | null }
export interface Store { files: Map<string, Uint8Array>; concepts: Concept[]; links: Item[]; entries: Record<EntryKey, Item[]>; warnings: string[] }
export type EntryKey = "verified" | "sources" | "media";
export const ENTRY_KEYS: EntryKey[] = ["verified", "sources", "media"];

const f = (type: string, ...names: string[]): Field[] => names.map((name) => ({ name, type }));
const map = (name: string, ...fields: Field[]): Field => ({ name, type: "map", fields });
// The standard single-value fields, and the keys SPEC Appendix D.3 lists for each kind of entry.
export const CONCEPT: Field[] = [...f("string", "type", "id", "title", "description", "resource", "status", "superseded_by"), ...f("datetime", "stale_after"),
  { name: "tags", type: "string", list: true }, { name: "aliases", type: "string", list: true },
  map("generated", ...f("string", "by"), ...f("datetime", "at")), map("provenance", ...f("string", "confidence", "source"))];
export const LINK: Field[] = [...f("string", "rel", "to", "note", "by", "state"), ...f("datetime", "at"), ...f("integer", "withheld"),
  map("resolved", ...f("string", "by", "outcome"), ...f("datetime", "at"))];
export const ENTRY: Record<EntryKey, Field[]> = {
  verified: [...f("string", "by"), ...f("datetime", "at")],
  sources: [...f("string", "id", "resource", "title", "author"), ...f("datetime", "last_modified"), ...f("integer", "usage_count", "withheld")],
  media: f("string", "uri", "hash", "type", "describes"),
};
const STANDARD = new Set([...CONCEPT.map((x) => x.name), "links", "usage_window", ...ENTRY_KEYS]);
const LINK_KEYS = new Set([...LINK.map((x) => x.name), "verified"]);

export const specs = (fields: Field[]): Spec[] => fields.flatMap((x) =>
  x.type === "map" ? (x.fields ?? []).filter((s) => s.type !== "map").map((s) => ({ col: `${x.name}.${s.name}`, type: s.type, list: !!s.list, scale: scaleOf(s) })) : [{ col: x.name, type: x.type, list: !!x.list, scale: scaleOf(x) }])
  .filter((s) => ["string", "integer", "number", "decimal", "boolean", "date", "datetime"].includes(s.type))
  .filter((s, i, a) => a.findIndex((x) => x.col === s.col) === i);

// --- schemas -------------------------------------------------------------------------------------

const decode = (b: Uint8Array) => new TextDecoder().decode(b);
const yamlOf = (b?: Uint8Array): Mapping => { try { const v = b && parseYaml(decode(b), { schema: "core", version: "1.2" }); return isMap(v) ? v : {}; } catch { return {}; } };
const bytes = (a: string, b: string) => Buffer.compare(Buffer.from(a), Buffer.from(b));

export class Schemas {
  readonly roots: { dir: string; ns: string }[] = [];
  private fed: { types?: any; rels?: any } = {};
  private own = new Map<string, { types?: any; rels?: any }>();
  private order: string[];
  constructor(private files: Map<string, Uint8Array>) {
    const man = yamlOf(files.get("federation.ai-xf.yaml"));
    this.fed = this.vocab("", man);
    for (const p of files.keys()) if (posix.basename(p) === "manifest.ai-xf.yaml") {
      const m = yamlOf(files.get(p)), dir = posix.dirname(p) === "." ? "" : posix.dirname(p), ns = String(m.namespace ?? m.name ?? dir);
      this.roots.push({ dir, ns }); this.own.set(ns, this.vocab(dir, m));
    }
    const first = Array.isArray(man.precedence) ? man.precedence.map(String) : [];
    this.order = [...new Set([...first.filter((n) => this.own.has(n)), ...[...this.own.keys()].sort(bytes)])];
  }
  private vocab(dir: string, man: Mapping) {
    const out: { types?: any; rels?: any } = {}, v = man.vocabularies;
    if (isMap(v)) for (const k of ["types", "rels"] as const) if (typeof v[k] === "string" && !/^[a-z]+:/i.test(v[k] as string)) {
      const b = this.files.get(posix.join(dir, v[k] as string));
      try { if (b) out[k] = JSON.parse(decode(b)); } catch {}
    }
    return out;
  }
  rootOf(path: string) {
    return this.roots.filter((r) => r.dir === "" || path.startsWith(`${r.dir}/`)).sort((a, b) => b.dir.length - a.dir.length)[0] ?? null;
  }
  federationOrder(ns: string) { return this.order.filter((n) => n !== ns); }
  private declared(kind: "types" | "rels", ns: string, name: string): Field[] {
    const find = (d: any) => (Array.isArray(d?.values) ? d.values.find((v: any) => v?.name === name) : undefined);
    const own = this.own.get(ns)?.[kind], hit = find(own) ?? find(this.fed[kind]);
    const ok = (l: unknown): Field[] => (Array.isArray(l) ? l.filter((x) => x && typeof x.name === "string" && !x.name.includes(".")) : []);
    const std = kind === "types" ? STANDARD : LINK_KEYS, shared = kind === "types" ? [...ok(own?.fields), ...ok(this.fed.types?.fields)] : [];
    const all = [...ok(hit?.fields), ...shared].filter((x) => !std.has(x.name));
    return all.filter((x, i) => all.findIndex((y) => y.name === x.name) === i);
  }
  /** §4: one column per field in a shared store. The federation's declaration wins, then the first bundle's. */
  fields(kind: "types" | "rels", ns: string, name: string): Field[] {
    return this.declared(kind, ns, name).map((x) => {
      for (const n of ["", ...this.order]) { const w = this.declared(kind, n, name).find((y) => y.name === x.name); if (w) return { ...x, type: w.type, list: w.list, fields: w.fields, scale: w.scale }; }
      return x;
    });
  }
  /** Every column the store has for a type or rel, over all bundles. */
  columns(kind: "types" | "rels", name: string): Spec[] { return specs(this.order.flatMap((ns) => this.fields(kind, ns, name))); }
}

// --- reading -------------------------------------------------------------------------------------

export function readTree(root: string): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>();
  const walk = (d: string) => { for (const e of readdirSync(pjoin(root, d), { withFileTypes: true })) if (e.name !== ".git" && e.name !== "__pycache__" && e.name !== ".DS_Store") { const p = d ? `${d}/${e.name}` : e.name; e.isDirectory() ? walk(p) : out.set(p, readFileSync(pjoin(root, p))); } };
  walk("");
  return out;
}

const KEBAB = /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/;
/** SPEC §6.1 and §9.2. */
function resolver(schemas: Schemas, cs: { path: string; ns: string; fm: Mapping }[], okf: (ns: string) => boolean) {
  const ids = new Map<string, string>(), aliases = new Map<string, string>(), paths = new Set(cs.map((c) => c.path));
  for (const c of cs) {
    if (typeof c.fm.id === "string") ids.set(`${c.ns}/${c.fm.id}`, c.path);
    for (const a of Array.isArray(c.fm.aliases) ? c.fm.aliases : []) if (!aliases.has(`${c.ns}/${a}`)) aliases.set(`${c.ns}/${a}`, c.path);
  }
  return (from: { path: string; ns: string }, to: string): string | null => {
    const dir = schemas.rootOf(from.path)!.dir;
    const q = to.startsWith("ai-xf://") ? to.slice(8) : null;
    if (q === null && (to.endsWith(".md") || /^\.{0,2}\//.test(to))) {
      let t = to; try { t = decodeURIComponent(to); } catch {}
      const inside = (p: string) => (paths.has(p) && schemas.rootOf(p)!.ns === from.ns ? p : null);
      if (t.startsWith("/")) return inside(posix.join(dir, t.slice(1)));
      return inside(posix.join(posix.dirname(from.path), t)) ?? (okf(from.ns) ? null : inside(posix.join(dir, t)));
    }
    const ref = q ?? (KEBAB.test(to) ? to : null);
    if (ref !== null) return ref.startsWith(`${from.ns}/`) ? null : ids.get(ref) ?? aliases.get(ref) ?? null;
    const others = schemas.federationOrder(from.ns);
    for (const [ns, m] of [[from.ns, ids], [from.ns, aliases], ...others.map((n) => [n, ids]), ...others.map((n) => [n, aliases])] as [string, Map<string, string>][]) { const p = m.get(`${ns}/${to}`); if (p) return p; }
    return null;
  };
}

export function toStore(tree: Map<string, Uint8Array>): Store {
  const schemas = new Schemas(tree), s: Store = { files: new Map(), concepts: [], links: [], entries: { verified: [], sources: [], media: [] }, warnings: [] };
  const cs: { path: string; ns: string; fm: Mapping; body: string }[] = [];
  for (const [path, data] of tree) {
    const root = path.endsWith(".md") && !/^(index|log)\.md$/.test(posix.basename(path)) ? schemas.rootOf(path) : null;
    let c: { fm: Mapping; body: string } | null = null;
    if (root) try { c = parse(decode(data)) as never; } catch {}
    if (c && typeof c.fm.type === "string" && c.fm.type) cs.push({ path, ns: root!.ns, ...c }); else s.files.set(path, data);
  }
  const okf = (ns: string) => { const r = schemas.roots.find((x) => x.ns === ns)!, b = tree.get(posix.join(r.dir, "index.md")); if (!b) return false; try { return Number((parse(decode(b)).fm as Mapping).okf_version) > 0.2; } catch { return false; } };
  const resolve = resolver(schemas, cs, okf);
  const items = (v: Value | undefined): Mapping[] | null => (Array.isArray(v) && v.length && v.every(isMap) ? (v as Mapping[]) : null);
  for (const c of cs) {
    if (c.body.includes("\0")) throw new Error(`${c.path}: U+0000 in the body`);
    const fm = { ...c.fm };
    (items(fm.links) ?? []).forEach((l, pos) => {
      const r = split([...LINK, ...schemas.fields("rels", c.ns, String(l.rel))], l);
      s.links.push({ path: c.path, pos, columns: r.columns, overflow: toText(r.overflow), target: typeof l.to === "string" ? resolve(c, l.to) : null });
      s.warnings.push(...r.warnings.map((w) => `${c.path} links[${pos}]: ${w}`));
    });
    if (items(fm.links)) delete fm.links;
    for (const k of ENTRY_KEYS) { const list = items(fm[k]); if (list) { list.forEach((e, pos) => { const r = split(ENTRY[k], e); s.entries[k].push({ path: c.path, pos, columns: r.columns, overflow: toText(r.overflow) }); }); delete fm[k]; } }
    const own = schemas.fields("types", c.ns, fm.type as string), r = split([...CONCEPT, ...own], fm);
    const names = new Set(specs(own).map((x) => x.col)), pick = (mine: boolean) => Object.fromEntries(Object.entries(r.columns).filter(([k]) => names.has(k) === mine));
    const st = fm.stale_after;   // derived, never exported: §5.6 reads a date only as the start of that day
    s.concepts.push({ path: c.path, ns: c.ns, columns: pick(false), own: pick(true), body: c.body, overflow: toText(r.overflow), staleAt: instant(typeof st === "string" && st.length === 10 ? `${st}T00:00:00Z` : st ?? null) });
    s.warnings.push(...r.warnings.map((w) => `${c.path}: ${w}`));
  }
  return s;
}

// --- writing -------------------------------------------------------------------------------------

export function toTree(s: Store): Map<string, Uint8Array> {
  const out = new Map(s.files), enc = new TextEncoder();
  const group = (list: Item[]) => { const m = new Map<string, Item[]>(); for (const i of list) (m.get(i.path) ?? m.set(i.path, []).get(i.path)!).push(i); for (const l of m.values()) l.sort((a, b) => a.pos - b.pos); return m; };
  const links = group(s.links), entries = ENTRY_KEYS.map((k) => [k, group(s.entries[k])] as const);
  for (const c of s.concepts) {
    const fm = join({ ...c.columns, ...c.own }, fromText(c.overflow));
    const list = (m: Map<string, Item[]>) => m.get(c.path)?.map((i) => join(i.columns, fromText(i.overflow)));
    const l = list(links); if (l) fm.links = l;
    for (const [k, m] of entries) { const e = list(m); if (e) fm[k] = e; }
    out.set(c.path, enc.encode(serialise(fm as never, c.body)));
  }
  return out;
}

export function writeTree(root: string, tree: Map<string, Uint8Array>) {
  for (const [p, b] of tree) { mkdirSync(dirname(pjoin(root, p)), { recursive: true }); writeFileSync(pjoin(root, p), b); }
}
