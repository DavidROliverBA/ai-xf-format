// G4: random runs, then undo, then compare every byte. Also checks, after every accepted step, that nothing was lost without evidence.
import { Gate, parse, read } from "./gate";
let seed = 11; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648), pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)]!;
let differ = 0, accepted = 0, lost = 0; const ops: Record<string, number> = {};
const at = "2026-12-04T00:00:00Z", x = { at, actor: "w/1" }, denied = new Set(["Fact 2 holds.", "Fact 5 holds."]);
for (let r = 0; r < 500; r++) {
  const c = (n: number, extra = "") => `---\ntype: Concept\nid: c${n}\n${extra}sources:\n  - {id: s, resource: "x:1"}\n---\n# Fact ${n}\n\nFact ${n} holds.\n\n- Item ${n}.\n`;
  const start = new Map(Array.from({ length: 6 }, (_, i) => [`concepts/c${i}.md`, c(i, i === 5 ? "links:\n  - {rel: contradicts, to: c0}\n" : "")] as [string, string]));
  const g = new Gate(new Map(start), new Map([["x:1", "Fact 0 holds.\nFact 1 holds.\nItem 0.\nNOT: Fact 2 holds.\nNOT: Fact 5 holds.\nNOT: Item 5."], ["x:2", "Item 1."]]), { maxAgeDays: 90, maxChanged: 50 });
  const said = () => new Set([...g.files.values()].flatMap((t) => { const p = parse(t)!; return p.fm.status === "deprecated" ? [] : read(p.body).say; }));
  for (let i = 0; i < 15; i++) {
    const path = pick([...g.files.keys()]), other = pick([...g.files.keys()]), n = Math.floor(rnd() * 6), before = said();
    const s = pick<any>([{ op: "check", path }, { op: "retire", path }, { op: "settle", a: "concepts/c5.md", b: "concepts/c0.md" }, { op: "add", path, text: `New ${i}.` }, { op: "create", id: `n${i}`, title: "N", text: `New ${i}.` },
      { op: "cite", path, source: "x:2" }, { op: "link", path, rel: "relates-to", to: `c${n}` }, { op: "remove", path, text: `Fact ${n} holds.` }, { op: "merge", from: [path, other], id: `m${i}`, title: "M" },
      { op: "split", path, into: [{ id: `s${i}a`, title: "A", blocks: [1, 2] }, { id: `s${i}b`, title: "B", blocks: [3] }] }]);
    if (await g.step({ ...x, ...s })) continue;
    accepted++; ops[s.op] = (ops[s.op] ?? 0) + 1; const now = said(); for (const t of before) if (!now.has(t) && !denied.has(t) && t !== "Item 5.") lost++;
  }
  g.undo(); differ += +!Bun.deepEquals([...g.files].sort(), [...start].sort());
}
console.log(`G4 runs not undone exactly ${differ}/500 (${accepted} accepted steps: ${JSON.stringify(ops)}); sentences lost without evidence ${lost}`);
