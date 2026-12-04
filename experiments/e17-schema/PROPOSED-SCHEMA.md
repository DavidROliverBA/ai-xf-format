# E17: the schema format under test

**Draft, 2026-12-04.** Not part of the spec. This is the complete text an
implementer gets, and the candidate wording for SPEC §9.3. The keywords MUST,
SHOULD and MAY are as in RFC 2119.

A schema says what a bundle's knowledge looks like, so that a tool can load it into
a database it has never seen, and back, without code written for that bundle. It
extends the two vocabulary files bundles already carry (`vocab/types.json` and
`vocab/rels.json`). Every addition is optional, and a reader that knows only
`name` and `definition` still works.

## 1. Principles

1. **A schema describes; it never rejects.** A value that breaks the schema is kept
   and reported as a warning. No load fails because of one.
2. **Nothing is lost.** Whatever a store's columns cannot give back exactly is kept
   beside them, in the overflow (§5).
3. **Relationships live in `links`.** There is no reference field type. An owner is
   a link (`rel: owned-by`), not an `owner` field, so it keeps its provenance and
   its body link (SPEC §6.4).
4. **Standard fields are already defined** by AI-XF and OKF. A schema describes only a
   producer's own fields. A declaration that reuses a standard key is ignored, with
   a warning.

## 2. Types: `vocab/types.json`

```json
{
  "version": 1,
  "fields": [
    { "name": "x-acme-team", "type": "string", "definition": "Team that keeps this concept." }
  ],
  "values": [
    {
      "name": "System",
      "definition": "A software service, platform or application.",
      "fields": [
        { "name": "x-acme-tier", "type": "integer", "required": true, "definition": "1 is most critical." },
        { "name": "x-acme-hosting", "type": "string", "values": ["cloud", "on-site"], "definition": "Where it runs." },
        { "name": "x-acme-regions", "type": "string", "list": true, "definition": "Regions it serves." },
        { "name": "x-acme-review", "type": "map", "definition": "Last architecture review.",
          "fields": [
            { "name": "on", "type": "date", "definition": "Date of the review." },
            { "name": "passed", "type": "boolean", "definition": "Whether it passed." }
          ] }
      ]
    }
  ]
}
```

Top-level `fields` apply to every type. A type's own `fields` add to them, and win
where both declare the same name.

| Field key | Rule | Meaning |
|---|---|---|
| `name` | MUST | The frontmatter key, exactly as written. It MUST NOT contain `.`. |
| `type` | MUST | One of the types below. An unknown type is read as undeclared. |
| `definition` | SHOULD | One line, for people and agents. |
| `list` | MAY | `true` when the value is a list of that type. Default `false`. Not allowed on `map`. |
| `required` | MAY | `true` when every concept of the type should have it. An empty value (§5) counts as missing. Default `false`. |
| `values` | MAY | The expected values, for `string` only. |
| `fields` | `map` only | The map's own fields. A map inside a map is not allowed, and is read as undeclared. |

| Type | A value conforms when it is |
|---|---|
| `string` | a string without the character U+0000 |
| `integer` | a whole number within ±(2^53 − 1); `5.0` is whole |
| `number` | a finite number, and within ±(2^53 − 1) if it is whole |
| `decimal` | a **string** matching `-?[0-9]+(\.[0-9]+)?`, such as `"12.50"`: for money and other exact amounts |
| `boolean` | `true` or `false` |
| `date` | a string `YYYY-MM-DD` naming a real date in years 0001 to 9999 |
| `datetime` | a string `YYYY-MM-DDTHH:MM:SS`, an optional fraction, then `Z` or `±HH:MM`, naming a real time (hours 00 to 23, minutes and seconds 00 to 59) |
| `map` | a non-empty mapping |

A value's type is the one the YAML 1.2 core schema gives it (SPEC Appendix D.1), so
`yes` is a string, and an unquoted date is a string too.

## 3. Relationships: `vocab/rels.json`

```json
{
  "version": 1,
  "values": [
    {
      "name": "owned-by",
      "inverse": "owns",
      "definition": "The person accountable for this concept.",
      "from": ["System", "DataAsset"],
      "to": ["Person"],
      "max": 1
    }
  ]
}
```

