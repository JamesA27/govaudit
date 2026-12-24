"""California's enacted budget by agency, department and program, from the Department of Finance."""
import datetime, json, re, sys, urllib.error
from concurrent.futures import ThreadPoolExecutor
from common import fetch_json, slug, write

SITE = "https://ebudget.ca.gov"
CLASS = {"G": "General Fund", "S": "Special funds", "B": "Bond funds", "F": "Federal funds"}
AGENCY = {"K thru 12 Education": "K-12 education"}


def paragraphs(s):
    s = re.sub(r"&nbsp;", " ", s or "")
    parts = [re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", p)).replace("&amp;", "&").replace("&rsquo;", "’").replace("&#39;", "’").strip() for p in re.split(r"</p>|</li>|<br\s*/?>", s)]
    return [p for p in parts if p]


def main():
    links = fetch_json(f"{SITE}/api/home/getLink")
    if links and isinstance(links[0], str):  # the service returns JSON cut into strings
        links = json.loads("".join(links))
    year = next(x["budgetYear"] for x in links if x["detail_e"])
    api = f"{SITE}/api/publication/e/{year}/"

    def get(path):
        try:
            return fetch_json(api + path)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            raise
    page = f"{SITE}/publication/e/{year}"
    agencies = get("statistics")
    with ThreadPoolExecutor(8) as pool:
        lists = list(pool.map(lambda a: get(f"statistics/{a['orgCd']}"), agencies))
        depts = [d for ds in lists for d in ds if d["allBudgetYearDols"]]
        progs = dict(zip([d["orgCd"] for d in depts], pool.map(lambda d: get(f"orgProgram/{d['orgCd']}"), depts)))
        story = dict(zip([d["orgCd"] for d in depts], pool.map(lambda d: get(f"orgStoryCntl/{d['orgCd']}"), depts)))
        # Construction money is kept in a table of its own.
        funds = dict(zip([d["orgCd"] for d in depts], pool.map(lambda d: (get(f"rwaCntl/{d['orgCd']}") or [], (get(f"rwaCntl/capOutlay/{d['orgCd']}") or []) if d["capOutlayTotal"] else []), depts)))
    kids, bad = [], []
    for a, ds in zip(agencies, lists):
        aname = AGENCY.get(a["legalTitl"], a["legalTitl"])
        dn = []
        for d in ds:
            if not d["allBudgetYearDols"]:
                continue
            code, total = d["orgCd"], d["allBudgetYearDols"] * 1000
            # A few departments already count construction in the main table.
            main, build = funds[code]
            fits = lambda rows: abs(sum(f["byTotDols"] or 0 for f in rows) * 1000 - total) <= 5000
            fs = main if fits(main) and not fits(main + build) else main + build
            before = sum(f["cyTotDols"] or 0 for f in fs) * 1000
            if not fits(fs):
                bad.append(f"{code} {d['legalTitl']}: funds do not match total")
                before = 0
            lines = [l for l in (progs[code] or {}).get("lines", []) if l["byDols"] or l["cyDols"]]
            pn = [{"id": l["programCode"], "name": l["programTitl"].strip(), "amount": (l["byDols"] or 0) * 1000, "prior": (l["cyDols"] or 0) * 1000} for l in lines]
            rest = total - sum(p["amount"] for p in pn)
            if abs(rest) > 5000:
                pn.append({"id": "infrastructure", "name": "Buildings and infrastructure", "amount": rest, "prior": max(0, before - sum(p["prior"] for p in pn)) if before else 0})
            seen = {}
            for p in pn:  # a few departments list one program code twice
                seen[p["id"]] = seen.get(p["id"], 0) + 1
                if seen[p["id"]] > 1:
                    p["id"] += f"-{seen[p['id']]}"
            pn.sort(key=lambda p: -p["amount"])
            dn.append({"id": code, "name": d["legalTitl"], "amount": total, "prior": before, "org": code, **({"children": pn} if len(pn) > 1 else {})})
            s = story[code] or {}
            byclass, named = {}, {}
            for f in fs:
                k = CLASS.get(f["fundClassCd"], "Fees, trusts and other")
                byclass[k] = byclass.get(k, 0) + (f["byTotDols"] or 0) * 1000
                named[f["fundLglTitl"]] = named.get(f["fundLglTitl"], 0) + (f["byTotDols"] or 0) * 1000
            n4 = s.get("N4") if isinstance(s.get("N4"), dict) else {}
            write(f"states/ca/dept/{code}.json", {
                "code": code, "name": d["legalTitl"], "about": paragraphs(s.get("N1"))[:4], "staff": d["budgetYearPers"], "url": f"{page}/Department/{code}",
                "programs": {k: [p for p in paragraphs(v) if not p.startswith(k)][:3] for k, v in n4.items() if isinstance(v, str)},
                "classes": sorted(([k, v] for k, v in byclass.items() if v), key=lambda x: -x[1]),
                "funds": sorted(([k, v] for k, v in named.items() if v), key=lambda x: -x[1])[:10]})
        dn.sort(key=lambda x: -x["amount"])
        kids.append({"id": slug(aname), "name": aname, "amount": a["allBudgetYearDols"] * 1000, "prior": sum(x["prior"] for x in dn), "children": dn})
    kids.sort(key=lambda x: -x["amount"])
    root = {"name": "All spending", "amount": sum(k["amount"] for k in kids), "prior": sum(k["prior"] for k in kids), "children": kids}

    def walk(n, at=""):
        n["path"] = f"{at} > {n['name']}" if at else n["name"]
        for k in n.get("children", []):
            walk(k, n["path"])
    walk(root)
    flows = get("sankey/history-json") or []
    general = []
    for f in flows:
        t = {x["lineTypeShort"]: x for x in f["lineTypes"]}
        general.append({"year": f["budgetYear"], "revenue": t["Revenues"]["total"] * 1_000_000, "spending": t["Expenditures"]["total"] * 1_000_000,
                        "sources": [[l["title"], l["value"] * 1_000_000] for l in t["Revenues"]["lines"]]})
    intro = get("htmlTxt/intro") or {}
    signed = str(intro.get("budgetPublicationDate", ""))
    write("states/ca/budget.json", {"year": year, "signed": f"{signed[:4]}-{signed[4:6]}-{signed[6:]}" if len(signed) == 8 else None, "url": f"{page}/BudgetDetail",
                                    "stateFunds": agencies[0]["stateGrandTotal"] * 1000, "tree": root, "general": general, "updated": datetime.date.today().isoformat()})
    print(f"california: {year}, {len(kids)} agencies, {len(depts)} departments, {root['amount'] / 1e9:.1f}B; {len(bad)} fund mismatches")
    for b in bad[:12]:
        print("  ", b)
    if len(bad) > len(depts) / 5:
        sys.exit("fund tables no longer match department totals")


if __name__ == "__main__":
    main()
