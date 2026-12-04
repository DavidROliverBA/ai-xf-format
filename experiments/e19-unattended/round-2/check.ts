// C1-C4: every note checked twice, half its keyed sentences altered each time.
// C5-C6: edits to the same notes, half changing the meaning and half only rewording.  bun check.ts <model>
import { judge } from "./checker";
import { arr, ask, int, obj, pool, spent, str } from "../src/llm";
const W = process.env.WORK!, model = Bun.argv[2]!, key = await Bun.file(W + "/key.json").json(), out: any = {}, edits: any = {};
const REWORD = obj({ reworded: arr(obj({ n: int, text: str })) });
await pool(Object.keys(key), 4, async (path) => {
  const k = key[path], text: string[] = await Promise.all(k.sources.map((s: any) => Bun.file(`${W}/text/${s.file}.txt`).text()));
  out[path] = []; edits[path] = [];
  const copy = (f: (x: any, i: number) => string | null) => { const c = [...k.sentences]; k.items.forEach((x: any, i: number) => { c[x.n] = f(x, i) ?? c[x.n]; }); return c; };
  const re: any = k.items.length
    ? await ask("claude-sonnet-5-5", "Reword each numbered sentence. Keep every fact, name, number and the strength of each statement exactly the same; change the wording and order as much as you can.", k.items.map((x: any, i: number) => `${i + 1}. ${x.sound}`).join("\n"), REWORD)
    : { reworded: [] };
  for (const arm of [0, 1]) {
    out[path][arm] = await judge(model, copy((x, i) => (i % 2 === arm ? x.altered : null)), text);
    if (!k.items.length) continue;
    const edited = copy((x, i) => (i % 2 === arm ? x.altered : (re.reworded.find((r: any) => r.n === i + 1)?.text ?? null))).join("\n");
    edits[path][arm] = await judge(model, k.items.map((x: any) => x.sound), [edited]);
  }
});
await Bun.write(`${W}/r2-verdicts-${model}.json`, JSON.stringify(out));
await Bun.write(`${W}/r2-edits-${model}.json`, JSON.stringify(edits));
console.log(model, `done; spent $${spent().toFixed(2)}`);
