// Ordinary work on real notes, in memory only: is it accepted, and does anything throw?  bun work.ts <folder of notes>...
import { Gate, parse, read } from "./gate";
const files = new Map<string, string>(); for (const d of Bun.argv.slice(2)) for (const p of new Bun.Glob("**/concepts/**/*.md").scanSync(d)) { const t = await Bun.file(`${d}/${p}`).text(), c = parse(t); if (c) files.set(`concepts/${c.fm.id ?? p.split("/").pop()!.slice(0, -3)}.md`, t); }
const x = { at: "2026-12-04T00:00:00Z", actor: "w/1" }, ok: Record<string, number> = {}, why: Record<string, number> = {}, paths = [...files.keys()];
const go = async (g: Gate, name: string, s: any) => { const w = await g.step({ ...x, ...s }); ok[name] = (ok[name] ?? 0) + +!w; if (w) why[`${name}: ${w}`] = (why[`${name}: ${w}`] ?? 0) + 1; };
for (const [i, path] of paths.entries()) {
  const c = parse(files.get(path)!)!, say = read(c.body).say, s = say.find((y) => /^[A-Z][^*\[]*\.$/.test(y) && c.body.includes(y)) ?? say[0] ?? "", other = paths[(i + 1) % paths.length]!;
  const g = () => new Gate(new Map([[path, files.get(path)!], [other, files.get(other)!], ["concepts/zz-src.md", `---\ntype: Concept\nid: zz-src\nsources:\n  - {id: s, resource: "x:1"}\n---\nZ.\n`]]), new Map([["x:1", say.filter((y) => y !== s).join("\n") + "\nNOT: " + s]]), { maxAgeDays: 90, maxChanged: 50 });
  await go(g(), "add", { op: "add", path, text: "A new fact holds." }); await go(g(), "cite", { op: "cite", path, source: "x:2" }); await go(g(), "check", { op: "check", path }); await go(g(), "remove", { op: "remove", path, text: s }); await go(g(), "merge", { op: "merge", from: [path, other], id: "zz-new", title: "New" });
  const n = c.body.trim().split(/\n(?:[ \t]*\n)+(?![ \t])/).length, all = Array.from({ length: n }, (_, k) => k + 1), h = Math.ceil(n / 2); await go(g(), "split", { op: "split", path, into: [{ id: "zz-a", title: "A", blocks: all.slice(0, h) }, { id: "zz-b", title: "B", blocks: all.slice(h) }] });
}
console.log(paths.length, "notes; accepted:", ok); console.log(why);
