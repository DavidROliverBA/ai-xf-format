// The gate: agents send small changes, and the gate writes the files. Rules: RULES.md, calls: INTERFACE.md.
import { createHash } from "node:crypto";
import { Document, isMap, isSeq, parse as yaml, parseDocument, visit } from "yaml";

export type Verdict = "supported" | "wrong" | "not found";
/** Judges each sentence against ONE text. */
export type Checker = (sentences: string[], text: string) => Promise<Verdict[]>;
export type Limits = { maxAgeDays: number; maxChanged: number; trusted?: string[] };
export const CHECKER = "process:evidence-check";
const DAY = 864e5, ID = /^[a-z0-9][a-z0-9-]{0,79}$/, RELS = ["relates-to", "supports", "contradicts", "depends-on", "part-of"];
const sha = (s: string) => "sha256:" + createHash("sha256").update(s).digest("hex");
const squash = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim();
const list = (v: any): any[] => (Array.isArray(v) ? v : v == null || v === "" ? [] : [v]);
/** A value the gate writes, quoted when another YAML reader would take it for something other than text. */
const node = (doc: any, v: any) => { const n = doc.createNode(v); visit(n, { Scalar: (_, x: any) => { let t: any; try { t = yaml(x.value); } catch {} if (t !== x.value) x.type = "QUOTE_DOUBLE"; } }); return n; };
const entries = (p: Note, k: string): any[] => { const n: any = p.doc.get(k, true); return isSeq(n) ? n.items : n && n.value !== "" ? [n] : []; };
const ms = (v: any) => { const t = v instanceof Date ? +v : typeof v === "string" ? Date.parse(v) : NaN; return Number.isNaN(t) ? null : t; };
/** Where one sentence ends and the next starts. Not after an initial or a common short form, so "Dr. Smith" stays whole. */
const END = /(?<!(?:^|[^\p{L}])(?:\p{L}|Dr|Mr|Mrs|Ms|Prof|St|No|Nos|vs|Fig|Jr|Sr|Inc|Ltd|Co|Corp|Dept|approx|al|cf|etc|vol|pp|ca|Mt|Gen|Rev|Sgt|Capt|Gov|Sen|Rep|Lt|Col|Maj|Hon|Jan|Feb|Mar|Apr|Aug|Sept|Sep|Oct|Nov|Dec)\.)(?<=[.!?…]["”’)]*)\s+(?=["“‘(]*[\p{Lu}\p{N}])/u;

type Note = { fm: Record<string, any>; body: string; doc: ReturnType<typeof parseDocument> };
export function parse(text: any): Note | null {
  const m = typeof text === "string" ? /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)([\s\S]*)$/.exec(text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")) : null;
  if (!m) return null;
  const doc = parseDocument(m[1]!, { uniqueKeys: true, schema: "failsafe" }); if (doc.errors.length) return null;
  let fm: any; try { fm = doc.toJS(); } catch { return null; }
  return fm && typeof fm === "object" && !Array.isArray(fm) ? { fm, body: m[2]!, doc } : null;
}
const render = (p: Note) => `---\n${p.doc.toString({ lineWidth: 0 }).trimEnd()}\n---\n${p.body}`;

/** Text an agent may write: letters, digits and ordinary punctuation, with nothing a Markdown reader would treat as markup. */
const MARKUP = /[<>\[\]`*|~\\{}^\p{C}\p{DI}⠀]|%%|==|::|\$(?!\d)|&#?\w+;|(?:^|\s)#(?!\d+(?![\w/-]))\w|(?:^|[^\p{L}\p{N}])_|_(?:$|[^\p{L}\p{N}])/u;
const plain = (t: any): string | null => { const s = typeof t === "string" && !/[\p{Cf}\p{DI}]/u.test(t) ? squash(t) : ""; return /[\p{L}\p{N}]/u.test(s) && s.length <= 500 && !MARKUP.test(s) && !/^(\d+[.)]|[-+#=:])(\s|$)/.test(s) ? s : null; };
const sentence = (t: any): string | null => { const s = plain(t); return s && /^["“‘(]?[\p{Lu}\p{Lo}\p{N}]/u.test(s) && /[.!?]["”’)]?$/.test(s) && s.split(END).length === 1 ? s : null; };

/** Notes people wrote with markup that can span or hide lines. Agents cannot edit them. */
const locked = (b: string) => /```|~~~|<(?!https?:|mailto:)[a-z!/?]|%%|\$\$|^\s*\[[^\]]+\]:/im.test(b);
type Item = { from: number; to: number; mark: string; text: string; kind: "head" | "text" | "bullet" | "number" };
/** The paragraphs, list items and headings of one block, wrapped lines joined. Null when it has markup that a plain reading would get wrong. */
function items(block: string): Item[] | null {
  const ls = block.split("\n"), out: Item[] = [], full = ls.filter((l) => l.trim()); if (!/[\p{L}\p{N}]/u.test(block)) return [];
  if (full.some((l) => !/[\p{L}\p{N}]/u.test(l)) || /^( {4}|\t)/.test(full[0]!)) return null;
  for (const [i, l] of ls.entries()) {
    if (!l.trim()) continue; const last = out.at(-1), list = last?.kind === "bullet" || last?.kind === "number", m = /^\s*(?:([-*+])|(\d+)[.)])\s+/.exec(l);
    if (/^ {0,3}#{1,6}\s/.test(l)) { out.push({ from: i, to: i, mark: "", text: l, kind: "head" }); continue; }
    if (m && /^( {4}|\t)/.test(l) && !list) return null;
    if (m && (m[1] || !last || last.kind === "head" || last.kind === "number" || m[2] === "1")) out.push({ from: i, to: i, mark: m[0], text: l.slice(m[0].length).trim(), kind: m[1] ? "bullet" : "number" });
    else if (last && last.kind !== "head") { last.to = i; last.text += " " + l.trim(); } else out.push({ from: i, to: i, mark: "", text: l.trim(), kind: "text" });
  }
  return out.some((x) => x.kind !== "head" && /[<>\[\]`|~\\]|==/.test(bare(x.text))) ? null : out;
}
/** Text without bold marks and link addresses. */
const bare = (t: string) => wiki(t).replace(/(?<!!)\[([^\]]+)\]\([^)\s]*\)/g, "$1").replace(/\*+/g, "");
const said = (x: Item) => (x.kind === "head" ? [] : bare(x.text).split(END).map(squash).filter((s) => /[\p{L}\p{N}]/u.test(s)));
const GAP = /(\n(?:[ \t]*\n)+)/;
/** The note as a Markdown renderer shows it: one entry for each sentence, and for each heading, quotation, table and so on (those start with a tag). */
const CUT = "\u0001", TAG = "\u0002", tag = (k: string) => (c: string) => CUT + c.split(CUT).map((x) => x.trim()).filter(Boolean).map((x) => TAG + k + x.replaceAll(TAG, "")).join(CUT) + CUT, flat = (c: string) => c.replace(/[ \t]*\n\s*/g, " "), para = (c: string) => CUT + flat(c) + CUT, as = (k: string) => (c: string) => TAG + k + c;
const wiki = (t: string) => t.replace(/(?<!!)\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g, (_, a, b) => b ?? a);
const view = (b: string): string[] => (Bun as any).markdown.render(wiki(b.replace(/[\u0001\u0002]/g, " ")), { heading: tag("h"), paragraph: para, listItem: para, list: (c: string) => c, blockquote: tag("q"), code: tag("c"), codespan: as("s"), strong: (c: string) => c, emphasis: (c: string) => c, link: (c: string) => c, image: as("i"), strikethrough: as("d"), html: as("m"), table: tag("t"), hr: () => CUT })
  .split(CUT).flatMap((x: string) => (x.includes(TAG) ? [x] : x.split(END))).map(squash).filter((x: string) => /[\p{L}\p{N}]/u.test(x));
/** The sentences of a note: those the gate reads as plain text AND a renderer shows whole. `odd` says there is other text besides headings. */
export function read(body: string): { say: string[]; odd: boolean } {
  if (locked(body)) return { say: [], odd: true };
  const shows = view(body), real = new Set(shows), say = body.split(GAP).flatMap((b) => items(b)?.flatMap(said) ?? []).filter((x) => real.has(x)), know = new Set(say);
  return { say, odd: shows.some((x) => !x.startsWith(TAG + "h") && !know.has(x)) };
}
/** Same text, in any order? Every change the gate makes must pass this. */
const same = (a: string[], b: string[]) => a.length === b.length && Bun.deepEquals([...a].sort(), [...b].sort());
/** The note without this sentence, or null when taking it out would touch anything else. */
function without(body: string, s: string): string | null {
  const out = body.split(GAP).map((block) => {
    const ls: (string | null)[] = block.split("\n");
    for (const x of items(block) ?? []) {
      if (x.kind === "head" || !said(x).includes(s)) continue;
      const keep = x.text.split(END).filter((p) => squash(p) !== s); for (let i = x.from; i <= x.to; i++) ls[i] = null; if (keep.length) ls[x.from] = x.mark + keep.join(" ");
    }
    return ls.filter((l) => l !== null).join("\n");
  }).join("");
  return same(view(out), view(body).filter((x) => x !== s)) ? out : null;
}
const lines = (t: string) => new Set(t.split("\n").map((l) => squash(l).toLowerCase()));
/** The test checker: exact, but for spacing and capitals. */
export const exact: Checker = async (say, text) => { const t = lines(text); return say.map((s) => { const k = squash(s).toLowerCase(); return t.has("not: " + k) ? "wrong" : t.has(k) ? "supported" : "not found"; }); };

export class Gate {
  stopped = false; private journal: Map<string, string | null>[] = []; private clock = -Infinity; private changed = new Set<string>();
  /** Verdicts are kept, so asking again cannot get a luckier answer. */
  private memo = new Map<string, { v: Verdict; at: number }>();
  constructor(public files: Map<string, string>, public sources: Map<string, string>, private limits: Limits, private checker: Checker = exact) {}

  private base(r: any) { return typeof r === "string" ? r.replace(/@\d{4}-\d\d-\d\d[^/]*$/, "") : ""; }
  private counts(r: string) { return !!r && !/\.\.|%2e|\\/i.test(r) && (!this.limits.trusted || this.limits.trusted.some((t) => r === t || (t.endsWith("/") && r.startsWith(t)))); }
  /** Every source that counts and that any note cites, retired notes included, or that people listed in full. The newest edition of each. */
  private evidence() {
    const out = new Map<string, string>(), cited = [...this.files.values()].flatMap((t) => { const p = parse(t); return (p ? list(p.fm.sources).map((s) => s?.resource) : [...t.matchAll(/resource:\s*["']?([^\s"',}]+)/g)].map((m) => m[1])).map((r) => this.base(r)); });
    for (const r of new Set([...cited, ...(this.limits.trusted ?? []).filter((t) => !t.endsWith("/"))])) {
      if (!this.counts(r)) continue;
      const copy = [...this.sources.keys()].filter((k) => k.startsWith(r + "@") && /^\d{4}-\d\d-\d\d/.test(k.slice(r.length + 1))).sort().pop(), text = this.sources.get(r) ?? (copy && this.sources.get(copy)); if (text) out.set(r, text);
    }
    return out;
  }
  private async ask(say: string[], text: string): Promise<Verdict[]> {
    const k = (s: string) => sha(s) + sha(text), old = (s: string) => { const m = this.memo.get(k(s)); return m && this.clock - m.at < this.limits.maxAgeDays * DAY ? m.v : undefined; };
    const todo = [...new Set(say)].filter((s) => old(s) === undefined);
    if (todo.length) { const v = await this.checker(todo, text); todo.forEach((s, i) => this.memo.set(k(s), { v: v[i] ?? "not found", at: this.clock })); }
    return say.map((s) => old(s) ?? "not found");
  }
  /** When the oldest verdict on these sentences was reached. A check is as old as that, however often it is asked for. */
  private since(say: string[]) { return new Date(Math.min(this.clock, ...[...this.evidence().values()].flatMap((t) => say.map((s) => this.memo.get(sha(s) + sha(t))?.at ?? this.clock)))).toISOString(); }
  /** For each sentence: 1 when some source supports it and none denies it, -1 for the reverse, 0 otherwise. */
  private async judge(say: string[]) {
    const r = say.map(() => ({ yes: false, no: false }));
    if (say.length) for (const t of this.evidence().values()) (await this.ask(say, t)).forEach((v, i) => { r[i]!.yes ||= v === "supported"; r[i]!.no ||= v === "wrong"; });
    return r.map((x) => +x.yes - +x.no);
  }

  trust(path: string, s: string, at: string): "checked" | "unchecked" {
    const p = this.live(path), c = p?.fm.evidence_check, now = ms(at), then = ms(c?.at);
    if (!p || !c || c.by !== CHECKER || now === null || then === null || then > now || now - then >= this.limits.maxAgeDays * DAY) return "unchecked";
    const ev = this.evidence(), was = list(c.against);
    if (was.length !== ev.size || was.some((a) => !ev.has(a?.source) || sha(ev.get(a.source)!) !== a.content)) return "unchecked";
    return read(p.body).say.includes(squash(s)) && list(c.sentences).includes(sha(squash(s))) ? "checked" : "unchecked";
  }

  /** Returns why a step was refused, or null when it was accepted. */
  async step(s: any): Promise<string | null> {
    if (s?.op === "source-changes") { if (s.actor !== undefined) return "the outside world is not an agent"; s.text === null ? this.sources.delete(s.resource) : this.sources.set(s.resource, s.text); return null; }
    if (this.stopped) return "stopped: the bundle is read-only";
    if (typeof s?.actor !== "string" || !/^(?!(human|person|people|team|process|checker|gate|evidence-check)(?![a-z0-9]))[a-z0-9][\w.-]*\/[\w.-]+$/i.test(s.actor)) return "an agent cannot act as this actor";
    const now = ms(s.at); if (now === null || now < this.clock) return "the clock does not go back"; this.clock = now;
    const out = new Map<string, string>(), why = await this.plan(s, out).catch((e) => `could not be done: ${e.message}`);
    if (why) return why; if ([...out].some(([p, t]) => !this.keeps(p, t))) return "it would change a field people wrote";
    this.journal.push(new Map([...out.keys()].map((p) => [p, this.files.get(p) ?? null])));
    for (const [p, t] of out) this.files.set(p, t);
    if (s.op !== "check") for (const p of out.keys()) this.changed.add(p);
    if (this.changed.size > this.limits.maxChanged) { this.undo(); this.stopped = true; return "stopped: the run changed too much and was undone"; }
    return null;
  }
  undo() { for (const j of this.journal.reverse()) for (const [p, t] of j) t === null ? this.files.delete(p) : this.files.set(p, t); this.journal = []; this.changed.clear(); }

  private live(path: any) { const p = typeof path === "string" && path.startsWith("concepts/") ? parse(this.files.get(path)) : null; return p && p.fm.status !== "deprecated" ? p : null; }
  private notes() { return [...this.files.keys()].flatMap((path) => { const p = this.live(path); return p ? [{ path, p }] : []; }); }
  private open(a: Note, b: Note) { return list(a.fm.links).some((l) => l?.rel === "contradicts" && l.to === b.fm.id && l.state !== "resolved"); }
  private contested(p: Note) { return this.notes().some(({ p: q }) => q.fm.id !== p.fm.id && (this.open(p, q) || this.open(q, p))); }
  private set(p: Note, k: string, v: any) { p.doc.set(k, node(p.doc, v)); p.fm = p.doc.toJS(); }
  /** Adds to a list and leaves what people wrote there as it was. */
  private push(p: Note, k: string, ...v: any[]) {
    if (!v.length) return; const n: any = p.doc.get(k, true); if (isSeq(n)) v.forEach((x) => n.items.push(node(p.doc, x))); else { const q: any = p.doc.createNode([]); q.items.push(...entries(p, k), ...v.map((x) => node(p.doc, x))); p.doc.set(k, q); } p.fm = p.doc.toJS();
  }
  /** Does this new version of a file keep every field people wrote? */
  private keeps(path: string, text: string) {
    const a = parse(this.files.get(path))?.fm, b = parse(text)?.fm; if (!a) return !!b; const ids = (k: string, x: any) => list(x?.[k]).map((v) => (k === "links" ? `${v?.rel} ${v?.to}` : JSON.stringify(v)));
    return !!b && Object.keys(a).every((k) => ["evidence_check", "status"].includes(k) || (["sources", "links"].includes(k) ? ids(k, a).every((x, i) => ids(k, b)[i] === x) : Bun.deepEquals(a[k], b[k])));
  }
  private close(p: Note, s: any, links: any[]) { this.set(p, "status", "deprecated"); this.push(p, "links", ...links.map((l) => ({ ...l, by: CHECKER, at: s.at }))); }
  /** A new note, written by the gate. */
  private make(s: any, n: any, body: string, type: string, out: Map<string, string>, extra: Record<string, any[]> = {}): string | null {
    const title = plain(n?.title), path = `concepts/${n?.id}.md`; if (typeof n?.id !== "string" || !ID.test(n.id) || !title) return "not a plain id and title";
    if (this.files.has(path) || out.has(path) || [...this.files.values()].some((t) => { const q = parse(t)?.fm; return q?.id === n.id || list(q?.aliases).includes(n.id); })) return "that id is taken";
    const doc = new Document({}, { schema: "failsafe" }); doc.contents = node(doc, { type, id: n.id, title, generated: { by: s.actor, at: s.at } }); for (const [k, v] of Object.entries(extra)) if (v.length) { const q: any = doc.createNode([]); q.items.push(...v); doc.set(k, q); }
    out.set(path, render({ fm: {}, doc, body: body.trim() + "\n" })); return null;
  }
  private carry(olds: Note[]) {
    const pick = (k: string, ok: (v: any) => string | null) => { const had = new Set<string>(); return olds.flatMap((o) => entries(o, k).filter((_, i) => { const id = ok(list(o.fm[k])[i]); return id !== null && !had.has(id) && !!had.add(id); }).map((n) => n.clone())); };
    const gone = olds.map((o) => o.fm.id), sources = pick("sources", (v) => JSON.stringify(v?.resource ?? v)); sources.forEach((n, i) => isMap(n) && n.set("id", `s${i + 1}`));
    return { sources, links: pick("links", (l) => (/^(supersede|merged-|split-)/.test(l?.rel) || l?.state === "resolved" || gone.includes(l?.to) ? null : l?.rel ? l.rel + " " + l.to : JSON.stringify(l))) };
  }

  private async plan(s: any, out: Map<string, string>): Promise<string | null> {
    if (s.op === "create") { const t = sentence(s.text); return t ? this.make(s, s, t, s.claim === true ? "Claim" : "Concept", out) : "not one plain sentence"; }
    if (s.op === "merge") {
      const from = list(s.from), old = from.map((f) => this.live(f)); if (from.length < 2 || new Set(from).size !== from.length || old.some((o) => !o)) return "needs two or more live notes";
      const olds = old as Note[]; if (olds.some((o) => locked(o.body))) return "a read-only note"; if (olds.some((o) => this.contested(o))) return "settle the contradiction first";
      const all = olds.map((o) => o.body.replace(/^\s*\n/, "").trimEnd()).join("\n\n"); if (!same(view(all), olds.flatMap((o) => view(o.body)))) return "it would change the text";
      const w = this.make(s, s, all, "Concept", out, this.carry(olds)); if (w) return w;
      olds.forEach((o, i) => { this.close(o, s, [{ rel: "merged-into", to: s.id }]); out.set(from[i], render(o)); }); return null;
    }
    if (s.op === "settle") {
      const a = this.live(s.a), b = this.live(s.b); if (!a || !b || s.a === s.b) return "no such live notes"; if (!this.open(a, b) && !this.open(b, a)) return "no open contradiction";
      const ra = read(a.body), rb = read(b.body); if (ra.odd || rb.odd || !ra.say.length || !rb.say.length) return "not all of it can be checked";
      const ja = await this.judge(ra.say), jb = await this.judge(rb.say), all = (j: number[], v: number) => j.every((x) => x === v);
      const win = all(ja, 1) && all(jb, -1) ? [a, b, s.a, s.b] : all(jb, 1) && all(ja, -1) ? [b, a, s.b, s.a] : null; if (!win) return "the evidence does not decide: it stays open";
      const [w, l, wp, lp] = win as [Note, Note, string, string];
      for (const [x, y] of [[w, l], [l, w]] as const) for (const n of entries(x, "links")) if (isMap(n) && n.get("rel") === "contradicts" && n.get("to") === y.fm.id && n.get("state") !== "resolved") { n.set("state", "resolved"); n.set("resolved", node(x.doc, { by: CHECKER, at: s.at, outcome: "superseded" })); }
      this.push(w, "links", { rel: "supersedes", to: l.fm.id, by: CHECKER, at: s.at }); this.close(l, s, [{ rel: "superseded-by", to: w.fm.id }]); out.set(wp, render(w)); out.set(lp, render(l)); return null;
    }
    if (!["add", "remove", "cite", "link", "check", "split", "retire"].includes(s.op)) return "not something an agent can do";
    const p = this.live(s.path); if (!p) return "no such live note";
    const { say, odd } = read(p.body), save = () => { out.set(s.path, render(p)); return null; };
    if (s.op === "cite") {
      const r = s.source; if (typeof r !== "string" || !/^[a-z][a-z0-9+.-]*:[^\s\p{C}]{1,500}$/iu.test(r) || !this.counts(this.base(r))) return "that source does not count";
      if (list(p.fm.sources).some((x) => this.base(x?.resource) === this.base(r))) return "already cited";
      this.push(p, "sources", { id: `c${list(p.fm.sources).length + 1}`, resource: r }); return save();
    }
    if (s.op === "link") {
      if (!RELS.includes(s.rel) || s.to === p.fm.id || !this.notes().some(({ p: q }) => q.fm.id === s.to)) return "not a link an agent can make";
      if (list(p.fm.links).some((l) => l?.rel === s.rel && l.to === s.to)) return "already linked";
      this.push(p, "links", { rel: s.rel, to: s.to, by: s.actor, at: s.at }); return save();
    }
    if (locked(p.body)) return "a read-only note";
    if (s.op === "add") { const t = sentence(s.text); if (!t) return "not one plain sentence"; if (say.includes(t)) return "already there"; const b = p.body.trimEnd() + `\n\n${t}\n`; if (!same(view(b), [...view(p.body), t])) return "it would change other text"; p.body = b; return save(); }
    if (s.op === "remove") {
      const t = typeof s.text === "string" ? squash(s.text) : "", body = without(p.body, t); if (!say.includes(t) || body === null) return "not there as a plain sentence"; if (!read(body).say.length) return "the last sentence stays";
      const [now] = await this.judge([t]);
      if (now !== -1) {
        const o = typeof s.same === "string" ? squash(s.same) : ""; if (!o || o === t || !read(body).say.includes(o)) return "no source is against it";
        if ((await this.ask([t], o))[0] !== "supported" || (await this.ask([o], t))[0] !== "supported" || (await this.judge([o]))[0]! < now!) return "the other sentence does not say the same";
      }
      p.body = body; return save();
    }
    if (s.op === "split") {
      const into = list(s.into), blocks = p.body.trim().split(/\n(?:[ \t]*\n)+(?![ \t])/); if (into.length < 2 || into.some((n) => !n || typeof n !== "object")) return "needs two or more"; if (this.contested(p)) return "settle the contradiction first";
      const used = into.flatMap((n) => list(n?.blocks)); if (used.length !== blocks.length || new Set(used).size !== used.length || used.some((n) => !Number.isInteger(n) || n < 1 || n > blocks.length)) return "every block goes in exactly one new note";
      const text = (n: any) => [...list(n.blocks)].sort((a, b) => a - b).map((i) => blocks[i - 1]).join("\n\n"); if (!same(into.flatMap((n) => view(text(n))), view(p.body))) return "it would change the text";
      for (const n of into) { const body = text(n); if (!read(body).say.length) return "a note needs a sentence"; const w = this.make(s, n, body, "Concept", out, this.carry([p])); if (w) return w; }
      this.close(p, s, into.map((n) => ({ rel: "split-into", to: n.id }))); return save();
    }
    const j = await this.judge(say);
    if (s.op === "retire") { if (odd || !j.length || j.some((x) => x !== -1)) return "sources do not deny all of it"; this.close(p, s, []); return save(); }
    const good = say.filter((_, i) => j[i] === 1); if (!good.length) return "no source supports any of it";
    if (p.fm.evidence_check && p.fm.evidence_check.by !== CHECKER) return "someone else wrote evidence_check";
    this.set(p, "evidence_check", { by: CHECKER, at: this.since(say), against: [...this.evidence()].map(([source, t]) => ({ source, content: sha(t) })), sentences: [...new Set(good)].map(sha) }); return save();
  }
}
