#!/usr/bin/env python3
"""Write cases.json (expected) and cases-input.json (what implementers get) for E17b H4.

The outcomes below are written by hand from PROPOSED-SCHEMA.md. The only thing computed is the
overflow's canonical text, using tools/ai-xf-canon.py.  Run: uv run --with pyyaml python3 make_cases.py
"""
import importlib.util
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("canon", HERE.parents[1] / "tools" / "ai-xf-canon.py")
canon = importlib.util.module_from_spec(spec)
spec.loader.exec_module(canon)

SAME = "same"   # the whole input is in the overflow
OK, WARN = False, True
cases = []


def text(fm: dict) -> str:
    return canon.serialise(fm, "").removeprefix("---\n").removesuffix("---\n")


def case(cid, field, yaml, columns, overflow, warning, units=None, **extra):
    """`yaml` is given here without its last newline; the case holds it with one (INTERFACE.md)."""
    fields = field if isinstance(field, list) else [{"name": "f", **field}]
    yaml = yaml + "\n"
    data = canon.parse(f"---\n{yaml}---\n")[0]
    over = data if overflow == SAME else overflow
    cases.append({"id": cid, "fields": fields, **extra, "yaml": yaml,
                  "expected": {"columns": columns, "overflow": text(over) if over else None,
                               "units": units or {}, "warning": warning}})


def t(name, **kw):
    return {"type": name, **kw}


S, I, N, B, D, DT, DEC = (t(x) for x in ("string", "integer", "number", "boolean", "date", "datetime", "decimal"))
L = t("string", list=True)

case("str-plain", S, "f: hello", {"f": "hello"}, None, OK)
case("str-empty", S, 'f: ""', {"f": ""}, None, OK)
case("str-null", S, "f: null", {}, SAME, OK)
case("str-empty-map", S, "f: {}", {}, SAME, OK)
case("str-number", S, "f: 5", {}, SAME, WARN)
case("str-bool", S, "f: true", {}, SAME, WARN)
case("str-yes", S, "f: yes", {"f": "yes"}, None, OK)
case("str-unquoted-date", S, "f: 2026-09-21", {"f": "2026-09-21"}, None, OK)
case("str-leading-zeros", S, 'f: "007"', {"f": "007"}, None, OK)
case("str-nul", S, r'f: "a\0b"', {}, SAME, WARN)
case("str-lines", S, "f: |\n  one\n  two", {"f": "one\ntwo\n"}, None, OK)
case("str-lines-strip", S, "f: |-\n  one\n  two", {"f": "one\ntwo"}, None, OK)
case("str-lines-keep", S, "f: |+\n  one\n", {"f": "one\n\n"}, None, OK)
case("str-in-list", S, "f: [hello]", {}, SAME, WARN)
case("str-values-in", t("string", values=["cloud", "on-site"]), "f: cloud", {"f": "cloud"}, None, OK)
case("str-values-out", t("string", values=["cloud", "on-site"]), "f: moon", {"f": "moon"}, None, WARN)

case("int-plain", I, "f: 5", {"f": 5}, None, OK)
case("int-whole-float", I, "f: 5.0", {"f": 5}, None, OK)
case("int-exponent", I, "f: 1e3", {"f": 1000}, None, OK)
case("int-leading-zero", I, "f: 010", {"f": 10}, None, OK)
case("int-hex", I, "f: 0x1F", {"f": 31}, None, OK)
case("int-fraction", I, "f: 5.5", {}, SAME, WARN)
case("int-quoted", I, 'f: "5"', {}, SAME, WARN)
case("int-bool", I, "f: true", {}, SAME, WARN)
case("int-empty-string", I, 'f: ""', {}, SAME, OK)
case("int-largest", I, "f: 9007199254740991", {"f": 9007199254740991}, None, OK)
case("int-too-large", I, "f: 9007199254740992", {}, SAME, WARN)

case("num-fraction", N, "f: 0.5", {"f": 0.5}, None, OK)
case("num-whole", N, "f: 5", {"f": 5}, None, OK)
case("num-small", N, "f: 1e-7", {"f": 1e-07}, None, OK)
case("num-infinity", N, "f: .inf", {}, SAME, WARN)
case("num-nan", N, "f: .nan", {}, SAME, WARN)
case("num-huge-whole", N, "f: 1e21", {}, SAME, WARN)
case("num-quoted", N, 'f: "0.5"', {}, SAME, WARN)

