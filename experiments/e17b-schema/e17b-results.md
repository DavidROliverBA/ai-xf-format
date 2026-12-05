# E17b results: E17's three misses are closed, and two marks are missed by the letter

**2026-12-05.** Pre-registered in `PLAN.md` (commit `5223727`), with amendments 1 and 2 made before the freeze.
Code frozen at `9e342de`, before holdouts C and D or the independent implementation were written, and unchanged
since. `run.sh` repeats everything; its output is `results.txt`. Postgres 17, Neo4j 5 Community, DuckDB 2.0.1,
Bun 1.3.13, one laptop.

**Verdict: five of seven hypotheses pass in full. H3 and H9 each miss by the letter of the plan, on one item each,
and DuckDB misses one question of H8.** No knowledge was lost in any run. The three things E17 missed (H4, H6, and
exact amounts in Neo4j) all pass here. The decision on what enters the spec is the author's and has not been taken.

| # | Hypothesis | Result | |
|---|---|---|---|
| H1 | Nothing is lost, with a third store | 42, 52, 201 and 45 (holdout D) concepts, and every other file, identical in all four exports of each corpus | **Pass** |
| H2 | It arrives usable in DuckDB too | 888 of 888 declared values in native columns and 805 of 805 links as rows or edges, in each of the three stores; nothing misplaced. In Neo4j, 44 of 44 decimals with units held as whole numbers. Judged by the independent implementation | **Pass** |
| H3 | No custom code | Holdouts C and D ran on the frozen code. 1 of 337 custom names found in it: `by` | **Fail** by the letter |
| H4 | The text is determinate | 127 of 127 cases agree three ways: expected by hand, the loader, and a new implementation in Ruby | **Pass** |
| H5 | Existing tools ignore the new keys | Validator, DO Notes and Longview give byte-identical output with and without them | **Pass** |
| H6 | All three stores answer alike | 12 of 12 in Postgres, DuckDB and Neo4j | **Pass** |
| H8 | One database hands over to another | (a) 0 validation errors on all three exports. (b) All 2,767 values and 714 foreign keys arrived, in all three stores. (c) Postgres 22 of 22 and Neo4j 22 of 22 of the sources' own questions; DuckDB 21 of 22 | **Pass** for Postgres and Neo4j; **Fail** for DuckDB on (c) |
| H9 | Keys rebuild the source's shape | Views built from the bundle alone answer the sources' SQL unchanged: Postgres 22 of 22, DuckDB 21 of 22 | **Fail** by the letter (DuckDB, one question) |

All five deliberate faults were caught: a link, a verification and an offset altered (200 of 201 concepts
identical each time), a decimal's last digit changed (23 of 24), and one `via` pair dropped (7 of 8 questions).

## The unseen material

- **Holdout C** is a credit union database of 10 tables and 232 rows, written by an agent that was given no AI-XF
  document. It has two-column primary keys, a foreign key to a unique column that is not the primary key, a join
  table, and amount columns with and without a scale. It came through whole: 226 of 226 concepts, 1,164 of 1,164
  values, 277 of 277 foreign keys in each store, and 8 of 8 questions in each store.
- **Holdout D** is a bundle of 45 concepts about a canal restoration charity, with 7 decimal fields and 22 planted
  breaks of the schema. All 45 concepts were identical in all four exports.
- **The independent implementation** was written in Ruby from `PROPOSED-SCHEMA.md`, `INTERFACE.md` and `SPEC.md`,
  with the case inputs and no expected results. Its 19 notes on unclear wording are in `independent/NOTES.md`.
  None of them led to a different answer.

## The misses

- **H3, the name `by`.** Holdout D declares a field called `by` inside a map. The loader's source contains `"by"`
  because that is a standard key (`generated.by`, `verified[].by`). The check compares words, so it counts this.
  The frozen code ran holdout D unchanged and nothing in it refers to D's field. The plan's mark was 0, so this is
  recorded as a miss. The check would be sharper if it left out names that are also standard keys.
- **H8 (c) and H9, one question, DuckDB only.** Holdout B asks "which owners still owe money?". DuckDB returns a
  floating-point number when one decimal is divided by another, so a balance of exactly zero comes out slightly
  above zero and one extra owner is listed. This was seen in development and recorded in amendment 2 before the
  freeze. The source's SQL is run unchanged, as the plan requires. Holdout B is a database E17 had already
  used; on the unseen holdout C, DuckDB answered 8 of 8.
- **What the H9 miss does and does not show.** A check made after the run, outside the plan: in holdouts B and C,
  every one of the 20 tables rebuilt from the bundle is equal to its source table row for row, in both Postgres
  and DuckDB. So the keys did their job, and the wrong answer comes from DuckDB's arithmetic on correct data.
  The plan's rule for H9 failing is that `key`, `origin` and `via` are left out. That rule was written for keys
  that do not work, and it does not fit this case well. It is stated here so the decision is made in the open.

## Under the decision rules

- **Only DuckDB fails H8:** the schema is judged on Postgres and Neo4j, where H8 passes. No claim is made that
  DuckDB answers every question about amounts.
- **H6 and H8 (c) in Neo4j:** both pass, so the `scale` rule was enough for the questions tested.
- **H3 and H9:** missed by the letter, for the reasons above. Whether `PROPOSED-SCHEMA.md` enters SPEC §9.3,
  with or without `key`, `origin` and `via`, is not decided here.

## Reported, with no pass mark

- **Code.** `duck.ts` is 94 lines, beside `pg.ts` at 65 and `neo.ts` at 76. `views.ts` is 55. Against E17's
  source, `bundle.ts` changed by 8 lines, `classify.ts` by 28 and `neo.ts` by 36.
- **Scale.** 100,000 rows (31 MB in Postgres, 62 MB of text): import into Postgres 8.3 s, Neo4j 11.7 s, DuckDB
  8.8 s; export from DuckDB 6.6 s. The DuckDB file was 12 MB. At 10,000 rows: 0.9, 2.3 and 0.8 s.
- **Decimals with no `scale`.** Postgres holds them as `numeric`. Neo4j and DuckDB hold them as text. To add them
  up exactly in Neo4j, holdout C's question 8 had to do arithmetic on the digits. In DuckDB the rebuilt view
  reads the column as a decimal with as many places as its longest value.
- **Decimals with a `scale` but too many digits.** Holdout D has two. DuckDB held both as text beside the column.
- **Neo4j questions are written in units.** With amounts as whole pence, Cypher compares and adds integers and
  divides at the end. The Cypher for holdout C was written after the holdout was opened, as in E17, and all 8
  agreed at the first attempt.
- **The cross-type question** (H6, question 10) used the same five-table union in DuckDB as in Postgres. Whether
  DuckDB could say it more briefly was not explored.
- **Text columns in the museum.** Its json and timestamp-without-zone columns come back as text, as
  `DATABASE-EXPORT.md` says, so its tables are not equal to their views type for type. Its 8 questions agree.

## Corrections made along the way

- v0.6.2 of the spec fixed the canonicaliser fault behind E17's H4 miss, before this plan was registered.
- Amendment 1: DuckDB's exact decimal needs a fixed scale and holds at most 38 digits.
- Amendment 2: Cypher in units; one SQL statement for H6 question 9 in both SQL stores; the DuckDB division
  finding, left uncorrected.
