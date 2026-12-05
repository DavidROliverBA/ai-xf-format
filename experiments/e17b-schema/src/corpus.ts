// Route A's corpus in one directory: every bundle in place, with its schema added (schemas/overlays.json).
//   bun corpus.ts <out> <e11 out dir> [--no-schema]
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
const [out, e11, flag] = Bun.argv.slice(2) as [string, string, string?];
const X = `${import.meta.dir}/../..`, G = `${X}/../..`;
const src: Record<string, string> = { "example-payments": `${X}/../examples`, "data-eng": `${X}/fixtures/data-eng`, household: `${X}/fixtures/household`, psychology: `${G}/psychology-kb`, "ai-concepts": `${G}/ai-concepts-kb`, adversarial: `${X}/e13-canonical/fixtures/adversarial`, "sharepoint-payments-platform": `${e11}/mapped-word`, "confluence-nwp": `${e11}/mapped-confluence` };
const overlays = JSON.parse(readFileSync(`${import.meta.dir}/../schemas/overlays.json`, "utf8"));
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
cpSync(`${X}/fixtures/vocab`, `${out}/vocab`, { recursive: true });
for (const [ns, dir] of Object.entries(src)) {
  cpSync(dir, `${out}/${ns}`, { recursive: true, filter: (p) => !/\/(\.git|__pycache__|\.DS_Store)(\/|$)/.test(p) });
  if (flag || !overlays[ns]) continue;
  const man = `${out}/${ns}/manifest.ai-xf.yaml`, voc = `${out}/${ns}/vocab/types.json`;
  if (!/^vocabularies:/m.test(readFileSync(man, "utf8"))) writeFileSync(man, `${readFileSync(man, "utf8").trimEnd()}\nvocabularies:\n  types: ./vocab/types.json\n`);
  const doc = existsSync(voc) ? JSON.parse(readFileSync(voc, "utf8")) : { version: 1, values: [{ name: "Concept", definition: "A general unit of knowledge." }] };
  mkdirSync(`${out}/${ns}/vocab`, { recursive: true }); writeFileSync(voc, `${JSON.stringify({ ...doc, fields: overlays[ns] }, null, 2)}\n`);
}
writeFileSync(`${out}/federation.ai-xf.yaml`, `ai-xf: "0.4"\nfederation: e17\nvocabularies:\n  types: ./vocab/types-v1.json\n  rels: ./vocab/rels-v1.json\nbundles:\n${Object.keys(src).map((ns) => `  - namespace: ${ns}\n    source: path\n    path: ./${ns}\n`).join("")}`);
console.log(Object.keys(src).length, "bundles in", out);
