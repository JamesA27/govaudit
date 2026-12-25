"""Who actually received the money: top recipients and awards per federal account, plus official documents.

Each Treasury line below is tied by hand to its USAspending federal account(s). A line with no
entry gets no recipient data; the site says so instead of guessing a match.
"""
import datetime, hashlib, json, re, sys, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from common import OUT, fetch_json, write

API = "https://api.usaspending.gov/api/v2/"
D = "Department of Defense--Military Programs > "
A, N, F, X = "Department of the Army", "Department of the Navy", "Department of the Air Force", "Defense Agencies"
H = "Department of Health and Human Services > "
C, K = H + "Centers for Medicare and Medicaid Services > ", H + "Administration for Children and Families > "
U, E, G = "Department of Agriculture > ", "Department of Education > ", "Department of Energy > "
S, V, T = "Department of Homeland Security > ", "Department of Veterans Affairs > ", "Department of Transportation > "
B, J, I, L = "Department of Housing and Urban Development > ", "Department of Justice > ", "Department of the Interior > ", "Department of Labor > "
M, O, P = "Department of State > ", "International Assistance Programs > ", "Independent Agencies > "

# path -> (accounts, search phrase for official documents)
ACCOUNTS = {
    D + "Operation and Maintenance > " + A: (["021-2020", "021-2065"], None),
    D + "Operation and Maintenance > " + N: (["017-1804", "017-1106"], None),
    D + "Operation and Maintenance > " + F: (["057-3400", "057-3840", "057-3410"], None),
    D + "Operation and Maintenance > " + X: (["097-0100", "097-0130"], "Defense Health Agency"),
    D + "Procurement > " + A: (["021-2031", "021-2032", "021-2033", "021-2034", "021-2035"], None),
    D + "Procurement > " + N: (["017-1611", "017-1810", "017-1506", "017-1507", "017-1109"], None),
    D + "Procurement > " + F: (["057-3010", "057-3080", "057-3020", "057-3022"], None),
    D + "Procurement > " + X: (["097-0300"], None),
    D + "Research, Development, Test, and Evaluation > " + A: (["021-2040"], None),
    D + "Research, Development, Test, and Evaluation > " + N: (["017-1319"], None),
    D + "Research, Development, Test, and Evaluation > " + F: (["057-3600", "057-3620"], None),
    D + "Research, Development, Test, and Evaluation > " + X: (["097-0400"], None),
    D + "Military Construction > " + A: (["021-2050"], None),
    D + "Military Construction > " + N: (["017-1205"], None),
    D + "Military Construction > " + F: (["057-3300"], None),
    D + "Military Construction > " + X: (["097-0500"], None),
    C + "Grants to States for Medicaid": (["075-0512"], "Medicaid"),
    C + "Children's Health Insurance Fund": (["075-0515"], "Children's Health Insurance Program"),
    H + "National Institutes of Health": (["075-0849", "075-0885", "075-0843"], "National Institutes of Health"),
    H + "Indian Health Service": (["075-0390"], "Indian Health Service"),
    H + "Food and Drug Administration": (["075-0600"], "Food and Drug Administration"),
    H + "Health Resources and Services Administration": (["075-0360"], "Health Resources and Services Administration"),
    H + "Substance Abuse and Mental Health Services Administration": (["075-1364"], "Substance Abuse and Mental Health Services Administration"),
    K + "Temporary Assistance for Needy Families": (["075-1552"], "Temporary Assistance for Needy Families"),
    K + "Children and Families Services Programs": (["075-1536"], "Head Start"),
    K + "Payments to States for Foster Care and Adoption Assistance": (["075-1545"], "foster care"),
    K + "Payments to States for the Child Care and Development Block Grant": (["075-1515"], "Child Care and Development Fund"),
    K + "Payments to States for Child Support Enforcement and Family Support Programs": (["075-1501"], "child support enforcement"),
    K + "Low Income Home Energy Assistance": (["075-1502"], "Low Income Home Energy Assistance"),
    K + "Refugee and Entrant Assistance": (["075-1503"], "Office of Refugee Resettlement"),
    U + "Food and Nutrition Service > Supplemental Nutrition Assistance Program": (["012-3505"], "Supplemental Nutrition Assistance Program"),
    U + "Food and Nutrition Service > Child Nutrition Programs": (["012-3539"], "National School Lunch Program"),
    U + "Food and Nutrition Service > Special Supplemental Nutrition Program for Women, Infants, and Children": (["012-3510"], "WIC program"),
    U + "Risk Management Agency > Federal Crop Insurance Corporation Fund": (["012-4085"], "Federal Crop Insurance Corporation"),
    U + "Farm Service Agency > Commodity Credit Corporation": (["012-4336"], "Commodity Credit Corporation"),
    U + "Forest Service > Wildland Fire Management": (["012-1115"], "wildland fire"),
    U + "Forest Service > National Forest System": (["012-1106"], "National Forest System"),
    U + "Natural Resources Conservation Service > Farm Security and Rural Investment Programs": (["012-1004"], "Natural Resources Conservation Service"),
    U + "Animal and Plant Health Inspection Service": (["012-1600"], "Animal and Plant Health Inspection Service"),
    E + "Office of Elementary and Secondary Education > Accelerating Achievement and Ensuring Equity": (["091-0900"], "Elementary and Secondary Education Act"),
    E + "Office of Elementary and Secondary Education > Education Improvement Programs": (["091-1000"], None),
    E + "Office of Special Education and Rehabilitative Services > Special Education": (["091-0300"], "Individuals with Disabilities Education Act"),
    E + "Office of Special Education and Rehabilitative Services > Rehabilitation Services and Disability Research": (["091-0301"], "vocational rehabilitation"),
    E + "Office of Federal Student Aid > Student Financial Assistance": (["091-0200"], "Federal Pell Grant"),
    G + "National Nuclear Security Administration > Weapons Activities": (["089-0240"], "National Nuclear Security Administration"),
    G + "Environmental and Other Defense Activities > Defense Environmental Cleanup": (["089-0251"], None),
    G + "Energy Programs > Science": (["089-0222"], None),
    G + "Energy Programs > Energy Efficiency and Renewable Energy": (["089-0321"], "Energy Efficiency and Renewable Energy"),
    S + "Immigration and Customs Enforcement": (["070-0540", "070-0545"], "Immigration and Customs Enforcement"),
    S + "U.S. Customs and Border Protection": (["070-0530", "070-0532"], "Customs and Border Protection"),
    S + "Citizenship and Immigration Services": (["070-5088"], "U.S. Citizenship and Immigration Services"),
    S + "Transportation Security Administration": (["070-0550"], "Transportation Security Administration"),
    S + "United States Coast Guard": (["070-0610", "070-0613"], None),
    S + "Federal Emergency Management Agency > Disaster Relief": (["070-0702"], "major disaster declaration"),
    V + "Veterans Health Administration > Medical Services": (["036-0160", "036-0140"], "Veterans Health Administration"),
    V + "Veterans Health Administration > Medical Facilities": (["036-0162"], None),
    V + "Departmental Administration > Information Technology Systems": (["036-0167"], None),
    V + "Departmental Administration > Other": (["036-1126", "036-0151"], "PACT Act"),
    V + "Departmental Administration > Construction": (["036-0110"], None),
    T + "Federal Highway Administration > Highway Trust Fund > Federal-Aid Highways": (["069-8083"], "Federal-aid highway"),
    T + "Federal Highway Administration > Other Programs": (["069-0548"], None),
    T + "Federal Transit Administration > Transit Formula Grants": (["069-8350"], "Federal Transit Administration"),
    T + "Federal Transit Administration > Capital Investment Grants": (["069-1134"], None),
    T + "Federal Aviation Administration > Airport and Airway Trust Fund > Trust Fund Share of FAA Operations": (["069-8104"], None),
    T + "Federal Aviation Administration > Airport and Airway Trust Fund > Facilities and Equipment": (["069-8107"], None),
    T + "Federal Railroad Administration > Other": (["069-2810", "069-2811", "069-1775"], "Federal Railroad Administration"),
    T + "Office of the Secretary": (["069-0143", "069-1735"], None),
    B + "Public and Indian Housing Programs > Tenant Based Rental Assistance": (["086-0302"], "Housing Choice Voucher"),
    B + "Public and Indian Housing Programs > Public Housing Operating Fund": (["086-0481"], "public housing"),
    B + "Housing Programs > HUD Project-Based Rental Assistance": (["086-0303"], "project-based rental assistance"),
    B + "Community Planning and Development > Community Development Fund": (["086-0162"], "Community Development Block Grant"),
    B + "Community Planning and Development > Homeless Assistance Grants": (["086-0192"], "Continuum of Care"),
    J + "Federal Bureau of Investigation": (["015-0200"], None),
    J + "Federal Prison System": (["015-1060"], "Bureau of Prisons"),
    J + "Office of Justice Programs > State and Local Law Enforcement Assistance": (["015-0404"], None),
    I + "Water and Science > Bureau of Reclamation > Water and Related Resources": (["014-0680"], "Bureau of Reclamation"),
    L + "Employment and Training Administration > Training and Employment Services": (["016-0174"], "Workforce Innovation and Opportunity Act"),
    M + "Administration of Foreign Affairs > Diplomatic and Consular Programs": (["019-0113"], None),
    M + "Administration of Foreign Affairs > Embassy Security, Construction, and Maintenance": (["019-0535"], None),
    M + "Global Health and Child Survival": (["019-1031"], None),
    O + "International Security Assistance > Foreign Military Financing Program": (["011-1082"], None),
    O + "Agency for International Development > International Disaster Assistance": (["072-1035"], None),
    O + "Military Sales Program > Foreign Military Sales Trust Fund": (["011-8242"], "arms sales notification"),
    "Department of Commerce > National Oceanic and Atmospheric Administration": (["013-1450"], None),
    "Department of Commerce > National Institute of Standards and Technology": (["013-0525", "013-0520"], None),
    "Corps of Engineers > Construction": (["096-3122"], None),
    "Corps of Engineers > Operation and Maintenance": (["096-3123"], None),
    "Environmental Protection Agency > State and Tribal Assistance Grants": (["068-0103"], "State Revolving Fund"),
    "Environmental Protection Agency > Environmental Programs and Management": (["068-0108"], None),
    "Environmental Protection Agency > Hazardous Substance Superfund": (["068-8145"], "Superfund"),
    "National Aeronautics and Space Administration > Exploration": (["080-0124"], None),
    "National Aeronautics and Space Administration > Science": (["080-0120"], None),
    "National Aeronautics and Space Administration > Space Operations": (["080-0115"], None),
    "National Aeronautics and Space Administration > Cross Agency Support": (["080-0122"], None),
    "National Science Foundation > Research and Related Activities": (["049-0100"], None),
}
# Paid to individuals or internal, so there are no recipients to list, but official documents exist.
DOCS_ONLY = {
    "Social Security Administration > Federal Old-Age": "Old-Age, Survivors",
    "Social Security Administration > Federal Disability": "Disability Insurance",
    "Social Security Administration > Supplemental Security": "Supplemental Security Income",
    C + "Federal Hospital Insurance": "Medicare Part A",
    C + "Federal Supplementary": "Medicare Part B",
    "Department of the Treasury > Internal Revenue Service > Refundable Premium": "premium tax credit",
    "Department of the Treasury > Internal Revenue Service > Payment Where Earned": "earned income credit",
    "Department of the Treasury > Internal Revenue Service > Payment Where Child": "child tax credit",
    V + "Benefits Programs > Compensation": "disability compensation",
    L + "Employment and Training Administration > Unemployment Trust Fund": "unemployment compensation",
    "Office of Personnel Management > Civil Service": "Civil Service Retirement",
}
GROUPS = {"contracts": ["A", "B", "C", "D"], "grants": ["02", "03", "04", "05"]}


