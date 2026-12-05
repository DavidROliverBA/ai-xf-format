// H4: expected by hand, this loader and the independent implementation, case by case.
const eq = (a: unknown, b: unknown): boolean => Bun.deepEquals(a, b);
const lines = async (p: string) => new Map((await Bun.file(p).text()).trim().split("\n").map((l) => { const j = JSON.parse(l); return [j.id, j]; }));
const [mine, indep] = [await lines(Bun.argv[2]!), await lines(Bun.argv[3]!)];
let agree = 0; const cases = await Bun.file(Bun.argv[4]!).json();
for (const c of cases) {
  const pick = (x: any) => x && { columns: x.columns, overflow: x.overflow, units: x.units, warning: x.warning };
  const [m, i] = [pick(mine.get(c.id)), pick(indep.get(c.id))];
  if (eq(m, c.expected) && eq(i, c.expected)) agree++;
  else console.log(c.id, "\n  expected", JSON.stringify(c.expected), "\n  loader  ", JSON.stringify(m), "\n  indep   ", JSON.stringify(i));
}
console.log(`${agree} / ${cases.length} agree three ways`);
