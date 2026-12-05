# E17b plan: the three misses fixed, a third store, and keys

**Written 2026-12-05, before any run of the hypotheses.** The hypotheses, pass marks and decision rules are
fixed by the commit that adds this directory. Later changes go under "Amendments", with a date and a reason.
The only things run so far are the two checks described below: a probe of DuckDB, and DuckDB driven from Bun.
E17's plan and results are in `../e17-schema/`.

## Why

E17 passed five of eight hypotheses and lost no knowledge. By its own decision rules nothing enters the spec
until the misses are fixed and re-run under a new registration. The three misses were:

- **H4**, 86 of 87 cases: `INTERFACE.md` did not say whether a case's YAML ends with a newline. Preparing
  this plan showed the cause lies deeper: see "Found while preparing" below.
- **H6**, 11 of 12 questions: SPEC §7.1 did not say what `generated` without `at` means.
- **H8**, 13 of 14 questions in Neo4j: it has no exact decimal type, so a balance of exactly zero came out
  as a tiny positive number.

E17 also found that the schema has no way to mark a key, so views that answer the source's own SQL could not be
rebuilt from the bundle alone.

E17b adds one thing E17 did not plan: **DuckDB as a third store**. Two reasons. It has exact decimals, so it
tests the money question from the other side. And it is a single file with no server, which is the cheapest
form of "a database is a copy you can rebuild". A reader of the article suggested it.

**Probe, 2026-12-05** (DuckDB 2.0.1, on the exported museum bundle, outside this repository). It read
`vocab/types.json` and globbed the 25 concept files directly. `0.10 + 0.20 = 0.30` held as `DECIMAL`. A
200-character column name was kept whole. Lists, dates and zoned timestamps are native. One fault: the
community YAML extension rewrote `2026-12-04T00:00:00Z` as `2026-12-04 00:00:00Z`, so frontmatter is parsed
by the shared loader, never inside DuckDB.

## What changes before the run

Each is made before the freeze. None is made after a holdout is opened.

1. **§7.1.** Done in AI-XF v0.6.1: `generated` with no valid `at` gives no current verification. `main`
   (now v0.6.2) is merged into this branch, and H6's reference answers follow the new text.
2. **Decimals in a store with no exact decimal type** (`PROPOSED-SCHEMA.md` §2 and §5). A `decimal` field MAY
   declare `scale`, a whole number of digits after the point. Such a store MUST hold the value in a form that
   compares exactly: a whole number of the smallest unit (the value times ten to the `scale`) when `scale` is
   declared and the result fits in 64 bits, and otherwise as text. It MUST NOT hold a decimal as a float. The
   exact text stays in the overflow, as now. `DATABASE-EXPORT.md` writes `scale` from `numeric(p, s)`.
3. **`key`, `origin` and `via`** (`PROPOSED-SCHEMA.md` §2 and §3). A field MAY declare `key: true`: it
   identifies the concept in the system it came from. A type, field or rel MAY declare `origin`, its name
   there. A rel MAY declare `via`: pairs saying which field carried the reference and which key field it
   matched. `DATABASE-EXPORT.md` writes all three. None changes how a value is stored.
4. **`INTERFACE.md`.** A case's `yaml` ends with a newline that belongs to it, and the output gains `units`.
   There are now **127 cases**: E17's 87 with their expectations unchanged, and 40 new ones for block strings,
   short fractions of a second, `scale`, `key` and `origin`.
5. **A DuckDB store**, `src/duck.ts`, written to the same `Store` interface as `pg.ts` and `neo.ts`. One
   database file in the scratch directory. DuckDB 2.0.1 through `@duckdb/node-api` 2.0.1-r.1 on Bun 1.3.13.
6. **The reference canonicaliser.** Done in AI-XF v0.6.2: see "Found while preparing".

## Corpora

| Corpus | Role |
|---|---|
| E17's route A corpus (201 concepts), holdout A (42 and 52) | Regression: seen before |
| `source-db/` museum, holdout B | Regression: seen before |
| **Holdout C**: a database, about 200 rows | Unseen. Written by a fresh agent from a brief |
| **Holdout D**: a bundle, about 40 concepts | Unseen. Written by a fresh agent from a brief |

The briefs are in `HOLDOUT-BRIEFS.md`. They are E17's with additions: money columns and amount questions, a
two-column key, a foreign key to a unique column, a join table, and questions in standard SQL so that DuckDB
can run them unchanged. The agents see neither this plan nor the code.
Everything in `src/` is frozen at a commit before either holdout is opened.

## Method

AI-XF is still the only thing that passes between databases.

**Route A**, knowledge that starts as files:

    files -> Postgres 17 -> AI-XF -> Neo4j -> AI-XF -> DuckDB -> AI-XF -> a new Postgres -> AI-XF

