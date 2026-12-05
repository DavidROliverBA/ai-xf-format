# Frontmatter that ends in a block string

Fixtures for SPEC Appendix D.1 (v0.6.2): the frontmatter text includes the line break before the closing
`---`. Before v0.6.2 the two canonicalisers cut it off and then disagreed: for `clip.md` the Python one read
`"one\ntwo"` and the TypeScript one `"one\ntwo\n"`.

`in/` holds the sources and `expected/` the canonical files. `../../run.sh` canonicalises `in/` with both
implementations and compares each result with `expected/`. These files are not part of E13's counted corpus.
