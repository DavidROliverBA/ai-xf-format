// PROPOSED-SCHEMA.md §2 and §5: what goes in a column, what in the overflow, and when to warn.
import { parse, serialise } from "../../e13-canonical/canon";

export type Value = null | boolean | number | string | Value[] | { [k: string]: Value };
export type Mapping = { [k: string]: Value };
export interface Field { name: string; type: string; list?: boolean; required?: boolean; values?: string[]; fields?: Field[]; definition?: string; scale?: number; key?: boolean; origin?: string }
export type Units = { [col: string]: string | string[] };
export interface Split { columns: Mapping; overflow: Mapping; units: Units; warnings: string[] }

const TYPES = new Set(["string", "integer", "number", "decimal", "boolean", "date", "datetime", "map"]);
const MAX = Number.MAX_SAFE_INTEGER;
export const isMap = (v: unknown): v is Mapping => typeof v === "object" && v !== null && !Array.isArray(v);
export const isEmpty = (v: Value | undefined) => v === null || v === "" || (Array.isArray(v) && !v.length) || (isMap(v) && !Object.keys(v).length);

const realDate = (s: string) => {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s);
  if (!m || m[1] === "0000") return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === s;
};
/** A datetime as a UTC instant to the microsecond, or null when it isn't one. */
export function instant(v: Value): string | null {
  const m = typeof v === "string" && /^(\d{4}-\d\d-\d\d)T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.(\d+))?(?:Z|([+-])([01]\d|2[0-3]):([0-5]\d))$/.exec(v);
  if (!m || !realDate(m[1]!)) return null;
  const off = m[6] ? (m[6] === "-" ? -1 : 1) * (+m[7]! * 60 + +m[8]!) : 0;
  const t = new Date(Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`) - off * 60_000);
  const y = t.getUTCFullYear();
  if (y < 1 || y > 9999) return null;
  const frac = (m[5] ?? "").slice(0, 6).replace(/0+$/, "");
  return t.toISOString().slice(0, 19) + (frac ? `.${frac}` : "") + "Z";
}

/** A decimal field's usable `scale` (0 to 18), or null: any other value is read as absent (§2). */
export const scaleOf = (f: Field): number | null => (f.type === "decimal" && typeof f.scale === "number" && Number.isInteger(f.scale) && f.scale >= 0 && f.scale <= 18 ? f.scale : null);
const I64 = 2n ** 63n - 1n;
/** §5 units of a conforming decimal: "many" when it has more digits than the scale, null when it will not fit in 64 bits. */
export function unitsOf(v: string, scale: number): string | "many" | null {
  const [whole, frac = ""] = v.replace(/^-/, "").split(".") as [string, string?];
  if (frac.length > scale) return "many";
  const n = BigInt(whole + frac.padEnd(scale, "0")) * (v.startsWith("-") ? -1n : 1n);
  return n > I64 || n < -I64 ? null : n.toString();
}

/** One value against one type: its column value and whether the original is needed too. */
function fit(type: string, v: Value): { col: Value; both: boolean } | null {
  const ok = (col: Value, both = false) => ({ col, both });
  switch (type) {
    case "string": return typeof v === "string" && !v.includes("\0") ? ok(v) : null;
    case "integer": return typeof v === "number" && Number.isInteger(v) && Math.abs(v) <= MAX ? ok(v) : null;
    case "number": return typeof v === "number" && Number.isFinite(v) && (!Number.isInteger(v) || Math.abs(v) <= MAX) ? ok(v) : null;
    case "decimal": return typeof v === "string" && /^-?[0-9]+(\.[0-9]+)?$/.test(v) ? ok(v, true) : null;
    case "boolean": return typeof v === "boolean" ? ok(v) : null;
    case "date": return typeof v === "string" && realDate(v) ? ok(v) : null;
    case "datetime": { const t = instant(v); return t ? ok(t, (v as string).length !== 20) : null; }   // only YYYY-MM-DDTHH:MM:SSZ is native
  }
  return null;
}

export function split(fields: Field[], fm: Mapping): Split {
  const out: Split = { columns: {}, overflow: {}, units: {}, warnings: [] };
  const by = new Map<string, Field>();
  for (const f of fields) if (!by.has(f.name)) by.set(f.name, f);
  const one = (f: Field, v: Value, col: string, keep: () => void) => {
    if (isEmpty(v) && !(v === "" && f.type === "string" && !f.list)) return keep();
    const items = f.list ? (Array.isArray(v) ? v : [v]) : [v];
    const fits = items.map((x) => fit(f.type, x));
    if (fits.some((x) => !x)) { out.warnings.push(`${col} is not ${f.list ? "a list of " : ""}${f.type}`); return keep(); }
    out.columns[col] = f.list ? fits.map((x) => x!.col) : fits[0]!.col;
    if (fits.some((x) => x!.both) || (f.list && !Array.isArray(v))) keep();
    const scale = scaleOf(f);
    if (scale !== null) {
      const us = items.map((x) => unitsOf(x as string, scale));
      if (us.includes("many")) out.warnings.push(`${col} has more digits than its scale`);
      else if (!us.includes(null)) out.units[col] = f.list ? (us as string[]) : (us[0] as string);
    }
    if (f.values && f.type === "string" && items.some((x) => x !== "" && !f.values!.includes(x as string))) out.warnings.push(`${col} is outside its values`);
  };
  for (const [k, v] of Object.entries(fm)) {
    const f = by.get(k), keep = () => { out.overflow[k] = v; };
    if (!f || !TYPES.has(f.type)) { keep(); continue; }
    if (f.type !== "map") { one(f, v, k, keep); continue; }
    if (!isMap(v) || isEmpty(v)) { if (!isEmpty(v)) out.warnings.push(`${k} is not a map`); keep(); continue; }
    const rest: Mapping = {};
    for (const [sk, sv] of Object.entries(v)) {
      const sf = f.fields?.find((x) => x.name === sk), keepSub = () => { rest[sk] = sv; };
      if (!sf || sf.type === "map" || !TYPES.has(sf.type)) keepSub();
      else one(sf, sv, `${k}.${sk}`, keepSub);
    }
    if (Object.keys(rest).length) out.overflow[k] = rest;
  }
  for (const f of by.values()) if (f.required && (!(f.name in fm) || isEmpty(fm[f.name]))) out.warnings.push(`${f.name} is missing`);
  return out;
}

/** The other way: columns, with the overflow merged over them. */
export function join(columns: Mapping, overflow: Mapping): Mapping {
  const out: Mapping = {};
  for (const [c, v] of Object.entries(columns)) {
    if (v === null || v === undefined) continue;
    const dot = c.indexOf(".");
    if (dot < 0) out[c] = v;
    else ((out[c.slice(0, dot)] ??= {}) as Mapping)[c.slice(dot + 1)] = v;
  }
  for (const [k, v] of Object.entries(overflow)) out[k] = isMap(v) && isMap(out[k]) && !isEmpty(v) ? { ...(out[k] as Mapping), ...v } : v;
  return out;
}

export const toText = (m: Mapping): string | null => (Object.keys(m).length ? serialise(m as never, "").slice(4, -4) : null);
export const fromText = (t: string | null): Mapping => (t ? (parse(`---\n${t}---\n`).fm as Mapping) : {});

if (import.meta.main) {
  for (const c of await Bun.file(Bun.argv[2]!).json()) {
    const own: Field[] = c.fields, fields = [...own, ...(c.shared ?? [])];
    const r = split(fields, parse(`---\n${c.yaml}---\n`).fm as Mapping);   // the yaml ends with its own newline (INTERFACE.md)
    console.log(JSON.stringify({ id: c.id, columns: r.columns, overflow: toText(r.overflow), units: r.units, warning: r.warnings.length > 0 }));
  }
}