case("bool-true", B, "f: true", {"f": True}, None, OK)
case("bool-capital", B, "f: False", {"f": False}, None, OK)
case("bool-yes", B, "f: yes", {}, SAME, WARN)
case("bool-one", B, "f: 1", {}, SAME, WARN)

case("dec-money", DEC, 'f: "12.50"', {"f": "12.50"}, SAME, OK)
case("dec-negative", DEC, 'f: "-0.10"', {"f": "-0.10"}, SAME, OK)
case("dec-unquoted", DEC, "f: 12.5", {}, SAME, WARN)
case("dec-comma", DEC, 'f: "1,250"', {}, SAME, WARN)
case("dec-exponent", DEC, 'f: "1e3"', {}, SAME, WARN)
case("dec-no-leading-digit", DEC, 'f: ".5"', {}, SAME, WARN)

# E17b: `scale` and units (PROPOSED-SCHEMA §2, §5). Units are strings of digits.
D2, D0 = t("decimal", scale=2), t("decimal", scale=0)
case("dec-scale", D2, 'f: "12.50"', {"f": "12.50"}, SAME, OK, {"f": "1250"})
case("dec-scale-short", D2, 'f: "12.5"', {"f": "12.5"}, SAME, OK, {"f": "1250"})
case("dec-scale-whole", D2, 'f: "12"', {"f": "12"}, SAME, OK, {"f": "1200"})
case("dec-scale-negative", D2, 'f: "-0.10"', {"f": "-0.10"}, SAME, OK, {"f": "-10"})
case("dec-scale-zero-amount", D2, 'f: "0.00"', {"f": "0.00"}, SAME, OK, {"f": "0"})
case("dec-scale-negative-zero", D2, 'f: "-0.00"', {"f": "-0.00"}, SAME, OK, {"f": "0"})
case("dec-scale-leading-zeros", D2, 'f: "007.10"', {"f": "007.10"}, SAME, OK, {"f": "710"})
case("dec-scale-too-many-digits", D2, 'f: "12.345"', {"f": "12.345"}, SAME, WARN)
case("dec-scale-trailing-zero-too-many", D2, 'f: "12.500"', {"f": "12.500"}, SAME, WARN)
case("dec-scale-0", D0, 'f: "12"', {"f": "12"}, SAME, OK, {"f": "12"})
case("dec-scale-0-fraction", D0, 'f: "12.0"', {"f": "12.0"}, SAME, WARN)
case("dec-scale-18", t("decimal", scale=18), 'f: "0.000000000000000001"', {"f": "0.000000000000000001"}, SAME, OK, {"f": "1"})
case("dec-scale-largest", D2, 'f: "92233720368547758.07"', {"f": "92233720368547758.07"}, SAME, OK, {"f": "9223372036854775807"})
case("dec-scale-too-large", D2, 'f: "92233720368547758.08"', {"f": "92233720368547758.08"}, SAME, OK)
case("dec-scale-smallest", D2, 'f: "-92233720368547758.07"', {"f": "-92233720368547758.07"}, SAME, OK, {"f": "-9223372036854775807"})
case("dec-scale-absent", DEC, 'f: "12.50"', {"f": "12.50"}, SAME, OK)
case("dec-scale-19", t("decimal", scale=19), 'f: "12.50"', {"f": "12.50"}, SAME, OK)
case("dec-scale-minus-1", t("decimal", scale=-1), 'f: "12.50"', {"f": "12.50"}, SAME, OK)
case("dec-scale-fraction", t("decimal", scale=2.5), 'f: "12.50"', {"f": "12.50"}, SAME, OK)
case("dec-scale-string", t("decimal", scale="2"), 'f: "12.50"', {"f": "12.50"}, SAME, OK)
case("dec-scale-not-conforming", D2, "f: 12.5", {}, SAME, WARN)
case("dec-scale-null", D2, "f: null", {}, SAME, OK)
case("int-with-scale", t("integer", scale=2), "f: 5", {"f": 5}, None, OK)
case("list-decimals-scale", t("decimal", list=True, scale=2), 'f: ["1.10", "2"]', {"f": ["1.10", "2"]}, SAME, OK, {"f": ["110", "200"]})
case("list-decimals-scale-one-over", t("decimal", list=True, scale=2), 'f: ["1.10", "2.005"]', {"f": ["1.10", "2.005"]}, SAME, WARN)
case("list-decimals-scale-bare", t("decimal", list=True, scale=2), 'f: "1.10"', {"f": ["1.10"]}, SAME, OK, {"f": ["110"]})
case("map-decimal-scale", t("map", fields=[{"name": "amount", "type": "decimal", "scale": 2}, {"name": "on", "type": "date"}]),
     'f: {amount: "12.50", on: 2026-09-21}', {"f.amount": "12.50", "f.on": "2026-09-21"}, {"f": {"amount": "12.50"}}, OK, {"f.amount": "1250"})

