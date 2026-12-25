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

for g in json.loads((OUT / "wealth.json").read_text())["groups"]:
    need(abs(sum(g["parts"]) - g["tax"]) < max(3, 0.01 * abs(g["tax"])), f"{g['label']}: tax parts do not sum to all federal taxes")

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
be = json.loads((OUT / "benefits.json").read_text())
collect(json.loads((OUT / "treasury.json").read_text())["periods"][0]["agency"])
for line, key in be["index"].items():
    need(line in paths, f"{key}: no budget line named {line}")
for key, p in be["programs"].items():
    need(p["count"] > 10 ** 5, f"{key}: count is implausibly small")
    for x in p["breakdowns"]:
        # A breakdown with its own source or date counts something slightly different, so only the rest must add up.
        n = sum(r[1] for r in x["rows"])
        need(x.get("source") or abs(n / p["count"] - 1) < (0.02 if p.get("rounded") else 0.001), f"{key}: {x['title']} adds up to {n:,}, not {p['count']:,}")
        if not x.get("source") and p.get("average") and all(len(r) > 2 for r in x["rows"]):
            avg = sum(r[1] * r[2] for r in x["rows"]) / n
            need(abs(avg / p["average"]["amount"] - 1) < 0.02, f"{key}: {x['title']} averages {avg:,.0f}, not {p['average']['amount']:,}")
    if p.get("trend"):
        t = [r[1] for r in p["trend"]["rows"]]
        need(all(0.3 < b_ / a < 3 for a, b_ in zip(t, t[1:])) and 0.8 < t[-1] / p["count"] < 1.25, f"{key}: trend does not lead to the count")
rc = json.loads((OUT / "recipients.json").read_text())
need(len(rc["rows"]) > 300, "too few recipient profiles")
for r in rc["rows"]:
    d = json.loads((OUT / "recipients" / f"{r['id']}.json").read_text())
    c, now = d.get("competition"), d["years"][-1]
    need(now[0] == d["fiscalYear"] and now[1] == d["amount"], f"{d['name']}: this year does not match the total")
    need(len({a["key"] for a in d["awards"]}) == len(d["awards"]), f"{d['name']}: duplicate awards")
    if c:
        # A filter that USAspending ignored would answer for the whole government, far above the recipient's own total.
        need(abs(c["total"] - d["contracts"]) <= max(1e5, 0.01 * abs(d["contracts"])), f"{d['name']}: contract totals differ, {c['total']:,} and {d['contracts']:,}")
        for part in (c["yes"] + c["no"], sum(d["pricing"].values())):
            need(part <= c["total"] + max(1e5, 0.01 * abs(c["total"])), f"{d['name']}: parts exceed the contract total")
profile = {r["id"]: r for r in rc["rows"]}
records = [p[1] for c in json.loads((ROOT / "curated/companies.json").read_text())["companies"].values() for p in c["parents"]]
need(len(records) == len(set(records)), "a parent record belongs to two companies")
need(len(rc.get("companies", [])) > 30, "too few company pages")
for c in rc["companies"]:
    d = json.loads((OUT / "companies" / f"{c['id']}.json").read_text())
    n, total = sum(r[2] for r in d["registrations"]), d["competition"]["total"]
    need(d["amount"] == c["amount"] and abs(n - d["amount"]) <= max(1e6, 0.005 * abs(d["amount"])), f"{d['name']}: registrations add up to {n:,}, not {d['amount']:,}")
    need(abs(total - d["contracts"]) <= max(1e6, 0.01 * abs(d["contracts"])), f"{d['name']}: contract totals differ, {total:,} and {d['contracts']:,}")
    for part in (d["competition"]["yes"] + d["competition"]["no"], sum(d["pricing"].values())):
        need(part <= total + max(1e6, 0.01 * abs(total)), f"{d['name']}: parts exceed the contract total")
    for rid, name, v in d["registrations"]:
        r = profile.get(rid)
        # The same registration counted from both sides. A gap means part of it sits under a parent record we do not list.
        if r and r.get("company") == c["id"] and abs(v - r["amount"]) > max(5e6, 0.02 * abs(r["amount"])):
            print(f"  note: {name} is {v:,} inside {d['name']} but {r['amount']:,} on its own")
        need(not r or r.get("company") != c["id"] or v <= r["amount"] + max(5e7, 0.05 * abs(r["amount"])), f"{d['name']}: more money for {name} than the registration has")
print(f"{len(be['programs'])} benefits, {len(rc['rows'])} recipients, {len(rc['companies'])} companies checked")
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
st = json.loads((OUT / "states.json").read_text())
shapes = json.loads((OUT / "states-map.json").read_text())
who = json.loads((ROOT / "curated/state-who-pays.json").read_text())["states"]
need(len(st["states"]) == len(shapes) == len(who) == 50, "not 50 states")
for r in st["states"]:
    d = json.loads((OUT / "states" / f"{r['code']}.json").read_text())
    for k in ("spending", "revenue", "taxes"):
        walk(d[k], f"{r['code']}:{k}")
        need(abs(d[k]["amount"] - r[k]) < 1000, f"{r['code']}: {k} differs from the map")
    need(abs(r["taxes"] - r["taxTotalPublished"]) <= 0.001 * r["taxes"], f"{r['code']}: taxes differ from the published total")
    w = who[r["code"]]
    for i, t_ in enumerate(w["total"]):
        need(abs(sum(w[k][i] for k in ("sales", "property", "income", "other")) - t_) < 0.25, f"{r['code']}: tax parts do not sum")
ca = json.loads((OUT / "states/ca/budget.json").read_text())
walk(ca["tree"], "california")
depts = [d for a in ca["tree"]["children"] for d in a.get("children", []) if d.get("org")]
need(len(depts) > 150, "too few California departments")
for d in depts:
    need(d["amount"] < 1e9 or d["prior"] > 0, f"{d['name']}: no prior-year amount")
    need((OUT / "states/ca/dept" / f"{d['org']}.json").exists(), f"missing California department {d['org']}")
ftb = json.loads((ROOT / "curated/california-tax.json").read_text())["incomeTax"]
need(abs(sum(g["tax"] for g in ftb["groups"]) / ftb["totalTax"] - 1) < 0.001, "California income tax groups do not sum")
cb = json.loads((OUT / "states/ca/bills.json").read_text())
need(len({r["id"] for r in cb["bills"]}) == len(cb["bills"]) > 0, "duplicate or missing California bills")
rosters, n = {}, 0
for r in cb["bills"]:
    d = json.loads((OUT / "states/ca/bills" / f"{r['id']}.json").read_text())
    y = d["congress"]
    people = rosters.setdefault(y, json.loads((OUT / f"states/ca/roster-{y}.json").read_text()))
    need(r["stage"] not in ("president", "law", "vetoed") or {"house", "senate"} <= {s["step"] for s in d["steps"]}, f"{r['number']}: {r['stage']} without passing both houses")
    for v in d["votes"]:
        n += 1
        c = v["cast"]
        need((len(c["Y"]), len(c["N"])) == (v["yes"], v["no"]), f"{v['id']}: member votes do not match the total")
        need(sum(map(len, c.values())) <= (80 if v["chamber"] == "Assembly" else 40), f"{v['id']}: too many members")
        need(max(map(max, (x for x in c.values() if x)), default=0) < len(people), f"{v['id']}: unknown member")
print(f"50 states; California: {len(depts)} departments, {len(cb['bills'])} bills, {n} floor votes checked")
if bad:
    sys.exit("FAILED\n" + "\n".join(bad))
print("all data checks passed")
