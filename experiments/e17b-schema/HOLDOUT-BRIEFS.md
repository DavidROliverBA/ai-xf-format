# E17b: briefs for the unseen material

Two fresh agents, one brief each. Each works in an empty directory outside this repository and
is told to read nothing else. Their output is opened only after the loaders and exporters are frozen.
The briefs are E17's with the changes marked *E17b*.

## Brief D: a knowledge bundle

You get `PROPOSED-SCHEMA.md` and `SPEC.md`. Write an AI-XF bundle of about 40 concepts on a subject
you choose, other than payments, psychology, AI, museums, a household, cider making or a veterinary practice
*(E17b: the last two were E17's holdouts)*. Use fictional people and organisations.

- Include `vocab/types.json` with at least 5 types and 20 fields, using every field type and at least
  3 lists, and `vocab/rels.json` with at least 4 relationships of your own, one with `fields`.
- *(E17b)* At least 4 fields are `decimal`: 2 with a `scale` and 2 without. Some amounts are exactly zero,
  some are negative, and some have fewer digits after the point than the `scale` allows.
- Write the values as a busy team would over two years: several hands, uneven habits, and about one
  value in twenty that breaks the schema.
- Include deprecated concepts with successors, an open contradiction, verifications and sources.
- *(E17b)* Include one concept whose `generated` has no `at` and which has a `verified` entry.
- It must pass `ai-xf-validate.py --level 3` with no errors. Warnings are allowed.

Deliver the bundle in `d/`. *(E17b: no second version is needed, because H7 is not re-run.)*

## Brief C: a database

You get no AI-XF documents. Write one Postgres 17 script that creates and fills a small database for an
organisation you choose, other than a museum, a cider maker or a veterinary practice: 8 to 12 related tables
and about 200 rows. Make it look like a working system that has grown for years, with the column types,
keys and untidy values such systems have. Use fictional data. Use no extensions.

*(E17b)* The organisation handles money. At least two tables have amount columns of type `numeric` with a
stated precision and scale, and at least one has a `numeric` column with none. Balances that are exactly
zero, negative amounts and amounts that sum to a round figure all occur. At least one table has a primary
key of two columns, at least one foreign key refers to a unique column that is not the primary key, and at
least one table joins two others.

Also write 8 questions its users would ask, each needing a join, a range or a chain of references, with the
SQL that answers them and an exact sort order. *(E17b)* At least three compare amounts with each other or
with zero, or sum them. Write each as one statement of standard SQL, with no Postgres-only functions, so
that another SQL database can run it unchanged.

Deliver `source.sql` and `queries.sql`.
