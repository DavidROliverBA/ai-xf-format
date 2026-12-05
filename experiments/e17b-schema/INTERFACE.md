# E17b: what H4's implementations print

For each case in `cases-input.json`, in order, print one JSON object per line:

```json
{"id":"dt-offset","columns":{"f":"2026-09-21T07:00:00Z"},"overflow":"f: 2026-09-21T08:00:00+01:00\n","units":{},"warning":false}
```

**Input.** `fields` is the type's `fields` list. `shared`, when present, is the top-level
`fields` list. `yaml` is frontmatter holding only the producer's own keys. It is the exact text between the
two `---` lines, and it always ends with a newline, which belongs to it. Do not add or remove one: a block
string's last line break depends on it.

**Output.**

- `columns`: every value held in a column. A map's fields are named `map.field`. Dates,
  datetimes and decimals are strings. Datetimes are in UTC, ending `Z`, with trailing zeros of
  a fraction removed. Key order does not matter.
- `overflow`: the overflow's text, in canonical form, without `---` lines; `null` when there is none.
- `units`: for each column that holds a decimal with units (PROPOSED-SCHEMA §5), the units as a **string**
  of digits with `-` before a negative number and no leading zeros; a list of such strings for a list field.
  Zero is `"0"`, never `"-0"`. A column with no units is left out. `{}` when there are none.
- `warning`: whether a reader warns at least once (PROPOSED-SCHEMA §5).

Two outputs agree when all four values are equal as JSON. The outcome follows from them:
a column only is **native**, an overflow only is **overflow**, and one of each is **both**.
