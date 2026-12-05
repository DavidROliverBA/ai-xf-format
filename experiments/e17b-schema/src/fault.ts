// The sensitivity check: export from Postgres with one deliberate fault. H1 must then fail.
//   bun fault.ts <url> <dir> <links|verified|offset>
import { toTree, writeTree } from "./bundle";
import { load } from "./pg";
const [url, dir, kind] = Bun.argv.slice(2) as [string, string, string], s = await load(url);
let hit = 0;
if (kind === "links") { const p = s.links.find((l) => s.links.filter((m) => m.path === l.path).length > 1)!.path, two = s.links.filter((l) => l.path === p && l.pos < 2); [two[0]!.pos, two[1]!.pos] = [two[1]!.pos, two[0]!.pos]; hit++; }
if (kind === "verified") { s.entries.verified.pop(); hit++; }
if (kind === "offset") for (const e of [...s.entries.verified, ...s.concepts, ...s.links]) if (!hit && e.overflow && /T[\d:.]+[+-]\d\d:\d\d/.test(e.overflow)) { e.overflow = e.overflow.replace(/(T[\d:.]+)[+-]\d\d:\d\d/, "$1Z"); hit++; }
writeTree(dir, toTree(s)); console.log(`fault ${kind}: ${hit} made`);
