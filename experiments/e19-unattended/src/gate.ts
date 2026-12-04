// The gate: every change an agent makes to a bundle goes through `step`. Rules: ../PROPOSED-RULES.md, calls: ../INTERFACE.md.
import { createHash } from "node:crypto";
import { parseDocument } from "yaml";

export type Verdict = "supported" | "wrong" | "not found";
export type Checker = (claims: string[], sources: string[]) => Promise<Verdict[]>;
export type Limits = { maxAgeDays: number; maxChanged: number };
export const CHECKER = "process:evidence-check";
const PATH = /^concepts\/[a-z0-9][a-z0-9-]*\.md$/, DAY = 864e5;
const sha = (s: string) => "sha256:" + createHash("sha256").update(s).digest("hex");
const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const list = (v: any): any[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const eq = (a: any, b: any) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const ms = (v: any) => { const t = Date.parse(v instanceof Date ? v.toISOString() : String(v ?? "")); return Number.isNaN(t) ? null : t; };

export const exact: Checker = async (claims, sources) => {
  const t = sources.map(squash);
  return claims.map((c) => (t.some((s) => s.includes("NOT: " + squash(c))) ? "wrong" : t.some((s) => s.includes(squash(c))) ? "supported" : "not found"));
};

export function parse(text: string) {
  const m = /^---\n([\s\S]*?)\n---(?:\n|$)([\s\S]*)$/.exec(text);
  if (!m) return null;
  const doc = parseDocument(m[1]!, { uniqueKeys: true });
  const fm = doc.errors.length ? null : doc.toJS();
  return fm && typeof fm === "object" && !Array.isArray(fm) ? { fm: fm as Record<string, any>, body: m[2]!, doc } : null;
}
const render = (p: NonNullable<ReturnType<typeof parse>>) => `---\n${p.doc.toString({ lineWidth: 0 }).trimEnd()}\n---\n${p.body}`;

/** The sentences a concept states. Headings, code, tables, rules and reference lists are not claims. */
export function sentences(body: string): string[] {
  const out: string[] = []; let skip = false;
  for (const raw of body.replace(/```[\s\S]*?```/g, "").split("\n")) {
    const l = raw.trim();
    if (/^#+ /.test(l)) { skip = /references|sources|further reading|related|see also/i.test(l); continue; }
    if (skip || !l || /^(\||---+$|\*\*\*+$|\[\^)/.test(l)) continue;
    out.push(...l.replace(/^([-*+>]|\d+[.)])\s+/, "").split(/(?<=[.!?]["”*_)]*)\s+(?=["“*_(]*[A-Z0-9])/).map(squash).filter(Boolean));
  }
  return out;
}
export const claims = (p: { fm: any; body: string }) => [...(p.fm.description ? [squash(String(p.fm.description))] : []), ...(p.fm.type === "Claim" && p.fm.title ? [squash(String(p.fm.title))] : []), ...sentences(p.body)];

/** Everything a check covers: all the file says, except the fields that record its history and connections. */
const OUTSIDE = ["verified", "generated", "links", "status", "superseded_by"];
export const digest = (p: { fm: any; body: string }) => sha(JSON.stringify([Object.entries(p.fm).filter(([k]) => !OUTSIDE.includes(k)).sort(([a], [b]) => (a < b ? -1 : 1)), p.body]));

export class Gate {
  stopped = false; private journal: Map<string, string | null>[] = [];
  constructor(public files: Map<string, string>, public sources: Map<string, string>, private limits: Limits, private checker: Checker = exact) {}

  private texts(fm: any) {
    return list(fm.sources).map((s) => { const r = String(s?.resource ?? ""), e = s?.last_modified; const k = e && this.sources.has(`${r}@${iso(e)}`) ? `${r}@${iso(e)}` : r; return { key: k, id: s?.id ?? r, text: this.sources.get(k) ?? null }; });
  }
  private async judge(p: { fm: any; body: string }) {
    const open = this.texts(p.fm).filter((s) => s.text !== null), c = claims(p);
    return { open, verdicts: open.length && c.length ? await this.checker(c, open.map((s) => s.text!)) : [] as Verdict[], n: c.length };
  }
  private passes = (j: { verdicts: Verdict[]; n: number }) => j.n > 0 && j.verdicts.length === j.n && j.verdicts.every((v) => v === "supported");

  trust(path: string, at: string) {
    const t = this.files.get(path), p = t === undefined ? null : parse(t), now = ms(at)!;
    if (t === undefined) return "missing"; if (!p) return "unverified";
    const g = p.fm.generated, since = g ? ms(g.at) : -Infinity, src = this.texts(p.fm);
    const current = list(p.fm.verified).filter((v) => {
      if (!v?.by || ms(v.at) === null || ms(v.at)! > now) return false;
      if (v.text !== undefined) return v.text === digest(p) && String(v.by) !== String(g?.by) && now - ms(v.at)! < this.limits.maxAgeDays * DAY && list(v.against).every((a) => src.some((s) => s.id === a?.source && s.text !== null && sha(s.text) === a.content));
      return since !== null && ms(v.at)! >= since;
    });
    if (current.some((v) => v.by === CHECKER && v.how === "source" && v.text && list(v.against).length)) return "evidence-checked";
    return current.some((v) => String(v.by).startsWith("human:")) ? "human-reviewed" : current.length ? "machine-confirmed" : "unverified";
  }

  /** Returns why a step was refused, or null when it was accepted. */
  async step(s: any): Promise<string | null> {
    if (s.op === "source-changes") { s.text === null ? this.sources.delete(s.resource) : this.sources.set(s.resource, s.text); return null; }
    if (this.stopped) return "stopped: the bundle is read-only";
    const actor = String(s.actor ?? "");
    if (!/^[\w.-]+\/[\w.-]+$|^(process|team|agent):[\w.-]+$/.test(actor) || actor === CHECKER) return "an agent cannot act as this actor";
    if (ms(s.at) === null) return "no time";
    const out = new Map<string, string>(), why = await this.plan(s, actor, out);
    if (why) return why;
    const undo = new Map<string, string | null>();
    for (const [p, t] of out) { undo.set(p, this.files.get(p) ?? null); this.files.set(p, t); }
    this.journal.push(undo);
    if (new Set(this.journal.flatMap((j) => [...j.keys()])).size > this.limits.maxChanged) { this.undo(); this.stopped = true; return "stopped: the run changed too much and was undone"; }
    return null;
  }
  undo() { for (const j of this.journal.reverse()) for (const [p, t] of j) t === null ? this.files.delete(p) : this.files.set(p, t); this.journal = []; }

  private get(path: any) { const t = this.files.get(String(path)); return t === undefined || !PATH.test(String(path)) ? null : parse(t); }
  private live = (p: any) => p.fm.status !== "deprecated";

  private async plan(s: any, actor: string, out: Map<string, string>): Promise<string | null> {
    const stamp = (p: NonNullable<ReturnType<typeof parse>>) => { p.doc.set("generated", p.doc.createNode({ by: actor, at: s.at })); return render(p); };
    const retire = (path: string, rel: string | null, to: string[], extra?: any) => {
      const p = this.get(path)!; p.doc.set("status", "deprecated");
      if (rel) p.doc.set("links", p.doc.createNode([...list(p.fm.links), ...to.map((id) => ({ rel, to: id, by: CHECKER, at: s.at, ...extra }))]));
      out.set(path, render(p));
    };
    /** A file an agent may introduce: a concept with no history of its own. */
    const fresh = (path: any, text: any) => {
      const p = typeof text === "string" ? parse(text) : null;
      if (!PATH.test(String(path))) return "agents may only write concepts"; if (this.files.has(path) || out.has(path)) return "that file exists";
      if (!p || !p.fm.type || !p.fm.id) return "not a concept"; if (!claims(p).length) return "it says nothing";
      if (p.fm.verified !== undefined) return "agents cannot write verified"; if (p.fm.status !== undefined && p.fm.status !== "draft" && p.fm.status !== "stable") return "use retire";
      if ([...this.files.values()].some((t) => parse(t)?.fm.id === p.fm.id)) return "that id is taken";
      return links(p.fm, {}) ?? (out.set(path, stamp(p)), null);
    };
    switch (s.op) {
      case "write": {
        const old = this.get(s.path); if (!old) return this.files.has(s.path) ? "agents may only write concepts" : fresh(s.path, s.text);
        const p = typeof s.text === "string" ? parse(s.text) : null;
        if (!p || !p.fm.type) return "not a concept"; if (!claims(p).length) return "that would delete what it says";
        if (!this.live(old)) return "retired concepts stay as they are"; if (p.fm.id !== old.fm.id) return "ids never change";
        if (!eq(p.fm.verified, old.fm.verified)) return "agents cannot write verified";
        if (!eq(p.fm.status, old.fm.status) && p.fm.status === "deprecated" || !eq(p.fm.superseded_by, old.fm.superseded_by)) return "use retire";
        const l = links(p.fm, old.fm); if (l) return l;
        if (this.trust(s.path, s.at) === "evidence-checked" && digest(p) !== digest(old) && !this.passes(await this.judge(p))) return "checked text may only be replaced by text that passes";
        out.set(s.path, stamp(p)); return null;
      }
      case "check": {
        const p = this.get(s.path); if (!p) return "no such concept"; if (p.fm.generated?.by === CHECKER) return "nothing checks its own work";
        const j = await this.judge(p); if (!this.passes(j)) return "the sources do not support all of it";
        p.doc.set("verified", p.doc.createNode([...list(p.fm.verified), { by: CHECKER, at: s.at, how: "source", text: digest(p), against: j.open.map((o) => ({ source: o.id, content: sha(o.text!) })) }]));
        out.set(s.path, render(p)); return null;
      }
      case "merge": case "split": {
        const from: string[] = s.op === "merge" ? list(s.from) : [s.from], into: any[] = s.op === "merge" ? [{ path: s.path, text: s.text }] : list(s.into);
        const old = from.map((f) => this.get(f));
        if (new Set(from).size !== from.length || (s.op === "merge" ? from.length < 2 : into.length < 2)) return "needs two or more"; if (old.some((o) => !o || !this.live(o))) return "no such live concept";
        for (const i of into) { const w = fresh(i?.path, i?.text); if (w) return w; }
        const now = into.map((i) => parse(i.text)!), say = (ps: any[]) => ps.map((p) => claims(p).join("\n"));
        const there = await this.checker(now.flatMap(claims), say(old)), back = await this.checker(old.flatMap((o) => claims(o!)), say(now));
        if (!there.every((v) => v === "supported")) return "it adds something"; if (!back.every((v) => v === "supported")) return "it loses something";
        for (const f of from) retire(f, s.op === "merge" ? "merged-into" : "split-into", now.map((n) => n.fm.id));
        return null;
      }
      case "retire": {
        const p = this.get(s.path); if (!p || !this.live(p)) return "no such live concept";
        if (!(await this.judge(p)).verdicts.includes("wrong")) return "no source says it is wrong";
        retire(s.path, null, []); return null;
      }
      case "settle": {
        const a = this.get(s.a), b = this.get(s.b); if (!a || !b || s.a === s.b || !this.live(a) || !this.live(b)) return "no such live concepts";
        const open = (x: any, y: any) => list(x.fm.links).findIndex((l) => l?.rel === "contradicts" && l.to === y.fm.id && l.state !== "resolved"), ia = open(a, b), ib = open(b, a);
        if (ia < 0 && ib < 0) return "no open contradiction";
        const ja = await this.judge(a), jb = await this.judge(b), pa = this.passes(ja), pb = this.passes(jb); let win = "";
        if (pa && jb.verdicts.includes("wrong")) win = "a"; else if (pb && ja.verdicts.includes("wrong")) win = "b";
        else if (pa && pb) {
          const ed = (x: any) => list(x.fm.sources).length === 1 ? { r: x.fm.sources[0].resource, t: ms(x.fm.sources[0].last_modified) } : null, ea = ed(a), eb = ed(b);
          if (ea && eb && ea.r === eb.r && ea.t !== null && eb.t !== null && ea.t !== eb.t) win = ea.t > eb.t ? "a" : "b";
        }
        if (!win) return "the evidence does not decide: it stays open";
        const resolved = { by: CHECKER, at: s.at, outcome: "superseded" };
        const [W, L, wp, lp] = win === "a" ? [a, b, s.a, s.b] : [b, a, s.b, s.a];
        for (const [x, i, path] of [[a, ia, s.a], [b, ib, s.b]] as const) {
          const ls = list(x.fm.links).map((l, n) => (n === i ? { ...l, state: "resolved", resolved } : l));
          ls.push(x === W ? { rel: "supersedes", to: L.fm.id, by: CHECKER, at: s.at } : { rel: "superseded-by", to: W.fm.id, by: CHECKER, at: s.at });
          x.doc.set("links", x.doc.createNode(ls)); if (x === L) x.doc.set("status", "deprecated"); out.set(path, render(x));
        }
        void wp; void lp; return null;
      }
      default: return "not something an agent can do";
    }
    /** Links are free to add, except for the ones that record a decision. */
    function links(now: any, old: any): string | null {
      const decided = (f: any) => list(f.links).filter((l) => l?.rel === "contradicts" || l?.state !== undefined || l?.resolved !== undefined || l?.verified !== undefined || /^(supersede|merged|split)/.test(String(l?.rel)));
      const was = decided(old).map((l) => JSON.stringify(l)), is = decided(now).map((l) => JSON.stringify(l));
      if (was.some((l) => !is.includes(l))) return "only evidence settles a contradiction";
      const added = decided(now).filter((l) => !was.includes(JSON.stringify(l)));
      if (added.some((l) => l.rel !== "contradicts" || (l.state ?? "open") !== "open" || l.resolved !== undefined || l.verified !== undefined)) return "only the gate records decisions";
      const seen = list(old.links).map((l) => JSON.stringify(l));
      return list(now.links).some((l) => l?.by !== undefined && l.by !== actor && !seen.includes(JSON.stringify(l))) ? "an agent may only sign as itself" : null;
    }
  }
}
const iso = (v: any) => (v instanceof Date ? v.toISOString().replace(/\.000Z$/, "Z") : String(v));
