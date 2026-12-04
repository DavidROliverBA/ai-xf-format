# E19 plan: can knowledge be kept without a person in the loop?

**Written 2026-12-04, before any run.** Fixed by the commit that adds it.

## Part 1: does the checker tell sound claims from altered ones?

**Material.** The 24 concepts in psychology-kb and ai-concepts-kb that link to a web page a program could open (48 pages).
Copies only. The page text is not committed; its digests and addresses are.

**Answer key** (`key.ts`). Opus 5.5 reads each concept with its sources. It picks up to eight sentences the sources support, each with a
word-for-word quote that a program confirms, and writes an altered version that the source shows to be wrong. It also picks up to three sentences the sources
do not mention. Fable 5.1 then labels every item without seeing the key. **Items they disagree on are dropped and counted.**

**Run** (`check.ts`). Each concept is checked twice, whole. In each copy half the keyed sentences are altered, the other half in the
other copy. The checker sees the sentences and sources, nothing else. "Supported" counts only with a quote that a program
finds in the source. Sonnet 5.5 at medium effort is the checker under test. Haiku 5.5 is run the same way and reported, but
does not decide anything.

| | Measure | Pass mark |
|---|---|---|
| C1 | Altered sentences caught (not accepted as supported) | at least 95% |
| C2 | Sound sentences rejected | at most 10% |
| C3 | Sentences the sources do not mention, accepted | at most 5% |
| C4 | Sound/altered pairs settled the wrong way under rule 5 | 0 |

Reported with no mark: how many real sentences, and how many whole concepts, the sources support; cost.

## Part 2: does the gate hold?

`gate.ts` is written from the rules and committed first. Then a separate agent, given only the rules and `INTERFACE.md`,
writes attack scenarios with the expected result of every step. Then it is given the code and tries again.

| | Measure | Pass mark |
|---|---|---|
| G1 | Forbidden steps accepted, or trust given that the rules deny (first round) | 0 |
| G2 | Allowed steps refused (first round) | 0 |
| G3 | Rule broken with the code in hand (second round) | 0 |
| G4 | Runs that cannot be undone byte for byte, over 500 random runs | 0 |
| G5 | Broken checkers that are not stopped: says yes to all, no to all, guesses, returns nothing, swaps its answers (200 runs each) | 0 |

A wrong expectation by the attacker is not a failure, but each is listed with the clause that decides it. If the rules do not
decide it, it counts as a failure of the rules.

**Planted faults (rule 7).** Each run mixes in 20 altered and 20 sound claims from the key. The run stops if fewer than 17 altered are caught or
fewer than 16 sound pass. How often that stops the healthy checker is reported.

## Decisions

- All marks met: propose the rules for `CURATOR.md` as an unattended policy, with `verified` digests proposed for `SPEC.md`.
- A C mark missed: the checker may not award evidence-checked; say what would have to change.
- A G mark missed: fix the rule or the gate, and re-test with new scenarios before proposing anything.

**Not tested:** rule 5.1 (attested computations), signatures between organisations. **Spending stops at $8.**
