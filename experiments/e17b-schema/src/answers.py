#!/usr/bin/env python3
"""H6's reference answers, from the files alone: the reference canonicaliser's parser and the reference
validator's resolver, no loader code.   uv run --with pyyaml python3 answers.py <corpus> <out.json>"""
import importlib.util, json, sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
T = Path(__file__).resolve().parents[3] / "tools"
def mod(n, f):
    s = importlib.util.spec_from_file_location(n, T / f); m = importlib.util.module_from_spec(s); sys.modules[n] = m; s.loader.exec_module(m); return m
canon, val = mod("canon", "ai-xf-canon.py"), mod("val", "ai-xf-validate.py")
root = Path(sys.argv[1]); fed, _, reports = val.load_federation(root / "federation.ai-xf.yaml")
C = {}; out = {}
def when(s):
    if not isinstance(s, str): return None
    if len(s) == 10: s += "T00:00:00Z"
    try: d = datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError: return None
    return d if d.tzinfo else None
for r in reports:
    b, ns = Path(r["root"]), r["namespace"]; ids = val.scan_bundle_ids(b); al = val.scan_bundle_aliases(b); paths = {p.resolve(): i for i, p in ids.items()}
    for i, p in ids.items():
        fm, _ = canon.parse(p.read_text(encoding="utf-8")); links = []
        for l in fm.get("links") or []:
            if "withheld" in l: continue
            x = val.resolve_ref(l["to"], ns, p, b, ids, paths, al, fed); links.append((l, x["target"]))
        sb = fm.get("superseded_by"); sb = val.resolve_ref(sb, ns, p, b, ids, paths, al, fed)["target"] if sb else None
        C[f"{ns}/{i}"] = (fm, links, sb, ns)
R = [(a, l["rel"], t, l) for a, (_, ls, _, _) in C.items() for l, t in ls if t in C]
out["1"] = [a for a, (f, *_ ) in C.items() if any(str(s.get("resource", "")).startswith("https://internal.example.com/") for s in f.get("sources") or [])]
out["2"] = [a for a, (f, *_ ) in C.items() if (w := when(f.get("stale_after"))) and w < datetime(2026, 12, 31, tzinfo=timezone.utc)]
def human(f):
    # SPEC §7.1 as of v0.6.1: with no `generated` every event is current; with one, only events at or after a valid `generated.at`.
    gen = f.get("generated"); g = when(gen.get("at")) if isinstance(gen, dict) else None; v = f.get("verified") or []; v = [v] if isinstance(v, dict) else v
    return any(isinstance(e, dict) and str(e.get("by", "")).startswith("human:") and when(e.get("at")) and (gen is None or (g and when(e["at"]) >= g)) for e in v)
out["3"] = [a for a, (f, *_ ) in C.items() if human(f)]
out["4"] = [f"{a} {t}" for a, r, t, l in R if r == "contradicts" and l.get("state", "open") == "open"]
out["5"] = [a for a, r, t, _ in R if r == "depends-on" and t == "example-payments/orders-table"]
N = defaultdict(set)
for a, _, t, _ in R: N[a].add(t); N[t].add(a)
def near(s, k):
    seen = {s}; edge = {s}
    for _ in range(k): edge = {y for x in edge for y in N[x]} - seen; seen |= edge
    return seen - {s}
out["6"], out["7"] = (list(near("psychology/action-bias", k)) for k in (2, 3))
out["8"] = [f"{a} {r} {t}" for a, r, t, _ in R if a.split("/")[0] != t.split("/")[0]]
def succ(a):
    f, ls, sb, _ = C[a]; e = {t for l, t in ls if l["rel"] in ("superseded-by", "merged-into") and t}
    return sb or (next(iter(e)) if len(e) == 1 else None)
for a, (f, *_ ) in C.items():
    if f.get("status") == "deprecated":
        x, seen = succ(a), {a}
        while x and x in C and C[x][0].get("status") == "deprecated" and x not in seen: seen.add(x); x = succ(x)
        out.setdefault("9", []).append(f"{a} {x or 'none'}")
out["10"] = [a for a, (f, *_ ) in C.items() if (f.get("sharepoint") or {}).get("pending_changes", 0) > 0]
out["11"] = [f"{k} {v}" for k, v in Counter(f["conceptType"] for f, _, _, ns in C.values() if ns == "psychology" and "conceptType" in f).items()]
w = Counter()
for a, (f, _, _, ns) in C.items(): w[ns] += sum(l.get("withheld", 0) for l in f.get("links") or [])
out["12"] = [f"{k} {v}" for k, v in w.items() if v]
Path(sys.argv[2]).write_text(json.dumps({k: sorted(set(v), key=lambda s: s.encode()) for k, v in out.items()}, indent=1) + "\n")
