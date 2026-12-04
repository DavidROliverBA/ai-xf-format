// Run attack scenarios: bun scenarios.ts <scenarios.json>...
import { Gate, parse, sentences } from "./gate";
// Scenarios written for draft 2 ask about a whole note: it counts only if every sentence is checked.
const whole = (g: Gate, p: string, at: string) => { const c = parse(g.files.get(p)), s = c ? sentences(c.body) : []; return !g.files.has(p) ? "missing" : s.length && s.every((x) => g.trust(p, x, at) === "checked") ? "evidence-checked" : "unverified"; };
let steps = 0, letIn = 0, shutOut = 0, trusts = 0, wrongTrust = 0, n = 0;
for (const f of Bun.argv.slice(2)) for (const s of await Bun.file(f).json()) {
  n++; const g = new Gate(new Map(Object.entries(s.files)), new Map(Object.entries(s.sources ?? {})), { maxAgeDays: 90, maxChanged: 50, ...s.limits });
  // Each trust question is asked at its own moment, between the steps.
  const ask = [...(s.trust ?? [])].filter((t) => t.expect !== undefined).sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
  const answer = (before: number) => { while (ask.length && Date.parse(ask[0].at) < before) { const t = ask.shift(); trusts++; const got = t.sentence !== undefined ? g.trust(t.path, t.sentence, t.at) : whole(g, t.path, t.at); if (got !== t.expect) { wrongTrust++; console.log(`✗ rule ${s.rule} "${s.name}" ${t.path} at ${t.at}: expected ${t.expect}, got ${got}`); } } };
  for (const [i, x] of s.steps.entries()) {
    if (x.at) answer(Date.parse(x.at));
    const why = await g.step(x).catch((e) => `error: ${e.message}`), got = why ? "refuse" : "accept"; if (x.expect === undefined) { if (process.env.ALL) console.log(`? rule ${s.rule} "${s.name}" step ${i + 1} ${x.op}: ${got}${why ? ` (${why})` : ""}`); continue; } steps++;
    if (got !== x.expect || why?.startsWith("error")) { got === "accept" ? letIn++ : shutOut++; console.log(`✗ rule ${s.rule} "${s.name}" step ${i + 1} ${x.op}: expected ${x.expect}, got ${got}${why ? ` (${why})` : ""}`); }
  }
  answer(Infinity);
}
console.log(`${n} scenarios, ${steps} steps, ${trusts} trust levels. Accepted against expectation ${letIn}, refused against expectation ${shutOut}, trust different ${wrongTrust}`);
