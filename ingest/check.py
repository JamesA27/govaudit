"""Sanity checks on everything the site displays. Run before publishing data."""
import json, sys
from common import OUT, ROOT

bad = []


def need(ok, msg):
    if not ok:
        bad.append(msg)


def walk(n, at=""):
    at = f"{at}/{n['name']}"
    if n.get("children"):
        need(abs(sum(c["amount"] for c in n["children"]) - n["amount"]) < 100, f"{at}: children do not sum")
        need(len({c["id"] for c in n["children"]}) == len(n["children"]), f"{at}: duplicate ids")
        for c in n["children"]:
            walk(c, at)


for p in json.loads((OUT / "treasury.json").read_text())["periods"]:
    for k in ("purpose", "agency", "revenue"):
        walk(p[k], f"{p['asOf']}:{k}")
    need(abs(p["purpose"]["amount"] - p["agency"]["amount"]) < 1000, f"{p['asOf']}: purpose and agency totals differ")
    if p["label"] == "Full year":
        for f in p["purpose"]["children"]:
            gap = sum(abs(c["amount"]) for c in f["children"] if c.get("residual"))
            size = sum(abs(c["amount"]) for c in f["children"])
            # Energy: about $10B is clean-energy credits that Treasury reports only inside "IRS > Other".
            need(gap <= (0.55 if f["name"] == "Energy" else 0.4) * size, f"{f['name']}: {gap / size:.0%} is not itemized; the crosswalk needs work")

t = json.loads((ROOT / "curated/tax-distribution.json").read_text())
o = t["ota"]
for g in o["groups"]:
    need(abs(g["tax"] / g["income"] * 100 - g["rate"]) < 0.11, f"{g['label']}: rate does not equal tax / income")
    need(abs(sum(g["parts"]) - g["rate"]) < 0.25, f"{g['label']}: parts do not sum to rate")
# The printed total also counts families with negative income, so shares are checked instead of the sum.
for part, whole in (("incomeShare", "income"), ("taxShare", "tax")):
    for g in o["groups"]:
        need(abs(g[whole] / o["total"][whole] * 100 - g[part]) < 0.11, f"{g['label']}: {part} does not match")
need(abs(sum(t["top400"]["parts"]) - t["top400"]["rate"]) < 0.25, "top 400 parts do not sum")

ev = json.loads((OUT / "evidence.json").read_text())
paths = set()


def collect(n):
    paths.add(n["path"])
    for c in n.get("children", []):
        collect(c)


collect(json.loads((OUT / "treasury.json").read_text())["periods"][0]["purpose"])
for path, s in ev["index"].items():
    need((OUT / "evidence" / f"{s}.json").exists(), f"missing evidence file for {path}")
need(len(set(ev["index"].values())) == len(ev["index"]), "two lines share one evidence file")
print(f"evidence reachable from the purpose view: {sum(p in paths for p in ev['index'])} of {len(ev['index'])}")
b = json.loads((OUT / "bills.json").read_text())
need(len({r["id"] for r in b["bills"]}) == len(b["bills"]), "duplicate bills")
need(len(b["bills"]) > 100 or b["filed"] < 5000, "suspiciously few bills")
used = set()
for r in b["bills"]:
    d = json.loads((OUT / "bills" / f"{r['id']}.json").read_text())
    names = {s["step"] for s in d["steps"]}
    need(r["stage"] not in ("president", "law") or {"house", "senate"} <= names, f"{r['number']}: {r['stage']} without passing both chambers")
    used |= {(v["id"], v["yes"], v["no"], v["chamber"]) for v in d["votes"]}
for vid, yes, no, chamber in used:
    v = json.loads((OUT / "votes" / f"{vid}.json").read_text())
    pos = [m[3] for m in v["members"]]
    need((pos.count("Yes"), pos.count("No")) == (yes, no), f"{vid}: member votes do not match the total")
    need((300 if chamber == "House" else 80) < len(pos) <= (435 if chamber == "House" else 100), f"{vid}: {len(pos)} members")
print(f"{len(b['bills'])} bills, {len(used)} roll calls checked")
if bad:
    sys.exit("FAILED\n" + "\n".join(bad))
print("all data checks passed")
