# E17b: exporting any relational database to AI-XF

**Draft 2, 2026-12-05.** E17's rules, with `scale`, `key`, `origin` and `via` written into the vocabularies
(marked *E17b*). The rules a generic exporter follows for a database that was never
AI-XF. It reads only the database's own catalogue and rows; it has no settings per database
beyond a **namespace** and a list of tables and columns to **leave out**.

Everything the exporter's account can read is exported unless it is left out. Passwords, tokens
and personal data MUST be left out by the operator; the exporter cannot recognise them.

## Rows, columns and keys

| In the database | In AI-XF |
|---|---|
| Table | a type, named exactly as the table |
| Row | a concept, at `<table>/<id>.md` |
| Primary key | `id`: the table name and key values as a lower-case slug, cut to 40 characters, then `-` and the first 12 hex digits of the SHA-256 of the JSON list `[table, key values as text]` |
| Column | a field `x-<namespace>-<column>` in `vocab/types.json`, with `origin: <column>` *(E17b)* |
| Primary key column | its field has `key: true` *(E17b)* |
| `NULL` | the key is absent |
| Column comment, else its name | the field's `definition` |
| Column named `title` or `name`, else the id | `title` (as well as its own field) |
| The export itself | `generated: {by: process:db-export, at: <one fixed time>}`; no `verified` |

A table with no primary key is not exported, and is named in the report.

## Foreign keys

- A foreign key becomes a link. Its `rel` is `<table>-<columns without a final _id>` in kebab-case,
  with the inverse `<rel>-of`, `from` the table, `to` the referenced table, and `max: 1`.
- *(E17b)* The rel has a `via` pair for each column of the foreign key, in the key's order: `field` is the
  referring column's field and `key` is the referenced column's field. The referenced columns need not be
  the primary key.
- Its columns are declared as fields, but written only when there is no link (a key with a `NULL`
  part). Otherwise the linked concept's own fields hold the value.
- A **join table** (its primary key is exactly two foreign keys, it has no other foreign key, and
  nothing refers to it)
  becomes links, not concepts: `rel` is the table name in kebab-case, from the first key's table
  to the second's. Its other columns are fields on the link.
- *(E17b)* A join table's rel has `origin`, the table's name. Its two foreign keys' columns are declared in
  the rel's `fields` with `key: true` and are never written on a link. Its `via` has a pair for each of
  those columns: `end: from` for the first key's columns and `end: to` for the second's.
- If two rel names collide, the later ones in (table, column) order gain `-2`, `-3`.
- The body lists every link as a markdown link (SPEC §6.4), and holds nothing else.

## Column types

| Postgres | Field type | Coarser? |
|---|---|---|
| `smallint`, `integer` | `integer` | |
| `bigint` | `integer` when every value fits, else `decimal` with `scale: 0` *(E17b)* | |
| `numeric` | `decimal`; `numeric(p, s)` with `s` from 0 to 18 also gives `scale: s` *(E17b)* | |
| `real`, `double precision` | `number` | |
| `boolean`, `date` | the same | |
| `timestamptz` | `datetime`, in UTC | |
| `text`, `varchar`, `char` | `string` | length limits go |
| enum | `string` with `values` | |
| one-dimensional array without nulls | a `list` of its type | |
| `timestamp`, `time`, `interval`, `uuid`, `json`, `jsonb`, `bytea`, any other | `string`, as Postgres prints it | **yes** |

A **coarser** column keeps its exact text but loses its type. The report lists every one.
Special values (`NaN`, `infinity`) are written as Postgres prints them, as strings, and reach the
overflow.

## What does not move

Indexes, defaults, checks, `NOT NULL` and unique constraints (the primary key is marked, but not enforced), triggers, functions, views, sequences and
permissions. AI-XF carries what the database knows, not how it behaves.
(`NOT NULL` is not the schema's `required`: a `NOT NULL` column may hold empty text.)