**Route B**, knowledge that starts in a database:

    existing Postgres -> AI-XF -> Neo4j -> AI-XF -> DuckDB -> AI-XF -> a new Postgres

Postgres and Neo4j run in throwaway Apple containers. DuckDB runs in-process. Concepts are compared with
`tools/ai-xf-canon.py`, which the experiment's code does not use.

**Sensitivity check.** E17's three faults, plus two new ones: the last digit of one decimal changed, and one
`via` pair dropped. H1 must fail on the first four and H9 on the fifth, or the run does not count.

**The independent implementer** is new, sees only `PROPOSED-SCHEMA.md`, `INTERFACE.md`, `cases-input.json`
and SPEC Appendix D, and writes in a language other than TypeScript and Python.

## Hypotheses and pass criteria

Numbers follow E17, so a result can be read against the earlier one.

| # | Hypothesis | Measure | Pass |
|---|---|---|---|
| H1 | Nothing is lost, with a third store in the chain | Route A, every corpus: concepts whose content hash is unchanged in each of the four exports; other files byte-identical | 100% of both |
| H2 | It arrives usable in DuckDB too | Conforming values of declared fields in native columns, and links as rows, in DuckDB; in Neo4j, every decimal with a `scale` held as a whole number; anything misplaced in the overflow | 100%, 100%, 0 |
| H3 | No custom code, for three stores | The frozen code runs holdouts C and D unchanged; custom type, field or rel names from any corpus found in `src/`, `duck.ts` included | yes; 0 |
| H4 | The text is determinate | The 127 cases: expected by hand, the loader, and the new independent implementation | all agree |
| H6 | All three stores answer alike | The 12 questions in `queries.md`, against answers computed from the files under v0.6.1 | 12 / 12 in each |
| H8 | One database hands over to another | Route B on the museum, holdout B and holdout C: (a) the first export passes Level 3; (b) every non-null value is in the final Postgres with the same text, and every foreign key is a link in all three targets; (c) each source's own questions get the same answers from all three targets | 0 errors; 100%; all |
| H9 | Keys let a tool rebuild the source's shape | Views built in the final Postgres and in DuckDB from the bundle alone, with no access to the source's catalogue: the source's own SQL, unchanged, against them | every question of all three sources, in both |

H5 and H7 passed in E17 and are not re-run, with one exception: H5's check that existing tools ignore the
schema keys is repeated for `scale`, `key`, `origin` and `via`, and must again give identical output.

**Reported, with no pass mark:**

- Lines of shared code (`bundle.ts`, `classify.ts`, the route scripts) changed to make room for DuckDB, and
  the length of `duck.ts` beside `pg.ts` and `neo.ts`.
- Time and size for 1,000, 10,000 and 100,000 rows into DuckDB, beside E17's figures for the other two.
- Whether the cross-type question that needed a five-table union in Postgres is shorter in DuckDB.
- Decimals with no declared `scale`, and how each store held them.

## Decision rules

- **All pass:** `PROPOSED-SCHEMA.md` §§1 to 5, with `scale`, `key`, `origin` and `via`, go into SPEC §9.3 as optional,
  with a §13 entry. §6 goes in as guidance. Mappings are tested next, as E18.
- **H1 fails:** nothing enters the spec. If only the DuckDB leg fails, see the DuckDB rule below.
- **H4 fails:** the clause behind each disagreement is revised and re-tested. A second miss on wording that
  is in `INTERFACE.md` and not in the schema text does not block the schema; it is recorded.
- **H6 or H8(c) fails in Neo4j on a decimal:** the `scale` rule is not enough. The schema is adopted with the
  statement that a store with no exact decimal type cannot be relied on for questions about amounts.
- **H8 fails otherwise:** the schema is adopted for knowledge bundles on H1 to H6, the claim narrows to
  "AI-XF moves knowledge between AI-XF stores", and `DATABASE-EXPORT.md` stays out of the spec.
- **H9 fails:** `key`, `origin` and `via` are left out. The rest stands on the other hypotheses.
- **Only DuckDB fails** (H1, H2, H6 or H8, with Postgres and Neo4j passing): the schema is judged on the two
  stores E17 registered. The DuckDB result is published as a failure with its cause, and no claim is made
  for a third store.
- **H3 fails:** record what the loader needed to know, and add it to the schema or narrow the claim.

## Found while preparing

**The two reference canonicalisers disagree on a block string that ends the frontmatter.** For

    f: |
      one
      two
    ---

`tools/ai-xf-canon.py` reads `f` as `"one\ntwo"` and `experiments/e13-canonical/canon.ts` reads it as
`"one\ntwo\n"`. Both cut the last newline off the frontmatter text before parsing it; the two YAML libraries
then treat the missing newline differently. The two give different canonical files and different content
hashes for the same concept. E13's 273 concepts had no such value, so it was not seen. This is the real cause
of E17's H4 miss, and it is a gap in SPEC Appendix D, not only in `INTERFACE.md`.

