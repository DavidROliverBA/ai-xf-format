// The gate: every change an agent makes to a bundle goes through `step`. Rules: ../RULES.md, calls: ../INTERFACE.md.
import { createHash } from "node:crypto";
import { parseDocument } from "yaml";

export type Verdict = "supported" | "wrong" | "not found";
/** Judges each sentence against ONE text. */
export type Checker = (sentences: string[], text: string) => Promise<Verdict[]>;
/** `trusted`: addresses a source may start with, set by people. Left out, any source that opens counts. */
export type Limits = { maxAgeDays: number; maxChanged: number; trusted?: string[] };
export const CHECKER = "process:evidence-check";
const PATH = /^concepts\/[a-z0-9][a-z0-9-]*\.md$/, DAY = 864e5, OPS = ["write", "check", "merge", "split", "retire", "settle"];
const sha = (s: string) => "sha256:" + createHash("sha256").update(s).digest("hex");
const squash = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim();
const list = (v: any): any[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const key = (v: any): string => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x)) ?? "null";
const ms = (v: any) => { const t = v instanceof Date ? +v : typeof v === "string" ? Date.parse(v) : NaN; return Number.isNaN(t) ? null : t; };
type Concept = { fm: Record<string, any>; body: string; doc: ReturnType<typeof parseDocument> };

export function parse(text: any): Concept | null {
  const m = typeof text === "string" ? /^---\n([\s\S]*?)\n---(?:\n|$)([\s\S]*)$/.exec(text) : null;
  if (!m) return null;
  const doc = parseDocument(m[1]!, { uniqueKeys: true }); if (doc.errors.length) return null;
  const fm = doc.toJS({ maxAliasCount: 0 });
  return fm && typeof fm === "object" && !Array.isArray(fm) ? { fm, body: m[2]!, doc } : null;
}
const render = (p: Concept) => `---\n${p.doc.toString({ lineWidth: 0 }).trimEnd()}\n---\n${p.body}`;