def slug(s):
    """Readable, short, and unique: the hash keeps long paths with a common start apart."""
    return re.sub(r"[^a-z0-9]+", "-", s.split(" > ")[-1].lower()).strip("-")[:50] + "-" + hashlib.sha1(s.encode()).hexdigest()[:8]


def merge(recipients):
    """One company can hold several registrations. Same name, one row, linked to the largest."""
    out = {}
    for r in recipients:
        if r["name"] in out:
            out[r["name"]]["amount"] += r["amount"]
        else:
            out[r["name"]] = r
    return sorted(out.values(), key=lambda r: -r["amount"])


def docs(phrase):
    if not phrase:
        return []
    q = [("per_page", 4), ("order", "relevance"), ("conditions[publication_date][gte]", (datetime.date.today() - datetime.timedelta(730)).isoformat()), ("conditions[term]", f'"{phrase}"')]
    q += [("conditions[type][]", t) for t in ("RULE", "PRORULE", "PRESDOCU")]
    q += [("fields[]", f) for f in ("title", "html_url", "publication_date", "type")]
    r = fetch_json("https://www.federalregister.gov/api/v1/documents.json?" + urllib.parse.urlencode(q))
    return [{"title": d["title"], "url": d["html_url"], "date": d["publication_date"], "type": d["type"]} for d in r.get("results", [])]


