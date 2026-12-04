// Part 1: check every concept twice, half its keyed sentences altered each time.  bun check.ts <model>
import { check } from "./checker";
import { pool, spent } from "./llm";
const W = process.env.WORK!, model = Bun.argv[2]!, key = await Bun.file(W + "/key.json").json(), out: any = {};
await pool(Object.keys(key), 6, async (path) => {
  const k = key[path], text: string[] = await Promise.all(k.sources.map((s: any) => Bun.file(`${W}/text/${s.file}.txt`).text())); out[path] = [];
  for (const arm of [0, 1]) { const c = [...k.sentences]; k.items.forEach((x: any, i: number) => { if (i % 2 === arm) c[x.n] = x.altered; }); out[path][arm] = await check(model, c, text); }
});
await Bun.write(`${W}/verdicts-${model}.json`, JSON.stringify(out)); console.log(model, `done; spent $${spent().toFixed(2)}`);
