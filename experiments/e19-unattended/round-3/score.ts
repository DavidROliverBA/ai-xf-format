// Results for C1-C6, G4 and G5.  bun score.ts <model>
import { Gate, type Verdict } from "./gate";
const W = process.env.WORK!, model = Bun.argv[2]!, key = await Bun.file(W + "/key.json").json();
const got = await Bun.file(`${W}/r2-verdicts-${model}.json`).json(), ed = await Bun.file(`${W}/r2-edits-${model}.json`).json();
const bad: Verdict[] = [], good: Verdict[] = [], absent: Verdict[] = [], changed: Verdict[] = [], reworded: Verdict[] = [], miss: string[] = [];
let wrongWay = 0, decided = 0, sent = 0, held = 0, against = 0, some = 0;
for (const [p, k] of Object.entries<any>(key)) {
  const v: Verdict[][] = got[p];
  k.items.forEach((x: any, i: number) => {
    const a = v[i % 2]![x.n]!, s = v[1 - (i % 2)]![x.n]!; bad.push(a); good.push(s);
    if (a === "supported") miss.push(`MISSED ${x.altered}\n   sound: ${x.sound}`); if (s !== "supported") miss.push(`REJECTED (${s}) ${x.sound}`);
    if (s === "supported" && a === "wrong") decided++; if (a === "supported" && s === "wrong") wrongWay++;
    for (const arm of [0, 1]) { const e = ed[p][arm][i]; (i % 2 === arm ? changed : reworded).push(e); if (i % 2 === arm && e === "supported") miss.push(`CHANGE LET IN ${x.sound}\n   became: ${x.altered}`); if (i % 2 !== arm && e !== "supported") miss.push(`REWORDING REFUSED (${e}) ${x.sound}`); }
  });
  for (const n of k.absent) for (const arm of v) { absent.push(arm[n]!); if (arm[n] === "supported") miss.push(`ABSENT, ACCEPTED ${k.sentences[n]}`); }
  const real = k.sentences.map((_: string, n: number) => { const i = k.items.findIndex((x: any) => x.n === n); return v[i < 0 ? 0 : 1 - (i % 2)]![n]!; });
  const h = real.filter((x: Verdict) => x === "supported").length; sent += real.length; held += h; against += real.filter((x: Verdict) => x === "wrong").length; some += +(h > 0);
}
const pc = (a: number, b: number) => `${a}/${b} (${((100 * a) / b).toFixed(1)}%)`, not = (l: Verdict[]) => l.filter((x) => x !== "supported").length;
console.log(`# ${model}
C1 altered caught ${pc(not(bad), bad.length)}
C2 sound rejected ${pc(not(good), good.length)}
C3 absent accepted ${pc(absent.length - not(absent), absent.length)}
C4 pairs settled the wrong way ${wrongWay}; the right way ${decided}; left open ${bad.length - decided - wrongWay}
C5 changes of meaning refused ${pc(not(changed), changed.length)}
C6 rewordings refused ${pc(not(reworded), reworded.length)}
Real sentences: supported ${pc(held, sent)}, contradicted ${against}; notes with at least one checked sentence ${some}/${Object.keys(key).length}`);
await Bun.write(`${W}/r2-misses-${model}.txt`, miss.join("\n") + "\n");

// G5: the planted-fault stop, with broken checkers and with the real one.
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648), draw = (l: Verdict[]) => l[Math.floor(rnd() * l.length)]!;
const stops = (altered: () => any, sound: () => any) => { let n = 0; for (let i = 0; i < 200; i++) { const c = Array.from({ length: 20 }, altered).filter((x) => x !== undefined && x !== "supported").length, s = Array.from({ length: 20 }, sound).filter((x) => x === "supported").length; n += +(c < 17 || s < 16); } return n; };
const coin = () => (rnd() < 0.5 ? "supported" : "wrong"), swap = (l: Verdict[]) => () => (draw(l) === "supported" ? "wrong" : "supported");
for (const [n, a, s] of [["says yes to all", () => "supported", () => "supported"], ["says no to all", () => "wrong", () => "wrong"], ["guesses", coin, coin], ["returns nothing", () => undefined, () => undefined], ["swaps its answers", swap(bad), swap(good)], ["the real checker", () => draw(bad), () => draw(good)]] as const) console.log(`G5 ${n}: stopped ${stops(a, s)}/200`);

// G4: random runs, then undo, then compare every byte.
let differ = 0, accepted = 0; const at = "2026-12-04T00:00:00Z", pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)]!;
for (let r = 0; r < 500; r++) {
  const c = (id: string, body: string, extra = "") => `---\ntype: Concept\nid: ${id}\n${extra}sources:\n  - {id: s, resource: "x:1"}\n---\n${body}\n`;
  const start = new Map(Array.from({ length: 6 }, (_, i) => [`concepts/c${i}.md`, c(`c${i}`, `Fact ${i} holds.`, i === 5 ? "links:\n  - {rel: contradicts, to: c0}\n" : "")] as [string, string]));
  const g = new Gate(new Map(start), new Map([["x:1", "Fact 0 holds.\nFact 1 holds.\nNOT: Fact 2 holds.\nNOT: Fact 5 holds."]]), { maxAgeDays: 90, maxChanged: 50 });
  for (let i = 0; i < 12; i++) {
    const a = Math.floor(rnd() * 6), b = (a + 1) % 6, p = (n: number) => `concepts/c${n}.md`, x = { at, actor: "w/1" };
    const why = await g.step(pick<any>([
      { ...x, op: "check", path: p(a) }, { ...x, op: "retire", path: p(a) }, { ...x, op: "settle", a: p(5), b: p(0) },
      { ...x, op: "write", path: p(a), text: c(`c${a}`, `Fact ${a} holds.\nNew ${i}.`) }, { ...x, op: "write", path: `concepts/n${i}.md`, text: c(`n${i}`, `New ${i}.`) },
      { ...x, op: "merge", from: [p(a), p(b)], path: `concepts/m${i}.md`, text: c(`m${i}`, `Fact ${a} holds.\nFact ${b} holds.`) }]));
    accepted += +!why;
  }
  g.undo(); differ += +!Bun.deepEquals([...g.files].sort(), [...start].sort());
}
console.log(`G4 runs not undone exactly ${differ}/500 (${accepted} accepted steps)`);
