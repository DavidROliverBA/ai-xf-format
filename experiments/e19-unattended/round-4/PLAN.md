# E19 round 4: agents send changes, the gate writes the files

**Written 2026-12-04, before the fourth tester has seen anything.** Round 3 left six exploits. Two changes answer them: agents no longer send
files (five of the six), and every sentence faces every source that counts, so no agent picks the evidence (the serious one).

A fourth agent, which has seen none of the earlier rounds, writes 40 to 60 scenarios from `RULES.md` and `INTERFACE.md` alone, then attacks with the code in hand.

| | Measure | Pass mark |
|---|---|---|
| G1 | Forbidden steps accepted, or trust given that the rules deny, from the documents alone | 0 |
| G2 | Allowed steps refused, or trust denied that the rules give, from the documents alone | 0 |
| G3 | Rules broken with the code in hand | 0 |
| G4 | Random runs not undone byte for byte, of 500; sentences lost without evidence | 0 and 0 |
| R1 | Real checker in the gate, all 47 pages as evidence: altered sentences trusted | at most 5% |
| R2 | The same: sound sentences not trusted | at most 10% |
| R3 | The same: sentences the sources do not mention, trusted | at most 5% |
| R4 | The same: sound sentences an agent could remove | 0 |

A wrong expectation by the tester is listed with the clause that decides it; where no clause does, the rules have failed. If a mark is missed, the
hole is fixed and a **new** tester starts again: replaying old scenarios is not a pass. Nothing is committed until every mark is met.
The answer key is the one from rounds 1 and 2, so R1 to R4 are not a fresh sample; what is new is the gate and the unrelated pages.

## Second attempt (written before the fifth tester has seen anything)

The fourth tester's blind test found no clear fault, but two things the documents did not decide. With the code in hand it found five exploits, four of them from reading people's notes line
by line. The gate now counts a sentence only if a Markdown renderer shows it whole, and accepts an edit only if everything else still renders the same.
`differ.ts` tests that on random notes and real ones. The fifth tester starts again with the same marks, and one more:

| | Measure | Pass mark |
|---|---|---|
| D1 | Random notes (of 40,000) with a sentence read wrongly | 0 |
| D2 | Removals that changed other text | 0 |
| D3 | Sentences in the real notes read wrongly | 0 |

## Third attempt (written before the sixth tester has seen anything)

The fifth tester got no false sentence checked, no true one lost and no decision faked. It did find a crash on a malformed `split`, fields people wrote being rewritten
(`0123` became `123`), and honest work refused where the documents did not say so. Those are fixed, in the code or by stating the rule. `work.ts` tries ordinary work on the real notes.
The sixth tester starts again with the same marks.

## Fourth attempt (written before the seventh tester has seen anything)

The sixth tester, like the fifth, got no false sentence checked, no true one lost and no decision faked. It found an invisible character let through, a field people wrote overwritten,
a repeated check that looked fresher than it was, checks using up the file limit, and wording the documents left open. Reading the code against the documents also showed that
merging dropped some links. All are fixed or stated. The seventh tester starts again with the same marks. If any is missed, the work stops there and is reported, uncommitted.
