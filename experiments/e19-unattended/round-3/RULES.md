# Rules for knowledge that no person checks

**Draft 4, 2026-12-04.** `SPEC.md` and `CURATOR.md` are unchanged.

**The principle: ask what was checked and against what, instead of who checked it.** What cannot be checked stays usable and is
labelled unchecked. Nothing waits for a person.

1. **Trust belongs to a sentence, not a note.** A check lists the sentences that evidence supports. Everything else in the file,
   including headings and fields, is unchecked.
2. **A check covers exact text.** If the note or any of its sources changes, or the check gets too old, it lapses and is run again.
3. **Only evidence counts.** A sentence is checked when a source supports it and no source denies it. Agreement between models,
   `confidence` and votes count for nothing.
4. **People choose which sources count**, as a list of addresses. The newest edition that can be opened is the one that is read,
   even when a note cites an older dated copy.
   Agents may add sources to a note but not remove them.
5. **Nothing is lost without evidence against it.** An edit, merge or split must keep every sentence, unless a source denies it and none
   supports it. Rewording is fine. Fields, links and footnotes may be added, not changed. Agents never delete.
   Only text a reader can see counts as kept, so agents write plain Markdown: no HTML, hidden comments or folded boxes.
6. **A note is retired only when sources deny all of it** and support none of it. The old text stays, marked retired.
7. **Contradictions are settled on shared evidence.** Both sides face every source that either cites. One side wins only when all of it is
   supported and all of the other is denied. Otherwise it stays open, and readers are given both. A note in an open
   contradiction cannot be merged or split.
8. **Only the gate records decisions.** The program that runs checks writes approvals, retirements and settlements. Agents act, and
   sign links, only as themselves, and never as a person or as the checker. Anything else in a note that claims approval counts for nothing,
   and obvious claims (such as a `reviewed_by` field) are refused.
9. **The system stops itself.** Each run plants faults for the checker to find. If it misses too many, or the run changes too many files, the run is
   undone and the bundle becomes read-only.
10. **Agents cannot change the rules**, the limits, the source list or the checker.

A contradiction is easiest to settle between notes that each make one claim (`type: Claim`). Longer notes mostly stay open.
