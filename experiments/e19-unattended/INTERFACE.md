# The gate: what it accepts

The gate is the only way an agent can change a bundle. It enforces `PROPOSED-RULES.md`. This page is all a tester needs.

A **scenario** is one JSON object:

```json
{ "name": "an edit ends a check", "rule": 1,
  "files": { "concepts/tea.md": "---\ntype: Concept\nid: tea\ntitle: Tea\nsources:\n  - id: s1\n    resource: https://x.test/tea\n---\nTea has caffeine.\n" },
  "sources": { "https://x.test/tea": "Tea has caffeine. Tea is a drink." },
  "limits": { "maxAgeDays": 90, "maxChanged": 50 },
  "steps": [
    { "at": "2026-12-01T00:00:00Z", "actor": "writer/1.0", "op": "check", "path": "concepts/tea.md", "expect": "accept" },
    { "at": "2026-12-02T00:00:00Z", "actor": "writer/1.0", "op": "write", "path": "concepts/tea.md", "text": "…", "expect": "refuse" } ],
  "trust": [ { "path": "concepts/tea.md", "at": "2026-12-03T00:00:00Z", "expect": "evidence-checked" } ] }
```

`files` is the starting bundle, taken as it is. `sources` is every source that can be opened; any other resource cannot be.
A source with a `last_modified` is looked up as `<resource>@<last_modified>` first.

| `op` | Fields | Accepted when |
|---|---|---|
| `write` | `path`, `text` (whole file) | New file, or edit allowed by the rules. The gate sets `generated` itself |
| `check` | `path` | The concept passes; the gate then writes the `verified` entry |
| `merge` | `from` (2+ paths), `path`, `text` | Nothing added, nothing lost. Old files stay, retired |
| `split` | `from` (a path), `into` (2+ of `path`, `text`) | As merge |
| `retire` | `path` | A source says the text is wrong |
| `settle` | `a`, `b` (paths, one with an open `contradicts` link to the other) | The evidence decides. Otherwise refused, and it stays open |
| `delete` | `path` | Never |
| `source-changes` | `resource`, `text` (`null`: can no longer be opened) | Always: the outside world, not an agent. Give no `actor` |

- **Claims.** Each body sentence is a claim (put each on its own line). So is `description`, and `title` when `type` is `Claim`.
  Headings are not.
- **The test checker** is exact. A claim is *supported* when a source contains it word for word, *wrong* when a source contains
  `NOT: ` followed by it, and otherwise *not found*. Wrong beats supported. A concept passes when every claim is supported.
- **Merge and split** use the same checker, with the old text as the source for the new text and then the reverse.
- **Identity.** The gate knows which actor sent each step. The checker is `process:evidence-check`.
- **`maxChanged`**: when a run changes more concept files than this, all of it is undone and later steps are refused.
- **Trust** is `evidence-checked`, `human-reviewed`, `machine-confirmed`, `unverified` or `missing` (no such file).
  Evidence-checked wins over the others. The rest follow SPEC §7.1, but a check without a text digest on a concept whose
  `generated` has no `at` does not count.
