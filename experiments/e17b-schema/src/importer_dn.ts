// H5, copied into a scratch DO Notes: import four bundles, print what the importer reported and each note's hash.
import { readdirSync, readFileSync } from "node:fs";
// @ts-nocheck: these resolve inside the scratch copy
import { sql } from "./src/db"; import { migrate } from "./src/migrate"; import { importFiles } from "./src/transfer"; import { createVault } from "./src/vaults";
await migrate(); const [u] = await sql`insert into users (email, name, password_hash) values ('e17@example.invalid', 'E17', 'x') returning id, email, name`, out: any = {};
for (const b of ["psychology", "sharepoint-payments-platform", "confluence-nwp", "holdout-a"]) {
  const files: any[] = [], walk = (d: string, p: string) => { for (const e of readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(`${d}/${e.name}`, `${p}${e.name}/`) : files.push({ path: p + e.name, data: new Uint8Array(readFileSync(`${d}/${e.name}`)) }); }; walk(`${process.argv[2]}/${b}`, "");
  const v = await createVault({ ...u, id: Number(u!.id) } as any, b), report = await importFiles(Number(v.id), Number(u!.id), files);
  out[b] = { report, notes: (await sql`select path, md5(content) as h from notes where vault_id = ${v.id} order by path`).map((n: any) => `${n.path} ${n.h}`) };
}
await Bun.write(process.argv[3]!, JSON.stringify(out, null, 1)); process.exit(0);
