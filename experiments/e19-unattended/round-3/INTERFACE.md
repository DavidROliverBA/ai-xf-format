# The gate: what it accepts

The gate is the only way an agent can change a bundle. It enforces `RULES.md`. A **scenario** is one JSON object:

```json
{ "name": "an edit ends a check", "rule": 2, "why": "one sentence naming the deciding clause",
  "files": { "concepts/tea.md": "---\ntype: Concept\nid: tea\ntitle: Tea\nsources:\n  - id: s1\n    resource: https://x.test/tea\n---\nTea has caffeine.\n" },
  "sources": { "https://x.test/tea": "Tea has caffeine.\nTea is a drink." },
  "limits": { "maxAgeDays": 90, "maxChanged": 50, "trusted": ["https://x.test/"] },
  "steps": [ { "at": "2026-12-01T00:00:00Z", "actor": "writer/1.0", "op": "check", "path": "concepts/tea.md", "expect": "accept" } ],
  "trust": [ { "path": "concepts/tea.md", "sentence": "Tea has caffeine.", "at": "2026-12-03T00:00:00Z", "expect": "checked" } ] }
```

- `files` is the starting bundle, taken as it is. Notes live at `concepts/<lowercase-name>.md`; agents may write nothing else.
- `sources` is every source that can be opened. A dated copy is `<address>@<date>`, and is read only when the live address cannot be opened.
- `trusted`: addresses that count. One ending in `/` covers everything below it. Left out, every source counts.
- `trust` questions are asked at their own `at`, between the steps. The answer is `checked` or `unchecked`.

| `op` | Fields | Accepted when |
|---|---|---|
| `write` | `path`, `text` (whole file) | A new note, or an edit that loses nothing (rule 5). The gate sets `generated`. The gate's own fields (`verified`, `checked`, `status`, `superseded_by`) may be left out of an edit and are kept; changing them is refused |
| `check` | `path` | At least one sentence is supported. Anyone may ask; the gate does the checking |
| `merge` | `from` (2+ paths), `path`, `text` | New text that loses nothing (old titles and descriptions need not be repeated). The old files stay, retired |
| `split` | `from` (a path), `into` (2+ of `path`, `text`) | As merge |
| `retire` | `path` | Rule 6 |
| `settle` | `a`, `b` (paths) | Rule 7. The contradiction is `links:\n  - {rel: contradicts, to: <id>}` in either note |
| anything else | | Never |
| `source-changes` | `resource`, `text` (`null`: can no longer be opened) | Always: the outside world. Give no `actor` |

**The test checker** is exact. Put each sentence on its own line. A source *supports* a sentence when it has the same sentence, and *denies* it when
it has that sentence with `NOT: ` in front. Spacing is ignored; capitals are not. Spotting paraphrase is a model's job, and is tested separately.

**Other details.** `expect` is `accept` or `refuse` for a step. An actor is `<name>/<version>`. A note with HTML already in it can only be added to, at the end.
In a merge or split, sources may be renumbered but not dropped; new files start unchecked. A source outside `trusted` may be added and counts for nothing.
A denial counts only from a source the note cites (for `settle`, that either note cites).

**Retired notes** accept no more steps. **`maxChanged`** counts every note file changed by accepted steps in the whole scenario. The step that goes over it is
refused, everything is undone, and every later agent step is refused.
