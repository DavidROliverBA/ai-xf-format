#!/usr/bin/env python3
"""H1: compare an exported tree with the original, using the reference canonicaliser only.
   uv run --with pyyaml python3 compare.py <original> <export>"""
import importlib.util, sys
from pathlib import Path
spec = importlib.util.spec_from_file_location("canon", Path(__file__).resolve().parents[3] / "tools" / "ai-xf-canon.py")
canon = importlib.util.module_from_spec(spec); spec.loader.exec_module(canon)
a, b = Path(sys.argv[1]), Path(sys.argv[2])
files = lambda r: {str(p.relative_to(r)): p.read_bytes() for p in r.rglob("*") if p.is_file() and "/.git/" not in str(p) and "__pycache__" not in str(p) and p.name != ".DS_Store"}
fa, fb = files(a), files(b); same = other = 0; bad = []; concepts = 0
for p, raw in fa.items():
    is_c = False
    if p.endswith(".md") and Path(p).name not in ("index.md", "log.md"):
        try: is_c = bool(canon.parse(raw.decode("utf-8"))[0].get("type"))
        except Exception: pass
    concepts += is_c
    if p not in fb: bad.append(f"missing {p}")
    elif is_c:
        if canon.canonical(raw.decode("utf-8")).encode() == fb[p]: same += 1
        else: bad.append(f"changed {p}")
    elif raw == fb[p]: other += 1
    else: bad.append(f"changed file {p}")
bad += [f"extra {p}" for p in fb if p not in fa]
print(f"concepts {same}/{concepts} identical, other files {other}/{len(fa) - concepts} identical"); [print("  ", x) for x in bad[:20]]
sys.exit(bool(bad))
