"""One profile per organization named on a budget line: what it sold, how it won the work, and how its largest awards stand.

Everything comes from USAspending. A profile covers one registration (one UEI), and big companies hold several.
Each run rebuilds what is missing plus the oldest profiles, so the whole set turns over about once a week.
"""
import datetime, json, sys, time
from concurrent.futures import ThreadPoolExecutor
from common import OUT, fetch_json, write

API = "https://api.usaspending.gov/api/v2/"
CONTRACTS, GRANTS = ["A", "B", "C", "D"], ["02", "03", "04", "05"]
COMPETED, NOT_COMPETED = ["A", "D", "E", "F", "CDO"], ["B", "C", "G", "NDO"]
PRICING = {"fixed": ["A", "B", "J", "K", "L", "M"], "cost": ["R", "S", "T", "U", "V"], "hours": ["Y", "Z"]}
ENDED = {"E": "Terminated for default", "F": "Terminated for the government’s convenience", "N": "Canceled", "X": "Terminated for cause"}
AWARDS, PER_RUN, DAYS = 5, 120, 7
DIR = OUT / "recipients"


def call(path, body=None):
    r = fetch_json(API + path, body)
    # USAspending ignores a filter it does not support and answers for the whole government. Never accept that.
    dropped = [m for m in r.get("messages") or [] if "not used" in m]
    if dropped:
        raise ValueError(f"{path}: {dropped[0]}")
    return r


def kind(types):
    t = set(types)
    for label, keys in (
        ("University or college", {"higher_education"}),
        ("Tribal government", {"indian_native_american_tribal_government"}),
        ("Local government", {"local_government"}),
        ("State government", {"regional_and_state_government"}),
        ("Federal government", {"national_government"}),
        ("International organization", {"international_organization"}),
        ("Nonprofit", {"nonprofit", "corporate_entity_tax_exempt"}),
        ("Foreign-owned company", {"foreign_owned"}),
        ("Small business", {"small_business"}),
        ("Company", {"category_business"}),
    ):
        if t & keys and not (label == "Tribal government" and "category_business" in t):
            return label
    return None


def award(key):
    a = call(f"awards/{key}/")
    c = a.get("latest_transaction_contract_data") or {}
    p, sub, agency = a["period_of_performance"], a.get("total_subaward_amount") or 0, a["awarding_agency"]
    code = c.get("extent_competed")
    program = (a.get("cfda_info") or [{}])[0]
    offers = c.get("number_of_offers_received")
    out = {
        "key": key, "id": a.get("piid") or a.get("fain"), "kind": "contract" if a["category"] == "contract" else "grant",
        "uei": a["recipient"]["recipient_uei"], "description": (a["description"] or "").strip()[:240], "amount": round(a["total_obligation"] or 0),
        "ceiling": round(a["base_and_all_options"]) if a.get("base_and_all_options") else None,
        "start": p["start_date"], "end": p["end_date"], "agency": agency["subtier_agency"]["name"] if agency else None,
        "product": c.get("product_or_service_description"),
        "competed": True if code in COMPETED else False if code in NOT_COMPETED else None,
        "why": c.get("other_than_full_and_open_description") if code in NOT_COMPETED else None,
        "offers": int(offers) if offers and offers.isdigit() and int(offers) < 999 else None,  # 999 means "many, not counted"
        "pricing": c.get("type_of_contract_pricing_description"),
        "program": program.get("cfda_title"), "goal": (program.get("cfda_objectives") or "")[:400] or None,
        # Companies report these themselves, and some totals exceed the award. Those are left out.
        "passedOn": [a["subaward_count"], round(sub)] if a.get("subaward_count") and 0 < sub <= (a["total_obligation"] or 0) else None,
    }
    if out["kind"] == "contract":
        tx, page = [], 1
        while True:
            r = call("transactions/", {"award_id": key, "limit": 100, "page": page, "sort": "action_date", "order": "asc"})
            tx += r["results"]
            if not r["page_metadata"]["hasNext"]:
                break
            page += 1
        out["changes"] = max(0, len(tx) - 1)
        # One mod can end a single order or part of the work, so the amount taken back is kept with it.
        out["ended"] = [[t["action_date"], ENDED[t["action_type"]], round(t["federal_action_obligation"] or 0)] for t in tx if t["action_type"] in ENDED]
    return out