| Key | Rule | Meaning |
|---|---|---|
| `inverse` | MAY | The name of the other direction. Already written by DO Notes and Longview. |
| `from`, `to` | MAY | The types the link may start and end at. Absent means any. |
| `max` | MAY | The most links of this kind one concept should have. Absent means no limit. |
| `fields` | MAY | The producer's own keys on links of this kind, declared as in §2 (a quantity, a position). |

A link that breaks `from`, `to` or `max` is kept, with a warning. A target the
reader does not hold is never checked.

## 4. Which schema applies

A bundle's own vocabulary applies to its concepts, then the federation's for any type
or rel the bundle does not declare (SPEC §9.5). When several bundles share one
store and declare the same field with different types, the federation's type wins,
then the first bundle in federation order (SPEC §9.2). Values that do not conform to
the winning type go to the overflow.

## 5. Columns and overflow

Every value of a declared field has one of three outcomes. "Column" means whatever
the store offers natively: a SQL column, a node property, a document field.

| Outcome | When | Column | Overflow |
|---|---|---|---|
| **native** | It conforms, and the column gives back exactly the same value | the value | nothing |
| **both** | It conforms, but the column would give back different text | the value | the original |
| **overflow** | It does not conform | empty | the original |

- An **empty** value is `null`, `""`, `[]` or `{}`. It is **overflow**, except `""` in a
  `string` field that is not a list, which is **native**. An absent key has no outcome.
- A `datetime` is **native** only in the form `YYYY-MM-DDTHH:MM:SSZ`. With an offset
  or a fraction it is **both**: the column holds the instant in UTC, cut (not rounded) to
  the microsecond.
- A `decimal` is always **both**, because some stores have no exact decimal type.
- A `list` conforms when every item conforms. It is **both** if any item would be, else
  **native**. One bare conforming value is **both**, with a list of one in the column.
- A `map` is split: each declared field has its own outcome, and every other key is
  **overflow**, kept under the same map.
- An undeclared key is **overflow**.

**Warnings.** A reader warns when a non-empty value does not conform, when a value is outside
`values` (it still conforms), and when a `required` field is missing. It does not warn about
an undeclared key or a bare value in a list field.

The overflow is a mapping of those keys, stored as text in the canonical frontmatter
form (SPEC Appendix D). JSON is not used: it cannot hold infinity, and Postgres
`jsonb` cannot hold U+0000.

**Writing back out:** build the frontmatter from the columns, merge the overflow over
it (the overflow wins, and maps merge key by key), and write the canonical form. If
someone edits a column whose value is also in the overflow, the store MUST remove the
overflow copy, or the edit would be lost.

## 6. What every store holds

| Record | Contents |
|---|---|
| **Concept** | namespace, id (or path, without an id), path, type, standard single-value fields, declared fields, body, overflow |
| **Link** | source concept, position, `rel`, `to` as written, the resolved target if held, the link's other keys, overflow |
| **Entry** | one per item of `verified`, `sources` and `media`: concept, key, position, the keys Appendix D.3 lists, overflow |
| **File** | every other file (`index.md`, `log.md`, the manifest, vocabularies, assets), byte for byte |

- `links`, `verified`, `sources` or `media` that is not a list of mappings stays whole
  in the concept's overflow.
- Export writes `to` as it was written, never the resolved target.
- A store MAY add derived data (inverse links, trust tiers, search indexes, embeddings).
  Derived data is never exported.
- A store MUST NOT enforce the schema with constraints that could refuse a value.

| Store | Concept | Link |
|---|---|---|
| Relational | a row in a shared table, plus a row in a table per type for declared fields | a row in a join table |
| Graph | a node labelled with its type | an edge, to a placeholder node when the target is not held |
| Document | one document | an array inside it |
| Vector | an embedding of the body, filtered by namespace, id, type and declared fields | not held; use beside another store |

E17 tests the first two.

## 7. Left for later

- **Mappings** from outside systems (Confluence, SharePoint) onto a schema. Relational
  databases need none: `DATABASE-EXPORT.md` derives one from the database's own catalogue.
- **Change sets:** saying whether an export is full or partial, and what moved or went.
- **Receipts:** a standard report of a load. The three outcomes in §5 are its likely
  contents.
