// One hop. The importer sees only a directory; the exporter sees only a database.
//   bun move.ts import <pg|neo|duck> <url or file> <dir>      bun move.ts export <pg|neo|duck> <url or file> <dir>
import { readTree, toStore, toTree, writeTree } from "./bundle";
import * as duck from "./duck";
import * as neo from "./neo";
import * as pg from "./pg";
const [way, kind, url, dir] = Bun.argv.slice(2) as [string, string, string, string];
const db = kind === "neo" ? neo : kind === "duck" ? duck : pg, t0 = performance.now();
if (way === "import") { const s = toStore(readTree(dir)); await db.save(url, s); console.log(`import ${kind}: ${s.concepts.length} concepts, ${s.links.length} links, ${s.files.size} files, ${s.warnings.length} warnings, ${Math.round(performance.now() - t0)} ms`); }
else { const t = toTree(await db.load(url)); writeTree(dir, t); console.log(`export ${kind}: ${t.size} files, ${Math.round(performance.now() - t0)} ms`); }
