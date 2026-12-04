# Ambiguities and choices

1. §5 "both" for a list: overflow holds the whole original value (the full list, or the bare value); column holds the normalised list.
2. §5 "native" for a whole float in integer/number (5.0, 1e3): native; column holds the whole number as an integer (5, 1000).
3. §5 "empty" vs required: `""` in a non-list string field is native, but also counts as missing for `required`, so it warns (required-empty-string).
4. §5 "A reader warns when a non-empty value does not conform": empty values that go to overflow (null, [], {}, "" in non-string) do not warn.
5. §2 datetime: "real time" read as also applying to the offset (HH 00-23, MM 00-59); leap second :60 and hour 24 are nonconforming.
6. §5 datetime "cut to the microsecond": fraction truncated to 6 digits, trailing zeros dropped, dot dropped if empty; a nonzero offset or any fraction (even .000) is "both".
7. §5 bare value in a list field with a value outside `values` or wrong type: type failure warns; bare conforming does not warn.
8. §5 map: a map whose declared fields all miss still conforms (non-empty); undeclared keys go to overflow under the same map without warning; null/empty subfield values go to overflow without warning.
9. §2 map-in-map: the inner declaration is read as undeclared, so its key (and the whole inner value) goes to overflow, no warning.
10. §2 unknown type: field treated as undeclared (overflow, no warning). Also an unknown-type type-level field hides a shared declaration of the same name (read as undeclared).
11. §2 `required` on map subfields is not checked (only top-level fields).
12. §1.4 standard-key declarations: ignored with a warning; the key itself is not put in columns or overflow (no case exercises it).
13. D.3 key order in overflow: only top-level listed keys and byte order are applied; nested listed-key tables are not applied since overflow nested mappings here are all "any other mapping" except possible standard keys (not exercised).
14. D.5 quoting applies to keys too: key `on` is double-quoted because it is a keyword (rule 4).
15. D.5 a string matching the date/timestamp pattern is plain even when it came from the quoted YAML (no quoting information is kept); `"1.10"` etc. are quoted because they start with a digit.
16. D.5 NUL is written `\u0000` (outside printable set).
17. YAML core schema: ints `0o17`/`0x1F`/leading zeros (010 = 10) decimal; `1e3`, `.5`, `5.` are floats; I took `+5` and `+.inf` as core-schema forms.
18. §2 integer/number: `number` whole value beyond 2^53-1 (1e21) is nonconforming; columns for floats are emitted as JSON numbers (1e-07 equals 1e-7 as JSON).
19. §4 shared vs type: type-level declaration wins (as §2 says); duplicate names inside one list: first wins.
