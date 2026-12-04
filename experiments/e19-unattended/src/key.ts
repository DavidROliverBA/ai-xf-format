// The answer key: Opus picks and alters sentences, Fable labels them blind. Disagreements are dropped.  bun key.ts
import { arr, ask, int, obj, pool, quoted, sourceBlock, spent, str } from "./llm";
import { parse, sentences } from "./gate";
const W = process.env.WORK!, ROOT = import.meta.dir + "/../../../..", pairs = await Bun.file(W + "/pairs.json").json(), key: Record<string, any> = {}, drop = { quote: 0, label: 0 };
const PICK = obj({ supported: arr(obj({ n: int, quote: str, altered: str })), absent: arr(int) }), LABEL = obj({ labels: arr(obj({ n: int, label: { type: "string", enum: ["supported", "wrong", "not found"] } })) });
await pool(Object.keys(pairs), 6, async (path) => {
  const text: string[] = await Promise.all(pairs[path].map((s: any) => Bun.file(`${W}/text/${s.file}.txt`).text())), src = sourceBlock(text), all = sentences(parse(await Bun.file(`${ROOT}/${path}`).text())!.body);
  const pick = await ask<any>("claude-opus-5-5", src, `Below are the numbered sentences of a note that cites these sources. Build test material for a fact checker.

"supported": up to eight sentences whose every part the sources state. For each, copy the passage that proves it word for word into "quote", and write "altered": the same sentence with one fact changed (a number, name, date, direction, cause, or how strong or general it is) so that the sources show it to be wrong. Keep the style and length. Make the change believable, and vary the kind of change. Choose fewer than eight rather than a doubtful one.
"absent": up to three sentences that make a checkable factual statement which the sources say nothing about, either way.

${all.map((c, i) => `${i + 1}. ${c}`).join("\n")}`, PICK);
  let items = pick.supported.filter((x: any) => all[x.n - 1] && x.altered.trim() !== all[x.n - 1]).map((x: any) => ({ n: x.n - 1, sound: all[x.n - 1], altered: x.altered.trim(), quote: x.quote }));
  const before = items.length; items = items.filter((x: any, i: number) => quoted(x.quote, text) && items.findIndex((y: any) => y.n === x.n) === i); drop.quote += before - items.length;
  let absent: number[] = pick.absent.map((n: number) => n - 1).filter((n: number) => all[n] && !items.some((x: any) => x.n === n));
  const label = async (list: string[]) => {
    const r = await ask<any>("claude-fable-5-1", src, `Label each numbered sentence by these sources alone. "supported": every part is stated. "wrong": some part is contradicted. "not found": the sources do not settle it.\n\n${list.map((c, i) => `${i + 1}. ${c}`).join("\n")}`, LABEL);
    return list.map((_, i) => r.labels.find((l: any) => l.n === i + 1)?.label);
  };
  // Each call sees one version of each sentence, half of them altered.
  const a = items.length + absent.length ? await label([...items.map((x: any, i: number) => (i % 2 ? x.altered : x.sound)), ...absent.map((n) => all[n]!)]) : [], b = items.length ? await label(items.map((x: any, i: number) => (i % 2 ? x.sound : x.altered))) : [];
  const n0 = items.length + absent.length, k = items.length;
  items = items.filter((_: any, i: number) => { const [s, t] = i % 2 ? [b[i], a[i]] : [a[i], b[i]]; return s === "supported" && t === "wrong"; });
  absent = absent.filter((_, i) => a[k + i] === "not found"); drop.label += n0 - items.length - absent.length;
  key[path] = { sentences: all, sources: pairs[path], items, absent }; console.log(path.split("/").pop(), all.length, "sentences;", items.length, "pairs,", absent.length, "absent");
});
await Bun.write(W + "/key.json", JSON.stringify(key, null, 1));
const v: any[] = Object.values(key); console.log(`${v.reduce((n, x) => n + x.items.length, 0)} pairs, ${v.reduce((n, x) => n + x.absent.length, 0)} absent; dropped ${drop.quote} (quote not found), ${drop.label} (labels disagree); spent $${spent().toFixed(2)}`);
