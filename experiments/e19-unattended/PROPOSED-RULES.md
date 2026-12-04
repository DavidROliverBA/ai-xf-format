# Proposed rules for knowledge that no person checks

**Draft, 2026-12-04. Untested. `SPEC.md` and `CURATOR.md` are unchanged.**

Today AI-XF waits for a person in four places: merging, splitting or retiring knowledge; settling a contradiction;
raising confidence; and the top trust tier. With nobody there, the queue only grows.

**The principle: ask what was checked and against what, instead of who checked it.** When a check cannot be made, the
knowledge stays usable but is labelled unchecked, and nothing waits.

## The rules

1. **A check covers exact text.** Each `verified` entry carries a digest of the text it read. If the text changes, the check
   lapses. Dates decide only when there is no digest, and an undated concept with no digest is unverified.
2. **Nothing checks its own work.** The checker is a different actor from the writer, and sees only the text and its sources,
   not the writer's reasoning. The program running the check writes the `verified` entry; the agent cannot.
3. **Evidence counts; agreement does not.** A check must reach a source or run a test. Two models agreeing is not a check.
4. **Every check expires**, after a set time or when a source changes. It is then run again.
5. **Contradictions are settled by evidence, in this order:**
   1. a test or an attested computation (OKF §10) that can be run now;
   2. the side whose sources pass rule 3, when the other side's do not;
   3. the later edition, when both cite the same source.

   Otherwise the contradiction stays open and readers are given both sides. No votes, and no use of `confidence`.
6. **Everything can be undone.** Agents may merge, split and retire, after a rule 3 check, leaving a tombstone and the old text.
   They never delete.
7. **The system stops itself.** Faults are planted in every run. If the checker misses too many, or a run changes too much of the
   bundle, the run is undone and the bundle becomes read-only until a run passes on a copy.
8. **Agents cannot change the rules**, the limits or the checker, and never write a `human:` actor.

## What it would look like

```yaml
verified:
  - by: process:evidence-check
    at: 2026-12-04T09:30:00Z
    how: source                # source | test
    text: sha256:9f2c…         # title, description, body and sources, as read
    against:
      - source: kerr-1975      # a sources[].id
        content: sha256:41ab…  # the source, as read
```

OKF allows extra keys in a `verified` entry, so OKF tools still read this as machine-confirmed. `human-reviewed` keeps its
meaning: a fact about what happened, which no rule requires.

## What stands in the way today

Measured on the two real bundles, 165 concepts (psychology 102, AI concepts 63):

- **None has a `sources` list**, so rule 3 could pass nothing. Most list references as plain text in the body, which can be
  converted. Many are books a program cannot open; those concepts stay unchecked.
- **None has been checked by a machine.** 78 have a human review. In 58 of those the reviewer is also the named writer,
  and 39 carry the same date.

## Limits

- People still set the rules, the limits and the checker. They leave the loop; they do not disappear.
- A source can be wrong. These rules show that knowledge matches its evidence, not that it is true.
- Actors are self-declared. Between organisations this needs signatures.
- They govern changes to a knowledge base. Actions outside it (payments, messages) need their own rules, and so do legal
  requests to erase data.

## How to test it (E19)

Take copies of real concepts whose sources can be opened. Alter half of the claims, then let the rules run with no person involved.
Suggested pass marks, to be fixed before any run:

| Measure | Pass mark |
|---|---|
| Altered claims caught | at least 95% |
| Sound claims wrongly rejected | at most 10% |
| Checks that survive an edit to the text | 0 |
| Merges and retirements that cannot be undone exactly | 0 |
| Contradictions settled the wrong way | 0; staying open is allowed |
| Runs with a deliberately broken checker that stop themselves | all |
