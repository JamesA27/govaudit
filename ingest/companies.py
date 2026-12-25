"""One page per parent company, adding up the registrations it holds. Runs after recipients.py and adds the companies to its list.

curated/companies.json names the parent records of each company. USAspending files every payment under one parent record,
so the records add up without double counting. Only the current year is shown: mergers moved records around, and older years would be incomplete.
"""
import datetime, json, sys, time
from concurrent.futures import ThreadPoolExecutor
from common import OUT, ROOT, write
from recipients import COMPETED, CONTRACTS, NOT_COMPETED, PRICING, award, call

DAYS, AWARDS = 7, 8
DIR = OUT / "companies"


def record(rid, uei, fy):
    """Everything filed under one parent record this year."""
    flt = {"recipient_id": rid, "time_period": [{"start_date": f"{fy - 1}-10-01", "end_date": f"{fy}-09-30"}]}

    def total(**extra):
        r = call("search/spending_over_time/", {"group": "fiscal_year", "filters": dict(flt, **extra)})["results"][-1]
        return [round(r["aggregated_amount"]), round(r["Contract_Obligations"] or 0)]

    def by(cat, key):
        out, page = {}, 1
        while True:
            r = call(f"search/spending_by_category/{cat}/", {"filters": flt, "limit": 100, "page": page})
            for x in r["results"]:
                if x["name"]:
                    k = x[key] or x["name"]
                    out[k] = [x["name"], out.get(k, [0, 0])[1] + (x["amount"] or 0)]
            if not r["page_metadata"]["hasNext"]:
                return out
            page += 1
    amount, contracts = total()
    out = {"amount": amount, "contracts": contracts, "registrations": by("recipient", "recipient_id"), "agencies": by("awarding_subagency", "name"),
           "bought": by("psc", "name"), "programs": by("cfda", "name"), "competition": {}, "pricing": {}, "awards": {}}
    only = {"award_type_codes": CONTRACTS}
    out["competition"] = {"total": total(**only)[0], "yes": total(**only, extent_competed_type_codes=COMPETED)[0], "no": total(**only, extent_competed_type_codes=NOT_COMPETED)[0]}
    out["pricing"] = {k: total(**only, contract_pricing_type_codes=v)[0] for k, v in PRICING.items()}
    r = call("search/spending_by_award/", {"filters": {"recipient_search_text": [uei], "time_period": flt["time_period"], "award_type_codes": CONTRACTS}, "limit": 40, "page": 1,
                                           "sort": "Award Amount", "order": "desc", "fields": ["Award ID", "Award Amount", "recipient_id", "End Date"]})["results"]
    ours = {i.rsplit("-", 1)[0] for i in out["registrations"]}
    # The search is by text, so an award counts only when its recipient is one of this record's own registrations.
    # Contracts that ended before this year still get closing entries. Lockheed Martin's would be led by a lab it stopped running in 2017.
    out["awards"] = {x["generated_internal_id"]: x["Award Amount"] or 0 for x in r if (x["recipient_id"] or "").rsplit("-", 1)[0] in ours and (x["End Date"] or "9999") >= f"{fy - 1}-10-01"}
    return out


def build(key, c, fy, pool):
    parts = list(pool.map(lambda p: record(p[1], p[0], fy), c["parents"]))

    def merged(field):
        out = {}
        for p in parts:
            for k, (name, v) in p[field].items():
                out[k] = [name, out.get(k, [0, 0])[1] + v]
        return sorted(([k, n, round(v)] for k, (n, v) in out.items()), key=lambda x: -x[2])
    top = lambda field: [x[1:] for x in merged(field) if x[2] > 0][:6]
    add = lambda field: {k: sum(p[field][k] for p in parts) for k in parts[0][field]}
    awards = {k: v for p in parts for k, v in p["awards"].items()}
    found = list(pool.map(award, sorted(awards, key=lambda k: -awards[k])[:AWARDS]))
    for a in found:
        del a["uei"]
    contracts = sum(p["contracts"] for p in parts)
    return {"id": key, "name": c["name"], "note": c.get("note"), "fiscalYear": fy, "updated": datetime.date.today().isoformat(), "amount": sum(p["amount"] for p in parts), "contracts": contracts,
            "registrations": [x for x in merged("registrations") if x[2]], "agencies": top("agencies"), "bought": top("bought") if contracts > 0 else [], "programs": top("programs"),
            "competition": add("competition"), "pricing": add("pricing"), "awards": sorted(found, key=lambda a: -a["amount"])}


def main():
    todo = json.loads((ROOT / "curated/companies.json").read_text())["companies"]
    index = json.loads((OUT / "recipients.json").read_text())
    fy, stop, failed, late = index["fiscalYear"], time.time() + 60 * float(sys.argv[1] if len(sys.argv) > 1 else 8), [], []

    def due(key):
        f = DIR / f"{key}.json"
        d = json.loads(f.read_text()) if f.exists() else None
        return not d or d["fiscalYear"] != fy or (datetime.date.today() - datetime.date.fromisoformat(d["updated"])).days >= DAYS
    with ThreadPoolExecutor(12) as pool, ThreadPoolExecutor(5) as companies:
        def run(key):
            if time.time() > stop:
                return late.append(key)
            try:
                write(f"companies/{key}.json", build(key, todo[key], fy, pool))
            except Exception as e:  # the last good page stays in place
                failed.append(key)
                print(f"  failed: {key}: {e!r}")
        list(companies.map(run, [k for k in todo if due(k)]))
    for f in DIR.glob("*.json"):
        if f.stem not in todo:
            f.unlink()
    pages = [json.loads(f.read_text()) for f in sorted(DIR.glob("*.json"))]
    # A registration that changed hands can sit under two companies. It belongs to the one with more of its money.
    owner = {}
    for d in pages:
        for rid, _, v in d["registrations"]:
            if v > owner.get(rid, ("", 0))[1]:
                owner[rid] = (d["id"], v)
    for r in index["rows"]:
        r.pop("company", None)
        got = owner.get(r["id"])
        if got and got[1] > 0.5 * r["amount"]:
            r["company"] = got[0]
    index["companies"] = sorted(({"id": d["id"], "name": d["name"], "amount": d["amount"], "contracts": d["contracts"], "registrations": len(d["registrations"]),
                                  "notCompeted": round(max(0, d["competition"]["no"]) / d["competition"]["total"], 4) if 0 < d["competition"]["total"] >= 0.1 * d["amount"] else None} for d in pages), key=lambda r: -r["amount"])
    write("recipients.json", index)
    print(f"companies: {len(pages)} of {len(todo)} have a page, {len(failed)} failed, {len(late)} left for the next run; {sum('company' in r for r in index['rows'])} registrations grouped")
    if len(failed) > len(todo) / 4:
        sys.exit("too many company failures")


if __name__ == "__main__":
    main()
