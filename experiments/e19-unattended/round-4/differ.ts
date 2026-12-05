// Does the gate read a note as a Markdown renderer does? Every sentence it reads must be a whole sentence of a paragraph or list item.
// bun differ.ts [folder of notes]...
import { Gate, parse, read } from "./gate";
const N = "\u0001", none = () => "", same = (c: string) => c, para = (c: string) => N + c.replace(/\s*\n\s*/g, " ") + N;
const shown = (b: string): string[] => (Bun as any).markdown.render(b, { heading: () => N, paragraph: para, listItem: para, list: same, blockquote: () => N, code: () => N, codespan: () => "`", strong: same, emphasis: same, link: same, image: () => "`", strikethrough: () => "`", html: () => "`", table: () => N, hr: () => N }).split(N).map((x: string) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
/** A sentence read by the gate is right when its paragraph, as rendered, starts with, ends with or holds it between sentence ends. */
const wrong = (b: string) => { const ps = shown(b); return read(b).say.filter((s) => !ps.some((p) => { for (let i = p.indexOf(s); i >= 0; i = p.indexOf(s, i + 1)) if ((i === 0 || /[.!?…]["”’)]*\s$/.test(p.slice(0, i))) && (i + s.length === p.length || /^\s/.test(p.slice(i + s.length)))) return true; return false; })); };
let seed = 5; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648), pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)]!;
const L = ["Tea is hot.", "Tea is a metal.", "It is a myth that", "in 1984.", "1984. He left.", "# Head", "## Two", "---", "===", "***", "> Quoted.", "> [!note]-", "- Item one.", "- Item", "  more text.", "    deep text.", "\tTabbed.", "* Star.", "+ Plus.", "1. One.", "2. Two.", "3) Three.", "| a | b |", "|---|---|", "a | b", "--- | ---", "**Bold.** Then.", "**Open", "shut.**", "[x](y)", "![i](p.png)", "", "", "", "", "Ends\\", "Two spaces.  ", "  - Nested.", "    - Deeper.", "- [ ] Task.", ": Defined.", "#Tag", "-", "1.", "_Em._ Yes.", "~~No.~~", "Dr. Smith said so.", "- # Head in list", "- > Quote in list", "-     Code in list.", "1.  - Both."];
let bad = 0, n = 0; const seen = new Set<string>();
for (let i = 0; i < 40000; i++) { const b = Array.from({ length: 1 + Math.floor(rnd() * 6) }, () => pick(L)).join("\n") + "\n", w = wrong(b); n++; if (w.length) { bad++; const k = w[0]!; if (seen.size < 14 && !seen.has(k)) { seen.add(k); console.log(JSON.stringify(b), "→", JSON.stringify(w), "shown", JSON.stringify(shown(b))); } } }
// Adding and removing a sentence must leave everything else as a renderer shows it.
let harm = 0, tried = 0; const at = "2026-12-04T00:00:00Z", P = "concepts/a.md";
for (let i = 0; i < 10000; i++) {
  const b = Array.from({ length: 2 + Math.floor(rnd() * 5) }, () => pick(L)).join("\n") + "\n", s = pick(read(b).say.length ? read(b).say : [""]); if (!s) continue;
  const g = new Gate(new Map([[P, `---\nid: a\ntype: C\nsources:\n  - {id: s, resource: "x:1"}\n---\n${b}`]]), new Map([["x:1", "NOT: " + s]]), { maxAgeDays: 9, maxChanged: 9 });
  if (await g.step({ op: "remove", path: P, text: s, at, actor: "w/1" })) continue; tried++;
  const words = (x: string) => shown(x).join(" ").split(s).join(" ").replace(/\s+/g, " ").trim(), now = parse(g.files.get(P))!.body; if (words(b) !== words(now)) { harm++; if (harm < 6) console.log("REMOVE", JSON.stringify(s), JSON.stringify(b), "→", JSON.stringify(now)); }
}
let notes = 0, off = 0, total = 0, odd = 0;
for (const d of Bun.argv.slice(2)) for (const p of new Bun.Glob("**/concepts/**/*.md").scanSync(d)) { const c = parse(await Bun.file(`${d}/${p}`).text()); if (!c) continue; notes++; const r = read(c.body); total += r.say.length; odd += +r.odd; off += wrong(c.body).length; }
console.log(`D1 random notes read wrongly ${bad}/${n}; D2 removals that changed other text ${harm}/${tried}; D3 real notes: ${notes}, sentences ${total}, read wrongly ${off}, notes with text that cannot be read ${odd}`);