The cases here expect `"one\ntwo\n"`, which is what YAML gives when the newline before the closing `---` is
part of the frontmatter. **Decided and fixed in AI-XF v0.6.2** (2026-12-05): Appendix D.1 says so, and both
canonicalisers follow it. The loader in `src/` must be checked against the same ten fixtures before the freeze.

## Before registration

| # | Item | State |
|---|---|---|
| 1 | `main` (v0.6.1) merged into `e17-schema`; step 1 struck from `e17-results.md` | Done |
| 2 | `PROPOSED-SCHEMA.md` with `scale`, `key`, `origin` and `via` | Written |
| 3 | `DATABASE-EXPORT.md` writing all four | Written |
| 4 | `INTERFACE.md`, `make_cases.py`, `cases.json` (127), `cases-input.json` | Written |
| 5 | `HOLDOUT-BRIEFS.md` for C and D | Written |
| 6 | DuckDB driven from Bun | Checked: it runs. Two things to allow for: `at` is a reserved word, so every name is quoted; a zoned timestamp prints as `2026-12-05 10:00:00.123456+00` and must be re-formatted on reading |
| 7 | The canonicaliser decision above | Done: AI-XF v0.6.2 (2026-12-05), merged into this branch |

The code (`src/`, with `duck.ts`, units in the Neo4j store, and the view builder for H9) is written after
registration and frozen before the holdouts are opened, as in E17.

## Limits, stated in advance

- Three stores are tested: one relational server, one graph database and one in-process analytical database.
  Document and vector stores are not.
- DuckDB allows one writer at a time. This trip is single-user, as E17's was; concurrent writing is E10's
  subject.
- DuckDB's graph extension is not used. Links are rows, walked with recursive queries, as in Postgres.
- `scale` covers amounts with a fixed number of decimal places. A decimal with no fixed scale is held as text
  in a store without exact decimals, and such a store cannot do arithmetic on it.
- The regression corpora have been seen by the code. Only holdouts C and D are unseen.
- Claude models write the holdouts, the independent implementation and the code. A person has not
  implemented the schema.
- Constraints other than keys, indexes, triggers and permissions still do not move.

## Amendments

**1, 2026-12-05, while writing the DuckDB store and before either holdout was written or opened.** DuckDB's
exact decimal is not like Postgres's `numeric`: it needs a fixed scale and holds at most 38 digits.
`PROPOSED-SCHEMA.md` §5 spoke only of stores with an exact decimal type and stores without one. DuckDB is
between the two, so the store does this:

- A decimal field **with** a `scale` gets a `DECIMAL(38, scale)` column for the values that have units, and a
  text column beside it for the values that do not (more digits than the scale, or too large).
- A decimal field **with no** `scale` is held as text, as in Neo4j.

H2's measure for DuckDB is unchanged: every conforming value is in a native column. A decimal held in the text
column counts as held, and is reported under "decimals with no declared `scale`, and how each store held them".
No pass mark changes. If the schema is adopted, §5 gains a sentence for stores whose decimals need a scale.

**2, 2026-12-05, at the freeze and before either holdout was written or opened.** Things settled while writing
the code, on the corpora E17 had already used:

- **Neo4j questions are asked in units.** The Cypher for the museum (2 of 8 questions) and for holdout B (3 of 6)
  was rewritten to compare and add whole units, turning the result into pounds only at the end. E17's versions
  assumed floats. Cypher for holdout C will be written the same way, after it is opened, as E17's was.
- **DuckDB views and decimals with no scale.** Such a column is text in DuckDB (amendment 1). The H9 view reads
  it as a decimal with as many places as the longest value in the column, up to 18.
- **Question 9 of H6** was restated so that one SQL statement runs in both Postgres and DuckDB. Its answer is
  unchanged. Question 3 follows SPEC §7.1 as of v0.6.1 in all three stores and in the reference answers.
- **Seen in development, and not corrected:** on holdout B, DuckDB answers 5 of 6 of the source's questions.
  It divides decimals as floating point, so "which owners still owe money?" lists one owner whose balance is
  exactly zero. The source's SQL is run unchanged, as H8 requires, so this stands. Holdout B is a regression
  corpus, so under H8 as registered DuckDB is expected to fail (c), and the "only DuckDB fails" rule applies if
  nothing else does.
- **The `via` fault** drops the first pair of the museum's `artwork-artist` rel.

`src/` is frozen at the commit that adds this amendment. `run.sh` on the seen corpora at that commit: every
concept identical in all four exports (42, 52 and 201); H6 12 of 12 in each store; the museum 8 of 8 in each;
holdout B 6, 5 and 6 of 6 (Postgres, DuckDB, Neo4j); all five faults caught; 0 of 232 custom names in the
source; the three existing tools unchanged by the new keys. H4 and H2 have no judge until the independent
implementation is written.
