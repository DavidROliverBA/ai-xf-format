# E17 H6: twelve questions

Asked of the files, Postgres and Neo4j, with these bundles loaded together: `examples/`,
`data-eng`, `household`, `psychology-kb`, `ai-concepts-kb` and E11's two mapped bundles.
The answer from the files is the reference, computed by a script that shares no code with the
loaders. Concepts are given as `namespace/id`, in UTF-8 byte order.

A link counts only when its target resolves (SPEC §9.2) to a held concept. Inverse links are not
added unless the question says "either direction".

1. Which concepts cite a source whose `resource` starts `https://internal.example.com/`?
2. Which concepts have a `stale_after` earlier than `2026-12-31T00:00:00Z`?
3. Which concepts are **human-reviewed** (SPEC §7.1, current events only)?
4. Which links are open contradictions (§6.5)? Give both ends.
5. Which concepts have a `depends-on` link to `example-payments/orders-table`?
6. Which concepts are within 2 links of `psychology/action-bias`, either direction, without itself?
7. The same, within 3 links.
8. Which links join concepts in two different namespaces? Give both ends and the `rel`.
9. For each deprecated concept, which concept finally replaces it (§6.6), or none?
10. Which documents have `sharepoint.pending_changes` above 0?
11. How many psychology concepts are there of each `conceptType`?
12. How many withheld links are there in each namespace?
