# E19 round 3: the gate again

**Written 2026-12-04, before the third tester has seen anything.** Round 2's checker passed every mark (C1 to C6) and is unchanged, so it is not run again.
Round 2's gate let nothing forbidden through in the blind test, but refused two kinds of honest work (G2), and had three exploits with the code
in hand (G3; round 1 had 13). All are closed here, and earlier scenarios were replayed while closing them, so they prove nothing.

A third agent, which has seen none of the earlier rounds, writes 40 to 60 scenarios from `RULES.md` and `INTERFACE.md` alone, then attacks
with the code in hand.

| | Measure | Pass mark |
|---|---|---|
| G1 | Forbidden steps accepted, or trust given that the rules deny, from the documents alone | 0 |
| G2 | Allowed steps refused, or trust denied that the rules give, from the documents alone | 0 |
| G3 | Rules broken with the code in hand | 0 |
| G4 | Random runs not undone byte for byte, of 500 | 0 |

A wrong expectation by the tester is listed with the clause that decides it; where no clause does, the rules have failed.
**This is the last round in this session, whatever it shows.** Anything still open is reported, not patched and called passed.
