---
type: Inspection
id: insp-2026-03-tanners
title: "Tanner's Lock one-year inspection"
description: One-year check; leakage within limit.
generated:
  by: "human:ines"
  at: "2026-03-02T14:00:00Z"
verified:
  - by: "human:tobias"
    at: "2026-03-04T09:00:00Z"
sources:
  - id: survey-2026
    resource: "https://example.org/harrowmere/survey-2026-lock1.pdf"
x-canal-inspected_at: "2026-03-02T09:00:00Z"
x-canal-leakage_lps: "0.4"
x-canal-findings: 0
x-canal-passed: true
x-canal-defects: []
x-canal-scores: [9, 9, 8]
links:
  - rel: inspects
    to: tanners-lock
  - rel: contradicts
    to: tanners-lock-leaks
    note: Olu measures 1.2 l/s at the lower gates in April; this inspection says 0.4.
    state: open
    by: "human:olu"
    at: "2026-04-02T10:00:00Z"
---

# Tanner's Lock one-year inspection

One-year check; leakage within limit.

Source: survey-2026.[^survey-2026]

## Links

- inspects: [Tanner's Lock](/structures/tanners-lock.md)
- contradicts: [Tanner's Lock gate leakage log](/inspections/tanners-lock-leaks.md) (Olu measures 1.2 l/s at the lower gates in April; this inspection says 0.4.)

[^survey-2026]: survey-2026
