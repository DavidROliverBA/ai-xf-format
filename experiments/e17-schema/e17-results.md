# E17 results: knowledge moves between databases through AI-XF, with three marks missed

**2026-12-04.** Pre-registered in `PLAN.md` (commit `dc6f9ff`). Loaders and exporter frozen at `eef7565`,
before either holdout was opened, and unchanged since. `run.sh` repeats everything in about 75 seconds;
its output is `results.txt`. Postgres 17, Neo4j 5 Community, Bun 1.3.13, one laptop.

**Verdict: five of eight hypotheses pass. Under the plan's decision rules nothing enters the spec yet.**
No knowledge was lost in any run. The three misses are one unclear test instruction, one gap in SPEC §7.1,
and Neo4j's lack of exact decimals.

| # | Hypothesis | Result | |
|---|---|---|---|
| H1 | Nothing is lost | 201, 42 and 52 concepts, and every other file, identical in all three exports of each corpus. Three deliberate faults were each caught | **Pass** |
| H2 | It arrives usable | 603 of 603 declared values in native columns and 743 of 743 links as rows or edges, in both databases; nothing misplaced. Judged by the independent implementation | **Pass** |
| H3 | No custom code | Both holdouts ran on the frozen code; 0 of 231 custom names found in it | **Pass** |
| H4 | The text is determinate | 86 of 87 cases agree three ways | **Fail** |
| H5 | Existing tools still work | Validator, DO Notes and Longview give byte-identical output with and without the schema keys | **Pass** |
| H6 | Both databases answer alike | 11 of 12 in each | **Fail** |
| H7 | A schema beats guessing | Guessing got 8 of 39 fields wrong (21%); the schema, none | **Pass** |
| H8 | One database hands over to another | (a) 0 validation errors. (b) All 1,603 values and 437 foreign keys arrived. (c) Postgres answers 14 of 14 of the sources' own questions, Neo4j 13 | **Fail** on (c) |

## The three misses

- **H4.** `INTERFACE.md` did not say whether a case's YAML ends with a newline, so the independent
  implementation read a multi-line string without one. No clause of `PROPOSED-SCHEMA.md` was in dispute.
- **H6, question 3.** One concept has `generated` with no `at`. SPEC §7.1 says a verification is current when it
  is at or after `generated.at`, "or when the concept has no `generated`". Read literally, nothing is current
  here, and the reference answers say so. The reference validator treats it as current, and so do both
  databases. The spec and its validator disagree, and OKF v0.3 §5.3 has the same gap.
- **H8, one question.** "Which owners still owe money?" Neo4j has no exact decimal type, so a balance of exactly
  zero came out as a tiny positive number and one owner was wrongly listed. The exact text was still held in the
  overflow, so nothing was lost; the answer was wrong.

## What else it showed

- **Keys are missing from the schema.** Postgres answered the source's SQL unchanged through generated views, but
  the views needed the source's own catalogue to know which column each link refers to. A `key` marker would
  let a tool rebuild them from AI-XF alone.
- **A table per type makes cross-type questions longer.** Question 10 needed a union over five tables in Postgres.
- **Files are the cost of scale.** 100,000 rows (31 MB in Postgres) became 62 MB of text, taking 391 MB on disk. Export took
  8 s, import into Postgres 8 s and into Neo4j 11 s. Import and export were linear.
- **Seven museum columns arrived as text** (uuid, jsonb, bytea, time, timestamp), as `DATABASE-EXPORT.md` says.

## Corrections made along the way

- The museum database, before the freeze, exposed a loader bug: a fraction of a second with no trailing zero was cut
  on export. The 87 cases had missed that form.
- Amendment 1 in `PLAN.md`: join tables with a third foreign key.
- Four Cypher translations were corrected after their first run: two syntax errors (H6, questions 11 and 12) and two
  that did not follow the source (number format; rounding before a comparison). The H8 miss remains after correction.
- What counts as a wrong guess in H7 was fixed at the freeze (`src/infer.ts`). Three of the eight are fields
  version 1 never used; without them it is 5 of 36 (14%).

## Limits

H7 rests on one synthetic bundle. The plan's author also wrote the museum database; holdout B is the
independent check, and it was tidier (no coarser columns). The overflow keeps anything a column cannot hold, so H1 alone
would pass for a store that kept everything there. H2 is what rules that out.

## Next: E17b

1. ~~Say in SPEC §7.1 what `generated` without `at` means, and align the validator.~~ Done in AI-XF v0.6.1 (2026-12-05).
2. Give stores without exact decimals a rule for money, such as whole pence.
3. Say in `INTERFACE.md` that `yaml` ends with a newline, and add the missing fraction case.
4. Consider `key` in the schema.
5. Re-run H4, H6 and H8 with a new independent implementer and a new unseen database.
