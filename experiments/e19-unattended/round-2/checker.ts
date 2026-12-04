// The checker: each sentence is judged against one text at a time. A program confirms every quote.
import { arr, ask, int, obj, quoted, sourceBlock, str } from "../src/llm";
import type { Verdict } from "./gate";
const SCHEMA = obj({ results: arr(obj({ n: int, quote: str, verdict: { type: "string", enum: ["supported", "wrong", "not found"] } })) });

export async function check(model: string, say: string[], text: string): Promise<Verdict[]> {
  const r = await ask<{ results: { n: number; quote: string; verdict: Verdict }[] }>(model, sourceBlock([text]), `Check each numbered sentence against the source above, and nothing else you know.

- "supported": the source states every part of it, including names, numbers, dates, direction and strength.
- "wrong": the source contradicts any part of it.
- "not found": the source does not settle it.

For "supported" and "wrong", copy the passage that decides it word for word, as short as possible, into "quote". For "not found", leave "quote" empty. Return one result for every sentence.

${say.map((c, i) => `${i + 1}. ${c}`).join("\n")}`, SCHEMA);
  const out: Verdict[] = say.map(() => "not found");
  for (const x of r.results) if (out[x.n - 1] !== undefined && x.verdict !== "not found" && quoted(x.quote, [text])) out[x.n - 1] = x.verdict;
  return out;
}

/** Supported by some source and denied by none, or the reverse. Anything else is open. */
export async function judge(model: string, say: string[], texts: string[]): Promise<Verdict[]> {
  const all = await Promise.all(texts.map((t) => check(model, say, t)));
  return say.map((_, i) => {
    const yes = all.some((v) => v[i] === "supported"), no = all.some((v) => v[i] === "wrong");
    return yes && !no ? "supported" : no && !yes ? "wrong" : "not found";
  });
}
