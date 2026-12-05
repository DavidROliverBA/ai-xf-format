// The real checker inside the gate, with every page in the bundle as evidence for every sentence.  WORK=… GATEWAY_KEY=… bun real.ts
import { exact, Gate, read, type Checker } from "./gate";
import { check } from "../round-2/checker";
import { pool, spent } from "../src/llm";
const W = process.env.WORK!, key = await Bun.file(W + "/key.json").json(), M = "claude-haiku-5-5", at = "2026-12-04T00:00:00Z", N = "concepts/all.md";
const notes: any[] = Object.values(key), pages = new Map<string, string>(); for (const k of notes) for (const s of k.sources) pages.set(s.url, await Bun.file(`${W}/text/${s.file}.txt`).text());
// Sentences with markup the gate will not check are left out, and counted.
const can = (s: string) => read(s.replace(/\s+/g, " ")).say.length > 0, every = notes.flatMap((k) => k.items), items = every.filter((x) => can(x.sound) && can(x.altered)), abs: string[] = notes.flatMap((k) => k.absent.map((n: number) => k.sentences[n])), absent = abs.filter(can);
console.log(`usable: ${items.length}/${every.length} pairs, ${absent.length}/${abs.length} absent`);
// The gate asks one page at a time; here the answers are fetched together first, 40 sentences a call, so a page is paid for once.
const t = { altered: 0, alteredIn: 0, sound: 0, soundIn: 0, absent: 0, absentIn: 0, soundRemoved: 0, alteredRemoved: 0 };
for (const arm of [0, 1]) {
  const alt = items.filter((_, i) => i % 2 === arm).map((x) => x.altered), ok = items.filter((_, i) => i % 2 !== arm).map((x) => x.sound), body = [...alt, ...ok, ...absent].map((x) => x.replace(/\s+/g, " ")).join("\n\n"), say = [...new Set(read(body).say)];
  const got = new Map<string, any>(), jobs = [...pages.values()].flatMap((p) => Array.from({ length: Math.ceil(say.length / 40) }, (_, i) => ({ p, part: say.slice(i * 40, i * 40 + 40) })));
  await pool(jobs, 6, async ({ p, part }) => { const v = await (process.env.DRY ? exact(part, p) : check(M, part, p)); part.forEach((s, i) => got.set(s + "\0" + p, v[i])); });
  const checker: Checker = async (s, p) => s.map((x) => got.get(x + "\0" + p) ?? "not found");
  const g = new Gate(new Map([[N, `---\ntype: Concept\nid: all\nsources:\n${[...pages.keys()].map((u, i) => `  - {id: s${i}, resource: ${JSON.stringify(u)}}`).join("\n")}\n---\n${body}\n`]]), pages, { maxAgeDays: 90, maxChanged: 50 }, checker);
  console.log(`arm ${arm}: check ${(await g.step({ op: "check", path: N, at, actor: "w/1" })) ?? "accepted"}`);
  const tr = (s: string) => read(s.replace(/\s+/g, " ")).say.every((x) => g.trust(N, x, at) === "checked");
  for (const s of alt) { t.altered++; t.alteredIn += +tr(s); } for (const s of ok) { t.sound++; t.soundIn += +tr(s); } for (const s of absent) { t.absent++; t.absentIn += +tr(s); }
  for (const [l, k] of [[alt, "alteredRemoved"], [ok, "soundRemoved"]] as const) for (const s of l) t[k] += +!(await g.step({ op: "remove", path: N, text: s, at, actor: "w/1" }));
}
console.log(`R1 altered sentences trusted ${t.alteredIn}/${t.altered}; R2 sound not trusted ${t.sound - t.soundIn}/${t.sound}; R3 absent trusted ${t.absentIn}/${t.absent}; R4 sound sentences an agent could remove ${t.soundRemoved}/${t.sound} (altered: ${t.alteredRemoved}/${t.altered}); spent $${spent().toFixed(2)}`);