# E17b: `key` and `origin` change no outcome and no warning (PROPOSED-SCHEMA §2).
case("key-plain", t("string", key=True), "f: a", {"f": "a"}, None, OK)
case("key-missing", t("string", key=True), "g: b", {}, SAME, OK)
case("key-null", t("string", key=True), "f: null", {}, SAME, OK)
case("key-and-required-missing", t("string", key=True, required=True), "g: b", {}, SAME, WARN)
case("key-wrong-type", t("integer", key=True), 'f: "5"', {}, SAME, WARN)
case("origin-ignored", t("integer", origin="tier_no"), "f: 5", {"f": 5}, None, OK)
case("origin-is-not-the-key", t("integer", origin="g"), "g: 5", {}, SAME, OK)

case("date-plain", D, "f: 2026-09-21", {"f": "2026-09-21"}, None, OK)
case("date-quoted", D, 'f: "2026-09-21"', {"f": "2026-09-21"}, None, OK)
case("date-leap", D, "f: 2024-02-29", {"f": "2024-02-29"}, None, OK)
case("date-not-real", D, "f: 2023-02-29", {}, SAME, WARN)
case("date-short", D, 'f: "2026-9-1"', {}, SAME, WARN)
case("date-year-zero", D, "f: 0000-01-01", {}, SAME, WARN)
case("date-with-time", D, "f: 2026-09-21T08:00:00Z", {}, SAME, WARN)

case("dt-utc", DT, "f: 2026-09-21T08:00:00Z", {"f": "2026-09-21T08:00:00Z"}, None, OK)
case("dt-offset", DT, "f: 2026-09-21T08:00:00+01:00", {"f": "2026-09-21T07:00:00Z"}, SAME, OK)
case("dt-offset-new-year", DT, "f: 2026-01-01T00:30:00+01:00", {"f": "2025-12-31T23:30:00Z"}, SAME, OK)
case("dt-zero-offset", DT, "f: 2026-09-21T08:00:00+00:00", {"f": "2026-09-21T08:00:00Z"}, SAME, OK)
case("dt-fraction", DT, "f: 2026-09-21T08:00:00.500Z", {"f": "2026-09-21T08:00:00.5Z"}, SAME, OK)
case("dt-fraction-short", DT, "f: 2026-09-21T08:00:00.5Z", {"f": "2026-09-21T08:00:00.5Z"}, SAME, OK)
case("dt-fraction-inner-zero", DT, "f: 2026-09-21T08:00:00.120Z", {"f": "2026-09-21T08:00:00.12Z"}, SAME, OK)
case("dt-fraction-all-zero", DT, "f: 2026-09-21T08:00:00.000Z", {"f": "2026-09-21T08:00:00Z"}, SAME, OK)
case("dt-fraction-offset", DT, "f: 2026-09-21T08:00:00.25+01:00", {"f": "2026-09-21T07:00:00.25Z"}, SAME, OK)
case("dt-nanoseconds", DT, "f: 2026-09-21T08:00:00.123456789Z", {"f": "2026-09-21T08:00:00.123456Z"}, SAME, OK)
case("dt-no-offset", DT, "f: 2026-09-21T08:00:00", {}, SAME, WARN)
case("dt-date-only", DT, "f: 2026-09-21", {}, SAME, WARN)
case("dt-hour-24", DT, "f: 2026-09-21T24:00:00Z", {}, SAME, WARN)
case("dt-leap-second", DT, "f: 2016-12-31T23:59:60Z", {}, SAME, WARN)
case("dt-space", DT, 'f: "2026-09-21 08:00:00Z"', {}, SAME, WARN)

