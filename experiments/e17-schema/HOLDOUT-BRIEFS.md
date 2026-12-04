# E17: briefs for the unseen material

Two fresh agents, one brief each. Each works in an empty directory outside this repository and
is told to read nothing else. Their output is opened only after the loaders and exporters are frozen.

## Brief A: a knowledge bundle

You get `PROPOSED-SCHEMA.md` and `SPEC.md`. Write an AI-XF bundle of about 40 concepts on a subject
you choose, other than payments, psychology, AI, museums or a household. Use fictional people and
organisations.

- Include `vocab/types.json` with at least 5 types and 20 fields, using every field type and at least
  3 lists, and `vocab/rels.json` with at least 4 relationships of your own, one with `fields`.
- Write the values as a busy team would over two years: several hands, uneven habits, and about one
  value in twenty that breaks the schema.
- Include deprecated concepts with successors, an open contradiction, verifications and sources.
- It must pass `ai-xf-validate.py --level 3` with no errors.
- Then write **version 2**: the same bundle after six months of ordinary work. Change about 15
  concepts, add about 10 and retire 3. Do not change the schema. New values that follow it may take
  any form it allows.

Deliver `v1/` and `v2/`.

## Brief B: a database

You get no AI-XF documents. Write one Postgres 17 script that creates and fills a small database for an
organisation you choose, other than a museum: 8 to 12 related tables and about 200 rows. Make it look
like a working system that has grown for years, with the column types, keys and untidy values such systems
have. Use fictional data. Use no extensions.

Also write 6 questions its users would ask, each needing a join, a range or a chain of references, with the
SQL that answers them and an exact sort order.

Deliver `source.sql` and `queries.sql`.