def build(job, fy):
    path, accounts, phrase = job
    out = {"path": path, "fiscalYear": fy, "accounts": accounts, "documents": docs(phrase)}
    if accounts:
        flt = {"time_period": [{"start_date": f"{fy - 1}-10-01", "end_date": f"{fy}-09-30"}],
               "tas_codes": {"require": [[a.split("-")[0] if a[:3] not in ("017", "021", "057") else "097", a] for a in accounts]}}
        r = fetch_json(API + "search/spending_by_category/recipient/", {"filters": flt, "limit": 10, "page": 1})["results"]
        out["recipients"] = merge([{"name": x["name"], "amount": round(x["amount"]), "id": x.get("recipient_id")} for x in r if (x["amount"] or 0) > 0])
        # Scale: everything committed from these accounts, how many awards, and where the work or benefit is.
        out["total"] = round(sum(x["aggregated_amount"] for x in fetch_json(API + "search/spending_over_time/", {"group": "fiscal_year", "filters": flt})["results"]))
        n = fetch_json(API + "search/spending_by_award_count/", {"filters": flt})["results"]
        out["count"] = {"contracts": n["contracts"], "grants": n["grants"], "direct": n["direct_payments"] + n["other"]}
        r = fetch_json(API + "search/spending_by_category/state_territory/", {"filters": flt, "limit": 8, "page": 1})["results"]
        out["states"] = [[x["name"], round(x["amount"])] for x in r if (x["amount"] or 0) > 0 and x["name"]]
        awards = []
        for kind, codes in GROUPS.items():
            r = fetch_json(API + "search/spending_by_award/", {
                "filters": dict(flt, award_type_codes=codes), "limit": 5, "page": 1, "sort": "Award Amount", "order": "desc",
                "fields": ["Award ID", "Recipient Name", "Award Amount", "Description", "recipient_id"]})["results"]
            awards += [{"kind": kind, "awardId": x["Award ID"], "recipient": x["Recipient Name"], "amount": round(x["Award Amount"] or 0),
                        "description": (x["Description"] or "").strip()[:240], "key": x["generated_internal_id"], "recipientId": x.get("recipient_id")} for x in r if (x["Award Amount"] or 0) > 0]
        awards.sort(key=lambda a: -a["amount"])
        # Some accounts index only their small records as awards (Medicaid: $84M against a $111B recipient).
        # Presenting those as "largest" would mislead, so they are left out.
        top = out["recipients"][0]["amount"] if out["recipients"] else 0
        out["awards"] = [a for a in awards if a["amount"] > 0.02 * top][:6]
    return path, out


