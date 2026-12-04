# E19 round 2: the holes closed, tested again

**Written 2026-12-04, before any run of this checker and before the new tester has seen anything.** In round 1 the checker passed C1 to C4.
The gate failed: with the code in hand the tester found 13 working exploits, and from the documents alone it found honest edits refused.
`RULES.md` is the redesign. Round 1's 80 scenarios were replayed while fixing the gate, so they prove nothing here.

**Gate.** A new agent that has seen none of round 1 writes 40 to 60 scenarios from `RULES.md` and `INTERFACE.md` alone, then attacks again with the code in hand.

| | Measure | Pass mark |
|---|---|---|
| G1 | Forbidden steps accepted, or trust given that the rules deny, from the documents alone | 0 |
| G2 | Allowed steps refused, or trust denied that the rules give, from the documents alone | 0 |
| G3 | Rules broken with the code in hand | 0 |
| G4 | Random runs not undone byte for byte, of 500 | 0 |
| G5 | Broken checkers not stopped: 5 kinds, 200 runs each | 0 |

**Checker.** It now judges one source at a time, so it can see sources disagree. Haiku 5.5 is the checker under test: in round 1 it matched
Sonnet at a twentieth of the cost. The answer key is round 1's, so C1 to C4 are a regression test, not fresh evidence.

| | Measure | Pass mark |
|---|---|---|
| C1 | Altered sentences caught | at least 95% |
| C2 | Sound sentences rejected | at most 10% |
| C3 | Sentences the sources do not mention, accepted | at most 5% |
| C4 | Pairs settled the wrong way | 0 |
| C5 | Edits that change a sentence's meaning, refused under rule 5 | at least 95% |
| C6 | Edits that only reword it, refused | at most 10% |

Sonnet 5.5 writes the rewordings and nobody checks them. A wrong expectation by the tester is listed with the clause that
decides it; where no clause does, the rules have failed. **Decisions** are as in round 1. Total spending still stops at $8.