def build(job, fy):
    rid, known = job
    o = call(f"recipient/{rid}/?year={fy}")
    window = lambda first: [{"start_date": f"{first - 1}-10-01", "end_date": f"{fy}-09-30"}]
    flt = {"recipient_id": rid, "time_period": window(fy)}

    def years(first, **extra):
        r = call("search/spending_over_time/", {"group": "fiscal_year", "filters": dict(flt, time_period=window(first), **extra)})["results"]
        return [[int(x["time_period"]["fiscal_year"]), round(x["aggregated_amount"]), round(x["Contract_Obligations"] or 0)] for x in r]
    one = lambda **extra: years(fy, **extra)[-1][1]
    top = lambda cat, n: [[x["name"], round(x["amount"])] for x in call(f"search/spending_by_category/{cat}/", {"filters": flt, "limit": n, "page": 1})["results"] if (x["amount"] or 0) > 0 and x["name"]]

    history = years(fy - 9)
    now = history[-1]
    out = {
        "id": rid, "name": o["name"], "uei": o["uei"], "kind": kind(o["business_types"]), "fiscalYear": fy, "updated": datetime.date.today().isoformat(),
        "parent": o["parent_name"] if o.get("parent_uei") and o["parent_uei"] != o["uei"] and o["parent_name"] != o["name"] else None,
        "city": o["location"]["city_name"], "state": o["location"]["state_code"], "country": o["location"]["country_name"],
        "amount": now[1], "contracts": now[2], "years": [h[:2] for h in history],
        "agencies": top("awarding_subagency", 6), "bought": top("psc", 6) if now[2] > 0 else [], "programs": top("cfda", 6),
    }
    if now[2] > 0:
        only = {"award_type_codes": CONTRACTS}
        out["competition"] = {"total": one(**only), "yes": one(**only, extent_competed_type_codes=COMPETED), "no": one(**only, extent_competed_type_codes=NOT_COMPETED)}
        out["pricing"] = {k: one(**only, contract_pricing_type_codes=v) for k, v in PRICING.items()}
    keys = {k: 0 for k in known}
    if o["uei"]:
        for codes in (CONTRACTS, GRANTS):
            r = call("search/spending_by_award/", {
                "filters": {"recipient_search_text": [o["uei"]], "time_period": window(fy), "award_type_codes": codes}, "limit": AWARDS, "page": 1,
                "sort": "Award Amount", "order": "desc", "fields": ["Award ID", "Award Amount"]})["results"]
            keys.update({x["generated_internal_id"]: x["Award Amount"] or 0 for x in r})
    want = sorted(keys, key=lambda k: -keys[k])[:AWARDS] + known
    # The search also matches parents and subsidiaries, so each award is checked against this registration.
    found = [award(k) for k in dict.fromkeys(want)]
    out["awards"] = sorted((a for a in found if a["key"] in known or a["uei"] == o["uei"]), key=lambda a: -a["amount"])
    for a in out["awards"]:
        del a["uei"]
    return out


def main():
    ev = json.loads((OUT / "evidence.json").read_text())
    fy, jobs, lines = ev["fiscalYear"], {}, {}
    for path, s in ev["index"].items():
        d = json.loads((OUT / "evidence" / f"{s}.json").read_text())
        for r in d.get("recipients", []):
            if r["id"]:
                jobs.setdefault(r["id"], [])
                lines.setdefault(r["id"], []).append([path, r["amount"]])
        for a in d.get("awards", []):
            if a.get("recipientId"):
                k = jobs.setdefault(a["recipientId"], [])
                k += [a["key"]] if a["key"] not in k else []

    def age(rid):
        f = DIR / f"{rid}.json"
        if not f.exists():
            return 10 ** 6
        d = json.loads(f.read_text())
        return 10 ** 5 if d["fiscalYear"] != fy else (datetime.date.today() - datetime.date.fromisoformat(d["updated"])).days
    ages = {r: age(r) for r in jobs}
    # A new fiscal year or a first run makes everything due at once. The time limit spreads that over several days.
    fresh = [r for r in jobs if ages[r] >= 10 ** 5]
    due = fresh + sorted((r for r in jobs if DAYS <= ages[r] < 10 ** 5), key=lambda r: -ages[r])[:PER_RUN]
    stop, failed, skipped = time.time() + 60 * float(sys.argv[1] if len(sys.argv) > 1 else 12), [], []

    def run(rid):
        if time.time() > stop:
            return skipped.append(rid)
        try:
            write(f"recipients/{rid}.json", build((rid, jobs[rid]), fy))
        except Exception as e:  # yesterday's profile stays in place
            failed.append(rid)
            print(f"  failed: {rid}: {e}")
    with ThreadPoolExecutor(14) as pool:
        list(pool.map(run, due))
    rows = []
    for rid in jobs:
        f = DIR / f"{rid}.json"
        if f.exists():
            d = json.loads(f.read_text())
            c = d.get("competition")
            # A state that gets billions in grants and one small contract has no competition record worth ranking.
            ok = c and c["total"] > 0 and d["contracts"] >= 0.1 * d["amount"] and c["no"] <= c["total"]
            rows.append({"id": rid, "name": d["name"], "kind": d["kind"], "state": d["state"], "amount": d["amount"], "contracts": d["contracts"],
                         "notCompeted": round(max(0, c["no"]) / c["total"], 4) if ok and c["no"] > -0.01 * c["total"] else None, "lines": lines.get(rid, [])})
    rows.sort(key=lambda r: -r["amount"])
    for f in DIR.glob("*.json"):  # no longer on any budget line, so nothing links to it
        if f.stem not in jobs:
            f.unlink()
    write("recipients.json", {"updated": datetime.date.today().isoformat(), "fiscalYear": fy, "rows": rows})
    print(f"recipients: {len(rows)} of {len(jobs)} have a profile, {len(due) - len(failed) - len(skipped)} rebuilt, {len(failed)} failed, {len(skipped)} left for the next run")
    if len(failed) > max(20, len(due) / 4):
        sys.exit("too many recipient failures")


if __name__ == "__main__":
    main()
