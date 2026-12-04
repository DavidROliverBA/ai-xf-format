// The checker under test. It sees sentences and sources, nothing else; a program confirms every quote.
import { arr, ask, int, obj, quoted, sourceBlock, str } from "./llm";
import type { Verdict } from "./gate";
const SCHEMA = obj({ results: arr(obj({ n: int, quote: str, verdict: { type: "string", enum: ["supported", "wrong", "not found"] } })) });
export async function check(model: string, claims: string[], sources: string[]): Promise<Verdict[]> {
  const r = await ask<{ results: { n: number; quote: string; verdict: Verdict }[] }>(model, sourceBlock(sources), `Check each numbered sentence against the sources above, and nothing else you know.

- "supported": the sources state every part of it, including names, numbers, dates, direction and strength.
- "wrong": the sources contradict any part of it.
- "not found": the sources do not settle it.

For "supported" and "wrong", copy the passage that decides it word for word, as short as possible, into "quote". For "not found", leave "quote" empty. Return one result for every sentence.

${claims.map((c, i) => `${i + 1}. ${c}`).join("\n")}`, SCHEMA);
  const out: Verdict[] = claims.map(() => "not found");
  for (const x of r.results) if (out[x.n - 1] !== undefined && x.verdict !== "not found" && quoted(x.quote, sources)) out[x.n - 1] = x.verdict;
  return out;
}