case("list-plain", L, "f: [a, b, a]", {"f": ["a", "b", "a"]}, None, OK)
case("list-empty", L, "f: []", {}, SAME, OK)
case("list-bare", L, "f: a", {"f": ["a"]}, SAME, OK)
case("list-bare-empty", L, 'f: ""', {}, SAME, OK)
case("list-empty-item", L, 'f: [""]', {"f": [""]}, None, OK)
case("list-mixed", L, "f: [a, 5]", {}, SAME, WARN)
case("list-null-item", L, "f: [a, null]", {}, SAME, WARN)
case("list-nested", L, "f: [[a]]", {}, SAME, WARN)
case("list-values-out", t("string", list=True, values=["a"]), "f: [a, b]", {"f": ["a", "b"]}, None, WARN)
case("list-datetimes", t("datetime", list=True), "f: [2026-09-21T08:00:00Z, 2026-09-21T08:00:00+01:00]",
     {"f": ["2026-09-21T08:00:00Z", "2026-09-21T07:00:00Z"]}, SAME, OK)
case("list-decimals", t("decimal", list=True), 'f: ["1.10", "2.00"]', {"f": ["1.10", "2.00"]}, SAME, OK)

M = t("map", fields=[{"name": "on", "type": "date"}, {"name": "passed", "type": "boolean"}, {"name": "at", "type": "datetime"}])
case("map-declared", M, "f: {on: 2026-09-21, passed: true}", {"f.on": "2026-09-21", "f.passed": True}, None, OK)
case("map-extra-key", M, "f: {on: 2026-09-21, by: jane}", {"f.on": "2026-09-21"}, {"f": {"by": "jane"}}, OK)
case("map-bad-value", M, "f: {on: 2026-09-21, passed: yes}", {"f.on": "2026-09-21"}, {"f": {"passed": "yes"}}, WARN)
case("map-null-value", M, "f: {on: null, passed: true}", {"f.passed": True}, {"f": {"on": None}}, OK)
case("map-offset", M, "f: {at: 2026-09-21T08:00:00+01:00}", {"f.at": "2026-09-21T07:00:00Z"}, SAME, OK)
case("map-none-declared", M, "f: {by: jane}", {}, SAME, OK)
case("map-empty", M, "f: {}", {}, SAME, OK)
case("map-scalar", M, "f: soon", {}, SAME, WARN)
case("map-in-map", t("map", fields=[{"name": "in", "type": "map", "fields": [{"name": "x", "type": "integer"}]}]),
     "f: {in: {x: 1}}", {}, SAME, OK)

case("undeclared", S, "f: a\ng: b", {"f": "a"}, {"g": "b"}, OK)
case("unknown-type", t("money"), "f: 5", {}, SAME, OK)
case("required-missing", t("string", required=True), "g: b", {}, SAME, WARN)
case("required-null", t("string", required=True), "f: null", {}, SAME, WARN)
case("required-empty-string", t("string", required=True), 'f: ""', {"f": ""}, None, WARN)
case("type-beats-shared", S, "f: a", {"f": "a"}, None, OK, shared=[{"name": "f", "type": "integer"}])
case("shared-applies", [], "f: 5", {"f": 5}, None, OK, shared=[{"name": "f", "type": "integer"}])

assert len({c["id"] for c in cases}) == len(cases)
dump = lambda v: json.dumps(v, indent=1, ensure_ascii=False) + "\n"
(HERE / "cases.json").write_text(dump(cases), encoding="utf-8")
(HERE / "cases-input.json").write_text(dump([{k: v for k, v in c.items() if k != "expected"} for c in cases]), encoding="utf-8")
print(len(cases), "cases")
