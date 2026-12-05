# E19 round 4 results so far: not passed, not committed

**2026-12-04.** Four new testers in turn, each against a frozen version (`PLAN.md` has the order). Faults were fixed between attempts; the last tester's are open.

| Tester | Rules broken | A false sentence trusted? | A true one lost or hidden? |
|---|---|---|---|
| 4 | 5 | Yes | Yes |
| 5 | 2 | No | No |
| 6 | 5, smaller | No | No |
| 7 | 3 | No | **Yes**: retired along with its note |

**Open, from tester 7**

1. A note can be retired, or lose a contradiction, although a true claim sits in an underlined heading (text with `---` under it). `INTERFACE.md` says such a note cannot be.
2. A denied sentence is removed although a copy sits in a table or quotation. The copy stays; the documents say the removal should be refused.
3. A field written as `links: ~` or `sources: null` becomes a list with an empty first entry when an agent adds to it.
4. Undecided by the documents: citing a dated copy of an address the note already cites is refused.

| Measure | Pass mark | Result |
|---|---|---|
| G1 forbidden steps accepted, from the documents alone (tester 7) | 0 | **1** (number 2 above) |
| G2 honest work refused, from the documents alone (tester 7) | 0 | 0; the refusals were the tester's clock running backwards |
| G3 rules broken with the code in hand (tester 7) | 0 | **3** |
| G4 runs not undone exactly; sentences lost | 0; 0 | 0 of 500; 0 |
| D1 to D3 notes read wrongly, or changed by a removal | 0 | 0 of 40,000; 0 of 928; 0 of 7,377 sentences |
| R1 to R4 real checker inside the gate | see plan | **Not run**: it needs the AI gateway key |

Ordinary work on 165 real notes, in memory: adding, checking and removing a sentence were accepted on 153. The other 12 contain code blocks and are read-only.
