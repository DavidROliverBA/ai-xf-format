---
type: Process
id: pressing-protocol
title: Pressing protocol
description: How we mill, stack and press on a pressing day.
x-cider-duration-days: 1
x-cider-temp-c: 10
x-cider-checklist:
  - wash fruit
  - scratt to pulp
  - stack cheeses
  - press 90 min
  - record juice SG
  - clean cloths
generated:
  by: "human:joss-harkaway"
  at: "2026-10-20T10:00:00Z"
verified:
  - by: "human:tamsin-ferreby"
    at: "2025-09-14T00:00:00Z"
  - by: "process:ci-linter"
    at: "2025-09-14T00:05:00Z"
  - by: "human:tamsin-ferreby"
    at: "2026-10-21T00:00:00Z"
sources:
  - id: press-manual
    resource: "https://example.org/files/press-manual.pdf"
links:
  - rel: supersedes
    to: pressing-protocol-v1
  - rel: relates-to
    to: joss-harkaway
  - rel: depends-on
    to: apple-scratter
---

# Pressing protocol

Supersedes [Pressing protocol (2022 version)](/processes/pressing-protocol-v1.md) and adds the juice SG record. Run by [Joss Harkaway](/people/joss-harkaway.md) using [Rack-and-cloth press](/equipment/rack-and-cloth-press.md). Updated to use the new scratter, [Apple scratter](/equipment/apple-scratter.md).
