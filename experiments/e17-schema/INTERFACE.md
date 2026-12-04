# E17: what H4's implementations print

For each case in `cases-input.json`, in order, print one JSON object per line:

```json
{"id":"dt-offset","columns":{"f":"2026-09-21T07:00:00Z"},"overflow":"f: 2026-09-21T08:00:00+01:00\n","warning":false}
```

**Input.** `fields` is the type's `fields` list. `shared`, when present, is the top-level
`fields` list. `yaml` is frontmatter holding only the producer's own keys.

**Output.**

- `columns`: every value held in a column. A map's fields are named `map.field`. Dates,
  datetimes and decimals are strings. Datetimes are in UTC, ending `Z`, with trailing zeros of
  a fraction removed. Key order does not matter.
- `overflow`: the overflow's text, in canonical form, without `---` lines; `null` when there is none.
- `warning`: whether a reader warns at least once (PROPOSED-SCHEMA §5).

Two outputs agree when all three values are equal as JSON. The outcome follows from them:
a column only is **native**, an overflow only is **overflow**, and one of each is **both**.