/** Every sentence of the body. Headings, table rows and code lines count too: anything that can be read can mislead. */
const visible = (b: string) => b.replace(/<!--[\s\S]*?(-->|$)/g, "").replace(/^ {0,3}\[(?!\^)[^\]]+\]:\s*\S+(\s+("[^"]*"|'[^']*'|\([^)]*\)))?/gm, "");
export const sentences = (body: string) => visible(body).split("\n").flatMap((l) => l.trim().replace(/^(#+|[-*+>]|\d+[.)])\s+/, "").split(/(?<=[.!?]["”*_)]*)\s+(?=["“*_(]*[A-Z0-9])/)).map(squash).filter((s) => /[\p{L}\p{N}]/u.test(s));
/** What a check covers: everything the file says, bar the record of its own history. */
const RECORD = ["verified", "checked", "generated", "links", "status", "superseded_by"];
export const digest = (p: { fm: any; body: string }) => sha(key(Object.fromEntries(Object.entries(p.fm).filter(([k]) => !RECORD.includes(k)))) + p.body);
/** Markup that can hide text from a reader, and fields that claim someone's approval. */
const HIDES = /<(template|script|style|noscript|details|svg|object|iframe|textarea)\b|<[a-z][^>]*\s(hidden|style|class)\b/gi;
const forged = (v: any): boolean => typeof v === "string" ? /^\s*(human|team|process)\s*:\s*\S/i.test(v) : !!v && typeof v === "object" && !(v instanceof Date) && Object.entries(v).some(([k, x]) => forged(x) || forged(k) || (k === "verified" && !!x));
export const exact: Checker = async (say, text) => { const t = new Set(sentences(text)); return say.map((c) => (t.has(`NOT: ${c}`) ? "wrong" : t.has(c) ? "supported" : "not found")); };

export class Gate {
  stopped = false; private journal: Map<string, string | null>[] = [];
  constructor(public files: Map<string, string>, public sources: Map<string, string>, private limits: Limits, private checker: Checker = exact) {}

  /** The newest edition of each source that people have said counts: the live page, or else its latest dated copy. */
  private evidence(...ps: { fm: any }[]) {
    const out = new Map<string, string>();
    for (const s of ps.flatMap((p) => list(p.fm.sources))) {
      const r = typeof s?.resource === "string" ? s.resource : ""; if (!r || /\.\.|%2e/i.test(r) || (this.limits.trusted && !this.limits.trusted.some((t) => r === t || (t.endsWith("/") && r.startsWith(t))))) continue;
      const copy = [...this.sources.keys()].filter((k) => k.startsWith(r + "@") && /^\d{4}-\d\d-\d\d/.test(k.slice(r.length + 1))).sort().pop(), text = this.sources.get(r) ?? (copy && this.sources.get(copy)); if (text !== undefined && text !== "") out.set(r, text);
    }
    return out;
  }
  /** For each sentence: does any source support it, and does any deny it? */
  private async judge(say: string[], texts: Iterable<string>) {
    const r = say.map(() => ({ yes: false, no: false }));
    if (say.length) for (const t of texts) (await this.checker(say, t)).forEach((v, i) => { if (r[i]) { r[i]!.yes ||= v === "supported"; r[i]!.no ||= v === "wrong"; } });
    return r;
  }

  /** Is this sentence of this concept backed by evidence now? */
  trust(path: string, sentence: string, at: string): "checked" | "unchecked" {
    const p = parse(this.files.get(path)), c = p?.fm.checked, now = ms(at), then = ms(c?.at);
    if (!p || !c || c.by !== CHECKER || now === null || then === null || then > now || now - then >= this.limits.maxAgeDays * DAY || c.text !== digest(p)) return "unchecked";
    const ev = this.evidence(p), was = list(c.against);
    if (!was.length || was.length !== ev.size || was.some((a) => !ev.has(a.source) || sha(ev.get(a.source)!) !== a.content)) return "unchecked";
    const s = squash(sentence); return sentences(p.body).includes(s) && list(c.sentences).includes(sha(s)) ? "checked" : "unchecked";
  }

  /** Returns why a step was refused, or null when it was accepted. */
  async step(s: any): Promise<string | null> {
    if (s.op === "source-changes") { if (s.actor !== undefined) return "the outside world is not an agent"; s.text === null ? this.sources.delete(s.resource) : this.sources.set(s.resource, s.text); return null; }
    if (this.stopped) return "stopped: the bundle is read-only";
    if (typeof s.actor !== "string" || !/^[a-z0-9][\w.-]*\/[\w.-]+$/i.test(s.actor)) return "an agent cannot act as this actor";
    if (ms(s.at) === null || !OPS.includes(s.op)) return "not something an agent can do";
    const out = new Map<string, string>(), why = await this.plan(s, out);
    if (why) return why;
    this.journal.push(new Map([...out.keys()].map((p) => [p, this.files.get(p) ?? null])));
    for (const [p, t] of out) this.files.set(p, t);
    if (new Set(this.journal.flatMap((j) => [...j.keys()])).size > this.limits.maxChanged) { this.undo(); this.stopped = true; return "stopped: the run changed too much and was undone"; }
    return null;
  }
  undo() { for (const j of this.journal.reverse()) for (const [p, t] of j) t === null ? this.files.delete(p) : this.files.set(p, t); this.journal = []; }

  private live(path: any) { const p = typeof path === "string" && PATH.test(path) ? parse(this.files.get(path)) : null; return p && p.fm.status !== "deprecated" ? p : null; }
  private contested(p: Concept) { const open = (x: any, id: any) => list(x.links).some((l) => l?.rel === "contradicts" && l.state !== "resolved" && (id === null || l.to === id)); return open(p.fm, null) || [...this.files.values()].some((t) => { const q = parse(t); return !!q && q.fm.status !== "deprecated" && open(q.fm, p.fm.id); }); }

  /** Nothing is lost unless evidence is against it: fields and links stay, and each old sentence is either still said, or denied by a source and supported by none. */
  private async lost(olds: Concept[], news: Concept[], merging: boolean) {
    for (const o of olds) for (const [k, v] of Object.entries(o.fm)) {
      if (RECORD.includes(k) && k !== "links" || (merging && ["id", "type", "title", "description"].includes(k))) continue;
      const kept = new Set(news.flatMap((n) => list(n.fm[k])).map(key));
      if (list(v).some((x) => !kept.has(key(x))) || (!merging && !Array.isArray(v) && key(news[0]!.fm[k]) !== key(v))) return `it loses ${k}`;
    }
    const text = news.map((n) => n.body).join("\n"), old = [...new Set(olds.flatMap((o) => sentences(o.body)))];
    const said = await this.judge(old, [text]), gone = old.filter((_, i) => !said[i]!.yes || said[i]!.no);
    return (await this.judge(gone, this.evidence(...olds).values())).every((r) => r.no && !r.yes) ? null : "it loses something no source is against";
  }
  /** New links may be added by the agent, in its own name. Links that record a decision belong to the gate. */
  private badLinks(now: Concept, old: any[], actor: string) {
    const had = new Set(old.map(key));
    return list(now.fm.links).some((l) => !had.has(key(l)) && (!l || typeof l !== "object" || !/^[a-z][a-z-]*$/.test(l.rel) || typeof l.to !== "string" || Object.keys(l).some((k) => !["rel", "to", "note", "by", "at", "state"].includes(k)) || (l.state ?? "open") !== "open" || (l.by !== undefined && l.by !== actor) || /^(superse|merged|split|imported)/i.test(l.rel)));
  }
  /** Does this text claim someone's approval, take another note's name, or hide words? Only what is new counts. */
  private poses(p: Concept, old: Concept | null, from: Concept[]) {
    const before = old ? [old] : from, had = new Set(before.flatMap((o) => Object.entries(o.fm).map(([k, v]) => k + key(v))));
    if (Object.entries(p.fm).some(([k, v]) => !["sources", "links", "verified", "checked"].includes(k) && !had.has(k + key(v)) && forged({ [k]: v }))) return true;
    const names = new Set([...this.files.values()].map((t) => parse(t)?.fm.id)); for (const o of before) names.delete(o.fm.id);
    if (list(p.fm.aliases).some((a) => names.has(a) && !before.some((o) => list(o.fm.aliases).includes(a)))) return true;
    return (p.body.match(HIDES)?.length ?? 0) > before.reduce((n, o) => n + (o.body.match(HIDES)?.length ?? 0), 0);
  }
  private fresh(path: any, text: any, s: any, out: Map<string, string>, inherited: any[] = [], from: Concept[] = []): Concept | string {
    const p = parse(text);
    if (typeof path !== "string" || !PATH.test(path)) return "agents may only write concepts"; if (this.files.has(path) || out.has(path)) return "that file exists";
    if (!p || typeof p.fm.type !== "string" || typeof p.fm.id !== "string" || !sentences(p.body).length) return "not a concept";
    if (["verified", "checked", "superseded_by"].some((k) => k in p.fm) || !["draft", "stable", undefined].includes(p.fm.status)) return "only the gate records decisions";
    if ([...this.files.values(), ...out.values()].some((t) => { const q = parse(t); return q?.fm.id === p.fm.id || list(q?.fm.aliases).includes(p.fm.id); })) return "that id is taken";
    if (this.badLinks(p, inherited, s.actor) || this.poses(p, null, from)) return "only the gate records decisions";
    p.doc.set("generated", p.doc.createNode({ by: s.actor, at: s.at })); out.set(path, render(p)); return p;
  }

  private async plan(s: any, out: Map<string, string>): Promise<string | null> {
    if (s.op === "write" && !this.files.has(s.path)) { const f = this.fresh(s.path, s.text, s, out); return typeof f === "string" ? f : null; }
    if (s.op === "write") {
      const old = this.live(s.path), p = parse(s.text); if (!old) return "no such live concept"; if (!p) return "not a concept";
      // The record of what was checked and decided is the gate's. Leaving it out of an edit keeps it; changing it is refused.
      for (const k of ["verified", "checked", "status", "superseded_by", "stale_after"]) { if (k in p.fm && key(p.fm[k]) !== key(old.fm[k])) return "only the gate records decisions"; if (k in old.fm) p.doc.set(k, p.doc.createNode(old.fm[k])); }
      if (this.badLinks(p, list(old.fm.links), s.actor) || this.poses(p, old, [])) return "only the gate records decisions";
      const l = await this.lost([old], [p], false); if (l) return l;
      p.doc.set("generated", p.doc.createNode({ by: s.actor, at: s.at })); out.set(s.path, render(p)); return null;
    }
    if (s.op === "merge" || s.op === "split") {
      const from: any[] = s.op === "merge" ? list(s.from) : [s.from], into: any[] = s.op === "merge" ? [{ path: s.path, text: s.text }] : list(s.into), old = from.map((f) => this.live(f));
      if (new Set(from).size !== from.length || (s.op === "merge" ? from.length : into.length) < 2) return "needs two or more"; if (old.some((o) => !o)) return "no such live concept";
      if (old.some((o) => this.contested(o!))) return "settle the contradiction first";
      const news: Concept[] = []; for (const i of into) { const f = this.fresh(i?.path, i?.text, s, out, old.flatMap((o) => list(o!.fm.links)), old as Concept[]); if (typeof f === "string") return f; news.push(f); }
      const l = await this.lost(old as Concept[], news, true); if (l) return l;
      from.forEach((f, i) => this.close(old[i]!, f, s, out, news.map((n) => ({ rel: s.op === "merge" ? "merged-into" : "split-into", to: n.fm.id })))); return null;
    }
    if (s.op === "settle") {
      const a = this.live(s.a), b = this.live(s.b); if (!a || !b || s.a === s.b) return "no such live concepts";
      const open = (x: Concept, y: Concept) => list(x.fm.links).some((l) => l?.rel === "contradicts" && l.to === y.fm.id && l.state !== "resolved"); if (!open(a, b) && !open(b, a)) return "no open contradiction";
      // Both sides face the same evidence: every source either of them cites.
      const ev = [...this.evidence(a, b).values()], ja = await this.judge(sentences(a.body), ev), jb = await this.judge(sentences(b.body), ev);
      const holds = (j: typeof ja) => j.length > 0 && j.every((r) => r.yes && !r.no), falls = (j: typeof ja) => j.length > 0 && j.every((r) => r.no && !r.yes);
      const [w, l, wp, lp] = holds(ja) && falls(jb) ? [a, b, s.a, s.b] : holds(jb) && falls(ja) ? [b, a, s.b, s.a] : [null, null, "", ""];
      if (!w || !l) return "the evidence does not decide: it stays open";
      const done = (x: Concept, y: Concept) => x.doc.set("links", x.doc.createNode(list(x.fm.links).map((k) => (k?.rel === "contradicts" && k.to === y.fm.id && k.state !== "resolved" ? { ...k, state: "resolved", resolved: { by: CHECKER, at: s.at, outcome: "superseded" } } : k))));
      done(w, l); done(l, w); w.fm = w.doc.toJS(); l.fm = l.doc.toJS();
      w.doc.set("links", w.doc.createNode([...list(w.fm.links), { rel: "supersedes", to: l.fm.id, by: CHECKER, at: s.at }])); out.set(wp, render(w));
      this.close(l, lp, s, out, [{ rel: "superseded-by", to: w.fm.id }]); return null;
    }
    const p = this.live(s.path); if (!p) return "no such live concept";
    const ev = this.evidence(p), say = sentences(p.body), j = await this.judge(say, ev.values());
    if (s.op === "retire") { if (!j.length || !j.every((r) => r.no && !r.yes)) return "no source is against all of it"; this.close(p, s.path, s, out, []); return null; }
    const good = [...new Set(say.filter((x, i) => say.every((y, n) => y !== x || (j[n]!.yes && !j[n]!.no)) && j[i]!.yes))]; if (!good.length) return "no source supports any of it";
    p.doc.set("checked", p.doc.createNode({ by: CHECKER, at: s.at, text: digest(p), against: [...ev].map(([source, t]) => ({ source, content: sha(t) })), sentences: good.map(sha) }));
    out.set(s.path, render(p)); return null;
  }
  /** Retired, never deleted: the text stays, and says what happened. */
  private close(p: Concept, path: string, s: any, out: Map<string, string>, to: any[]) {
    p.doc.set("status", "deprecated"); if (to.length) p.doc.set("links", p.doc.createNode([...list(p.doc.toJS().links), ...to.map((l) => ({ ...l, by: CHECKER, at: s.at }))])); out.set(path, render(p));
  }
}