def main():
    p = json.loads((OUT / "treasury.json").read_text())["periods"][0]
    paths = set()

    def walk(n):
        paths.add(n["path"])
        for c in n.get("children", []):
            walk(c)
    walk(p["agency"])
    jobs = []
    for want, (acc, phrase) in ACCOUNTS.items():
        hit = [x for x in paths if x == want] or [x for x in paths if x.startswith(want) and " > " not in x[len(want):]]
        if len(hit) != 1:
            print(f"  warning: evidence path matches {len(hit)} lines: {want}")
            continue
        jobs.append((hit[0], acc, phrase))
    for want, phrase in DOCS_ONLY.items():
        jobs += [(x, [], phrase) for x in paths if x.startswith(want) and " > " not in x[len(want):]]
    index, failed = {}, []
    old = json.loads((OUT / "evidence.json").read_text())["index"] if (OUT / "evidence.json").exists() else {}

    def run(job):
        try:
            return build(job, p["fiscalYear"])
        except Exception as e:  # one slow account must not lose the rest; yesterday's file stays in place
            return job[0], e
    with ThreadPoolExecutor(10) as pool:
        for path, res in pool.map(run, jobs):
            if isinstance(res, Exception):
                failed.append(path)
                print(f"  failed: {path}: {res}")
                if path in old:
                    index[path] = old[path]
                continue
            index[path] = slug(path)
            write(f"evidence/{index[path]}.json", res)
    write("evidence.json", {"updated": datetime.date.today().isoformat(), "fiscalYear": p["fiscalYear"], "index": index})
    print(f"evidence: {len(index)} lines, {len(failed)} failed")
    if len(failed) > len(jobs) / 4:
        sys.exit("too many evidence failures")


if __name__ == "__main__":
    main()
