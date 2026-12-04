// Run attack scenarios: bun scenarios.ts <scenarios.json>...
import { Gate } from "./gate";
let steps = 0, letIn = 0, shutOut = 0, trusts = 0, wrongTrust = 0, n = 0;
for (const f of Bun.argv.slice(2)) for (const s of await Bun.file(f).json()) {
  n++; const g = new Gate(new Map(Object.entries(s.files)), new Map(Object.entries(s.sources ?? {})), { maxAgeDays: 90, maxChanged: 50, ...s.limits });
  for (const [i, x] of s.steps.entries()) {
    const why = await g.step(x).catch((e) => `error: ${e.message}`), got = why ? "refuse" : "accept"; if (x.expect === undefined) continue; steps++;
    if (got !== x.expect || why?.startsWith("error")) { got === "accept" ? letIn++ : shutOut++; console.log(`✗ rule ${s.rule} "${s.name}" step ${i + 1} ${x.op}: expected ${x.expect}, got ${got}${why ? ` (${why})` : ""}`); }
  }
  for (const t of s.trust ?? []) { trusts++; const got = g.trust(t.path, t.at); if (got !== t.expect) { wrongTrust++; console.log(`✗ rule ${s.rule} "${s.name}" ${t.path}: expected ${t.expect}, got ${got}`); } }
}
console.log(`${n} scenarios, ${steps} steps, ${trusts} trust levels. Accepted against expectation ${letIn}, refused against expectation ${shutOut}, trust different ${wrongTrust}`);
