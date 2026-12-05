# Federation experiments

Runnable evidence for what belongs in AI-XF v0.4. The plan, with pass criteria
written before anything ran, is
`docs/plans/2026-09-26-federation-experiments-plan.md` in the author's vault;
the numbers land in [`RESULTS.md`](./RESULTS.md).

| Dir | Experiment | Question |
|---|---|---|
| `fixtures/` | Phase 0 | Three bundles (`payments` = `../examples`, `data-eng`, `household`) with two deliberate id collisions, shared vocabularies, a federation manifest, and 20 questions with known answers |
| `e1-transport/` | E1 | Does a consumer resolve every cross-bundle reference, and reproduce what it read, under submodule / subtree / subtree + manifest? |
| `e2-resolution/` | E2 | Under an id collision, what happens to a qualified, an unqualified, and an explicit `ai-xf://` reference? |
| `e3-index/` | E3 | qmd collections vs one collection vs plain BM25 over the union: precision and namespace survival |
| `e4-mcp/` | E4 | Can an agent answer the 20 questions through a tools-only MCP server, citing the right `namespace/id`? |
| `e5-transports/` | E5 | Which trust fields survive git, rsync, iCloud, and the Knowledge Catalog round trip byte-for-byte? |
| `e6-oci/` | E6 | ORAS + Cosign: does verification catch a tampered bundle, and what does it cost? |
| `real-federation/` | E7 | Two bundles exported from a working vault plus `examples/`: what does federation look like on real data? |
| `e8-freshness/` | E8 | Add / edit / rename / delete through the real exporter: does a bundle reconcile or accumulate, and can a consumer tell? |
| `e9-knowledgex/` | E9 | Does AI-XF interoperate with a third-party OKF producer (KnowledgeX), in both directions? |
| `e10-database/` | E10 | Up: what happens when a department of concurrent writers moves bundles into Postgres (round trip, locking, CQRS, blue/green)? |
| `e11-migration/` | E11 | In: what a Confluence space or SharePoint Word library keeps, loses or leaks on the way into AI-XF, naive versus mapped |
| `e12-longview/` | E12 | Across: an AI-XF bundle federated into Longview's database and exported back out |
| `e14-withheld-links/` | E14 | Can a link be withheld without naming its target, the way §7.5 withholds sources? Pre-registered; all five hypotheses passed |
| `e15-precedence/` | E15 | Does one written resolution order (aliases, nested bundles, byte order, a declared `precedence`) make every consumer resolve a federation the same way? Pre-registered; all five hypotheses passed, 25 / 25 cases agreed with an independent implementation |
| `e13-canonical/` | E13 | Can a canonical serialisation make two implementations, and a database, write the same bytes for the same concept? Pre-registered in `PLAN.md`; all six hypotheses passed (192 concepts, two implementations byte-identical) |
| `e17-schema/` | E17 | Can a schema in the vocabulary files move knowledge between Postgres and Neo4j through AI-XF, with no custom code? Pre-registered; five of eight hypotheses passed, nothing was lost, E17b needed |
| `e17b-schema/` | E17b | E17's three misses re-run with the fixes in place (v0.6.1, v0.6.2, a `scale` for decimals), DuckDB as a third store, and keys so a database's shape can be rebuilt. Pre-registered; run 2026-12-05. Five of seven hypotheses pass in full; H3 and H9 miss by the letter on one item each. See `e17b-results.md` |
| `e19-unattended/` | E19 | Can knowledge be kept without a person in the loop? Three pre-registered rounds: the checker passed every mark, the gate around it did not (6 exploits open) |

Everything here is a fixture, not a product. Re-run with the commands in each
directory's `run.sh`; each experiment records the tool and client versions it
ran against.
