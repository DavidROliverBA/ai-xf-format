# E17 plan: can a schema move a bundle between databases without custom code?

**Written 2026-12-04, before any run; results in `e17-results.md`.** The hypotheses, pass marks and decision
rules become fixed when this directory is committed.

## Why

Every importer so far carries its own rules. In E12, none of the 431 typed links in
two bundles reached Longview's working tables. In E11, a plain conversion kept 57 of
211 details and a hand-written mapping kept 195. AI-XF names its types and
relationships (§9.3) but does not say which fields a type has or what a link may join,
so a tool cannot build a database from a bundle alone.

The aim is that any two databases can exchange knowledge by each speaking AI-XF, instead of
needing a converter for every pair.

**What this does not need to prove.** E13 already showed that a concept survives a
Postgres `jsonb` column byte for byte with no schema. The question here is whether
knowledge arrives **usable**, in real columns and edges, and still loses nothing.

**Probe, 2026-12-04.** Adding `fields`, `from` and `max` to the fixture vocabularies
left the validator's JSON identical on `examples/`, `data-eng` and `household`, at
Level 3 with their federation, under both parsers. From reading the code, Longview's
parser requires only a string `name` on each value, and DO Notes reads the keys it
knows. Neither importer has been run on an extended vocabulary.

## Corpora

| Corpus | Concepts | Why |
|---|---|---|
| `examples/`, `data-eng`, `household` | 17 | Every core feature; links across bundles |
| `psychology-kb`, `ai-concepts-kb` (at a pinned commit) | 165 | Real exports, with withheld links |
| `e13-canonical/fixtures/adversarial` | 5 | Values chosen to break serialisers |
| E11's two mapped bundles | generated | Custom nested maps (`sharepoint:`, `confluence:`), with a schema written for them (`schemas/`) |
| `source-db/`: a museum database that was never AI-XF | 9 tables | Awkward keys and types on purpose |
| **Holdout A**: a bundle, versions 1 and 2 | about 40 | Unseen by the code; see below |
| **Holdout B**: a database | about 200 rows | Unseen by the code; see below |

**The holdouts** are written by two fresh agents from `HOLDOUT-BRIEFS.md`, who see neither this plan
nor the code. The loaders and exporters are frozen at a commit before either is opened.

## Method

AI-XF is the only thing that passes between databases. Each importer gets an exported bundle and
nothing else: no connection to the previous database, and no original files.

**Route A, knowledge that starts as files:**

    files -> Postgres 17 -> AI-XF -> Neo4j -> AI-XF -> a new Postgres -> AI-XF

**Route B, knowledge that starts in a database** (`source-db/` and holdout B), exported by the rules in
`DATABASE-EXPORT.md`:

    existing Postgres -> AI-XF -> Neo4j -> AI-XF -> a new Postgres

All databases run in throwaway Apple containers. Concepts are compared with
`tools/ai-xf-canon.py`, which the experiment's code does not use.

**Sensitivity check.** Three faults are put into the exporter in turn: links reordered, one
`verified` entry dropped, an offset changed to `Z`. H1 must fail each time, or the
measure is broken and the run does not count.

## Hypotheses and pass criteria

| # | Hypothesis | Measure | Pass |
|---|---|---|---|
| H1 | Nothing is lost | Route A: concepts whose content hash is unchanged in each of the three exports; other files byte-identical | 100% of both |
| H2 | It arrives usable | Conforming values of declared fields held in native columns or properties, and links held as rows or edges, in both databases; overflow holding anything §5 does not send there | 100%, 100%, 0 |
| H3 | No custom code | The frozen code runs both holdouts unchanged, and H1, H2 and H8 hold on them; custom type, field or rel names from any corpus found in the source | yes; 0 |
| H4 | The text is determinate | The 87 cases in `cases.json`, in `INTERFACE.md`'s form: expected by hand, the loader, and an independent implementation in another language | all agree |
| H5 | Existing tools still work | Validator findings with and without the schema, both parsers; Longview and DO Notes importers on an extended vocabulary, in scratch copies | identical; same import report as without it |
| H6 | Both databases answer alike | The 12 questions in `queries.md`, against answers computed from the files | 12 / 12 in each |
| H7 | A schema beats guessing | Infer column types from holdout A version 1, then load version 2: declared fields whose inferred type is wrong, against the same load with the schema | inferred at least 10%; schema 0 |
| H8 | One database can hand over to another through AI-XF | Route B, after leaving out tables with no key: (a) the first export passes Level 3; (b) every non-null value is in the final Postgres with the same text, and every foreign key is a link in both targets; (c) the source's own questions get the same answers from both targets | 0 errors; 100%; all |

## Decision rules

- **All pass:** `PROPOSED-SCHEMA.md` §§1 to 5 go into SPEC §9.3 as optional, with a §13
  entry. §6 goes in as non-normative guidance. Mappings are tested next, as E18.
- **H1 fails:** nothing enters the spec. The cause is fixed and re-run as E17b, with a new
  holdout.
- **H2 or H6 fails:** the failing store's rules are revised and re-run. The schema is not
  adopted on lossless storage alone, since E13 already gives that without one.
- **H3 fails:** record what the loader needed to know, and add it to the schema or narrow
  the claim.
- **H4 fails:** revise the clause behind each disagreement and re-test under a new
  registration.
- **H5 fails:** the additions move to a separate file and the vocabularies stay as they are.
- **H8 fails:** the schema can still be adopted for knowledge bundles on H1 to H7, but the claim narrows to
  "AI-XF moves knowledge between AI-XF stores", and `DATABASE-EXPORT.md` is revised as E17b.
- **H7 fails:** field types are dropped. `from`, `to` and `max` are considered on their own,
  since they cannot be inferred safely from examples.

## Materials

| File | What it is |
|---|---|
| `PROPOSED-SCHEMA.md` | The schema format under test |
| `DATABASE-EXPORT.md` | How any relational database becomes AI-XF |
| `INTERFACE.md`, `cases.json`, `cases-input.json`, `make_cases.py` | H4's 87 cases. Outcomes by hand; the script only formats overflow text. The independent implementer gets `PROPOSED-SCHEMA.md`, `INTERFACE.md`, `cases-input.json` and SPEC Appendix D |
| `queries.md` | H6's 12 questions |
| `schemas/overlays.json` | Fields declared for the existing bundles: added to the top-level `fields` of each one's own vocabulary |
| `source-db/` | H8's museum database and its 8 questions |
| `HOLDOUT-BRIEFS.md` | Briefs for the two unseen sets |

## Limits, stated in advance

- Today's real bundles have almost no custom fields (only `conceptType`), so the evidence
  for field types rests on E11's synthetic bundles and the holdout.
- Two databases are tested. Document and vector stores are not.
- AI-XF writes one file per row. That suits catalogues, registers and reference data, not millions of
  transactions. Time and size at 1,000, 10,000 and 100,000 rows are reported, with no pass mark.
- Columns whose type has no AI-XF equivalent arrive as text. They are reported, with no pass mark.
- Constraints, indexes, triggers and permissions do not move.
- The trip is single-user. Concurrent writing is E10's subject.
- H7's 10% is a judgement about when a schema repays the work of writing one.

## Amendments

**1, 2026-12-04, while writing the exporter and before either holdout was opened.** A join table
with a third foreign key would have lost it as a link, so such a table is exported as concepts
(`DATABASE-EXPORT.md`).
