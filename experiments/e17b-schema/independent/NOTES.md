# NOTES (Ruby 2.6.10, stdlib only: psych, json). Source: reader.rb, run via run.sh

YAML: Psych (YAML 1.1 parser) is used only for its AST. Plain scalars are resolved by my own YAML 1.2 core-schema
rules (010 = 10, 0x1F = 31, yes/on = strings, timestamps = strings); quoted, block and tagged-!!str scalars are strings.
libyaml rejects ':' inside a plain scalar in flow context (list-datetimes); on a syntax error I re-parse after quoting
such tokens (they are always strings in the core schema).

Decisions where the documents were ambiguous or silent:
1. Empty "" in a list field (list-bare-empty): empty, so overflow, no warning. But an item "" inside a list
   (list-empty-item) conforms as a string: native, column [""]. The text only speaks of the "value" of a field.
2. required + "" in a non-list string field (required-empty-string): column native "" but warning true, since §2 says
   an empty value counts as missing and §5 lists "" as empty.
3. A null/empty value for a non-required field does not warn (str-null, dec-scale-null, key-null, map-null-value).
4. A list with any bad item (list-mixed, list-null-item, list-nested): whole original list to overflow, column empty,
   warning true. No partial columns.
5. Whole floats (5.0, 1e3) in integer/number fields: native, column holds the integer (5, 1000). I judged the column
   gives back the same value because D.5 writes 5.0 as 5.
6. Numbers: non-finite (.inf, .nan) and whole values beyond +-(2^53-1) (num-huge-whole 1e21) are non-conforming for
   number; overflow written per D.5 (.inf, .nan, 1000000000000000000000).
7. Decimal: always "both"; column is the string as written ("12.50", not normalised); overflow holds the original quoted
   string. Unquoted 12.5 is a float, so not a string: overflow only, warning (dec-unquoted, dec-scale-not-conforming).
8. Units: warning when digits after the point > scale, independent of whether units exist. A value within scale digits
   but beyond +-(2^63-1) (dec-scale-too-large) has no units and no warning (the text lists no such warning). "-0.00"
   gives units "0". A bare value in a decimal list field gives a one-item list of units.
9. scale validity: accepted only if a whole number 0..18 (a JSON 2.0 would be accepted as 2; no case has it);
   2.5, "2", -1, 19 are read as absent (no units, no warning). scale on integer is ignored (int-with-scale).
10. Datetime offsets: also checked as hours 00-23, minutes 00-59 (the text only gives this for the time part).
    Years 0001-9999 required for datetime as for date. Fraction needs at least one digit. Fraction cut (not rounded)
    to 6 digits, then trailing zeros removed; an all-zero fraction leaves no fraction (dt-fraction-all-zero),
    still "both" because the input had a fraction. +00:00 is "both" (dt-zero-offset).
11. Canonical writing of strings: D.5 says a date/timestamp-shaped string is plain by shape alone, so non-real dates
    (date-not-real, 0000-01-01) and a leap second are written plain; "2026-09-21T08:00:00" (no offset) is quoted
    because it matches neither shape. Map key "on" is written quoted (rule 4 reserved words).
12. Map type: `list` on a map field is ignored. A declared field of type map inside a map is read as undeclared
    (map-in-map), so its key goes to the overflow under the map. Sub-fields with '.' in their name or unknown type are
    ignored. `required` on sub-fields is applied when the map is present (no case tests this). An empty map value
    {} or scalar for a map field: whole original to overflow; scalar warns, {} does not.
13. A declaration reusing a standard key (type, id, title, ...) or containing '.' in name is ignored; for standard
    keys the reader warns (principle 4). No case exercises this. The key is then treated as undeclared.
14. Field with an unknown type (unknown-type) is undeclared: overflow, no warning, and `required` is ignored.
15. `key` and `origin` change nothing (origin-ignored, origin-is-not-the-key: the value is looked up by `name`).
16. Merge of shared and type fields: by name, the type's declaration wins (type-beats-shared).
17. `values` is checked per list item and only for string fields; a bare value is checked too.
18. Key ordering inside overflow: top-level listed keys in D.3, then byte order; nested listed-key tables are applied
    by the parent key's name (links, sources, ...), though no case needs them.
19. A float column such as 1e-7 is printed by Ruby's JSON as 1.0e-07 (same JSON number).
