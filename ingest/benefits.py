"""How many people each benefit reaches, and who they are. Counts only: benefits are never published by name.

Medicare, Medicaid, marketplace insurance, food assistance and school lunch come from live tables. The rest is transcribed in
curated/benefits.json, because Social Security refuses automated requests and the VA and IRS publish PDFs and old workbooks.
"""
import datetime, json, urllib.parse
from common import OUT, ROOT, fetch, fetch_json, write, xlsx

CMS = "Department of Health and Human Services > Centers for Medicare and Medicaid Services > "
SMI, HI = CMS + "Federal Supplementary Medical Insurance Trust Fund", CMS + "Federal Hospital Insurance Trust Fund"
FNS = "Department of Agriculture > Food and Nutrition Service > "
FILES = "https://www.fns.usda.gov/sites/default/files/resource-files/"
MONTHS = "January February March April May June July August September October November December".split()
num = lambda v: int(str(v or "0").replace(",", "")) if str(v or "0").replace(",", "").isdigit() else 0


def medicare():
    page = "https://data.cms.gov/summary-statistics-on-beneficiary-enrollment/medicare-and-medicaid-reports/medicare-monthly-enrollment"
    sets = fetch_json("https://data.cms.gov/data.json", timeout=120)["dataset"]
    entry = next(d for d in sets if d["title"].startswith("Medicare Monthly Enrollment"))
    api = next(x["accessURL"] for x in entry["distribution"] if x.get("format") == "API")
    rows = fetch_json(api + "?" + urllib.parse.urlencode({"filter[BENE_GEO_LVL]": "National", "size": 1000}))
    now = max((r for r in rows if r["MONTH"] in MONTHS), key=lambda r: (int(r["YEAR"]), MONTHS.index(r["MONTH"])))
    v = lambda *k: sum(num(now[x]) for x in k)
    years = sorted((int(r["YEAR"]), r) for r in rows if r["MONTH"] == "Year")
    trend = lambda k, label: {"label": label, "rows": [[y, num(r[k])] for y, r in years][-10:]}
    base = {"unit": "people", "asOf": f"{now['MONTH']} {now['YEAR']}", "source": {"name": "Medicare Monthly Enrollment, Centers for Medicare and Medicaid Services", "url": page}}
    who = [
        {"title": "By age", "rows": [["Under 45", v("AGE_LT_25_BENES", "AGE_25_TO_44_BENES")], ["45 to 64", v("AGE_45_TO_64_BENES")], ["65 to 74", v("AGE_65_TO_69_BENES", "AGE_70_TO_74_BENES")],
                                     ["75 to 84", v("AGE_75_TO_79_BENES", "AGE_80_TO_84_BENES")], ["85 and over", v("AGE_85_TO_89_BENES", "AGE_90_TO_94_BENES", "AGE_GT_94_BENES")]]},
        {"title": "By reason for coverage", "rows": [["Age", v("AGED_TOT_BENES")], ["Disability or kidney failure", v("DSBLD_TOT_BENES")]]},
        {"title": "By type of plan", "rows": [["Private plan (Medicare Advantage and similar)", v("MA_AND_OTH_BENES")], ["Original Medicare", v("ORGNL_MDCR_BENES")]]},
        {"title": "By income", "rows": [["Also on Medicaid", v("DUAL_TOT_BENES")], ["Not on Medicaid", v("NODUAL_TOT_BENES")]]},
    ]
    part = lambda key, lines, title, rows: dict(base, lines=lines, count=v(key), perHead=True, trend=trend(key, "People enrolled"), breakdowns=[{"title": title, "rows": rows}],
        note="Everyone enrolled, whether or not they used care. Age and income are shown under Medicare as a whole.")
    plans = lambda p: [["Private plan (Medicare Advantage and similar)", v(f"{p}_MA_AND_OTH_BENES")], ["Original Medicare", v(f"{p}_ORGNL_MDCR_BENES")]]
    return {
        "medicare": dict(base, lines=["Medicare"], count=v("TOT_BENES"), trend=trend("TOT_BENES", "People enrolled"), breakdowns=who),
        "medicare-a": part("A_TOT_BENES", [HI, HI + " > Benefit Payments"], "By type of plan", plans("A")),
        "medicare-b": part("B_TOT_BENES", [SMI + " > Benefit Payments"], "By type of plan", plans("B")),
        "medicare-d": part("PRSCRPTN_DRUG_TOT_BENES", [SMI + " > Medicare Prescription Drugs", SMI + " > Medicare Prescription Drugs > Benefit Payments"], "By type of plan",
                           [["Drug coverage inside a private health plan", v("PRSCRPTN_DRUG_MAPD_BENES")], ["Separate drug plan", v("PRSCRPTN_DRUG_PDP_BENES")]]),
    }


def marketplace():
    sets = fetch_json("https://data.cms.gov/data.json", timeout=120)["dataset"]

    def rows(title):
        entry = next(d for d in sets if d["title"].startswith(title))
        api = next(x["accessURL"] for x in entry["distribution"] if x.get("format") == "API")
        page = entry["landingPage"]
        return page["accessURL"] if isinstance(page, dict) else page, fetch_json(api + "?" + urllib.parse.urlencode({"filter[State]": "Total", "filter[Platform]": "All", "size": 1000}))
    url, yearly = rows("Health Insurance Exchanges Annual Effectuated Enrollment")
    _, monthly = rows("Health Insurance Exchanges Monthly Effectuated Enrollment")
    years = {int(r["Year"]): r for r in yearly}
    last = max(years)
    y, helped, everyone = years[last], num(years[last]["APTC_Enr"]), num(years[last]["Effectuated_Enr"])
    months = {(int(r["Year"]), MONTHS.index(r["Month"])): num(r["Effectuated_Enr"]) for r in monthly if r["Month"] in MONTHS}
    now = max(months)
    was = months.get((now[0] - 1, now[1]))
    change = f", {'down' if months[now] < was else 'up'} {abs(months[now] / was - 1) * 100:.0f}% from a year earlier" if was else ""
    newer = f" In {MONTHS[now[1]]} {now[0]}, the latest month published, {months[now] / 1e6:.1f} million people were covered, with or without a subsidy{change}." if now[0] > last else ""
    return {"marketplace": {
        "lines": ["Department of the Treasury > Internal Revenue Service > Refundable Premium Tax Credits and Cost Sharing Reductions, HHS", "Health > Marketplace insurance subsidies"],
        "count": helped, "unit": "people", "asOf": f"{last} monthly average", "average": {"amount": round(float(y["Avg_APTC"]), 2), "per": "month"},
        "source": {"name": "Health Insurance Exchanges Effectuated Enrollment, Centers for Medicare and Medicaid Services", "url": url},
        "note": f"People whose Affordable Care Act insurance was paid for partly by the government. The average is paid to the insurer. Before the subsidy, coverage for everyone enrolled averaged ${float(y['Avg_Prm']):,.0f} a month.{newer}",
        "trend": {"label": "People getting a subsidy, monthly average", "rows": [[k, num(years[k]["APTC_Enr"])] for k in sorted(years)[-10:]]},
        "breakdowns": [{"title": "Everyone with marketplace insurance", "asOf": str(last), "source": {"name": "Same enrollment data", "url": url},
                        "rows": [["Gets a subsidy", helped], ["Pays the full price", everyone - helped]]}]}}


def medicaid():
    api = "https://data.medicaid.gov/api/1/datastore/query/{}/0?"
    monthly, groups = "6165f45b-ca93-5bb5-9d06-db29c692a360", "bffd757a-3ae9-42fc-809a-820c2919496b"

    def ask(dataset, prop, value, op="="):
        q = {"conditions[0][property]": prop, "conditions[0][value]": value, "conditions[0][operator]": op, "limit": 500}
        r = fetch_json(api.format(dataset) + urllib.parse.urlencode(q))
        if r["count"] > 500:
            raise ValueError(f"{dataset}: more rows than one page")
        return r["results"]

    def month(period):
        rows = ask(monthly, "reporting_period", period)
        # Each month is published twice, first preliminary and then updated.
        rows = [r for r in rows if r["preliminary_or_updated"] == "U"] or rows
        return {k: sum(num(r[f"total_{k}_enrollment"]) for r in rows) for k in ("medicaid", "chip")} if len(rows) == 51 and all(num(r["total_medicaid_enrollment"]) for r in rows) else None
    today = datetime.date.today()
    for back in range(2, 12):
        m = today.year * 12 + today.month - 1 - back
        y, mo = m // 12, m % 12 + 1
        now = month(f"{y}{mo:02}")
        if now:
            break
    trend = {t: got for t in range(y - 6, y) if (got := month(f"{t}{mo:02}"))} | {y: now}
    base = {"unit": "people", "asOf": f"{MONTHS[mo - 1]} {y}", "perHead": True, "source": {"name": "Medicaid and CHIP enrollment data, Centers for Medicare and Medicaid Services", "url": f"https://data.medicaid.gov/dataset/{monthly}"}}
    year = 2022
    while ask(groups, "year", str(year + 1)):
        year += 1
    sums = {}
    for r in ask(groups, "year", str(year)):
        g = {"Children": "Children", "Adult expansion group": "Adults covered by the Affordable Care Act expansion", "Adult": "Parents, pregnant women and other adults",
             "Persons with disabilities": "People with disabilities", "Aged": "People 65 and over"}.get(r["majoreligibility_group"], "Other")
        sums[g] = sums.get(g, 0) + num(r["averageenrollmentpermonth"])
    who = {"title": "By reason they qualify", "asOf": str(year), "rows": sorted(([k, n] for k, n in sums.items() if n), key=lambda x: (x[0] == "Other", -x[1])),
           "source": {"name": "Major eligibility groups, Centers for Medicare and Medicaid Services", "url": f"https://data.medicaid.gov/dataset/{groups}"},
           "note": f"Monthly average for {year}, the latest published. It adds the Children’s Health Insurance Program, US territories and people with limited benefits, so it is larger than the count above. CMS rates the data from DC and Vermont as unreliable."}
    line = lambda k: {"label": f"People enrolled, {MONTHS[mo - 1]} of each year", "rows": [[t, n[k]] for t, n in trend.items()]}
    return {
        "medicaid": dict(base, lines=[CMS + "Grants to States for Medicaid"], count=now["medicaid"], trend=line("medicaid"), breakdowns=[who],
                         note="This line is the federal share only. States pay the rest, so total spending per person is higher."),
        "chip": dict(base, lines=[CMS + "Children's Health Insurance Fund"], count=now["chip"], trend=line("chip"), breakdowns=[], note="This line is the federal share only."),
    }


def table(file):
    """Rows of a USDA summary workbook that start with a fiscal year."""
    out = {}
    for r in xlsx(fetch(FILES + file)):
        if r and str(r[0])[:4].isdigit() and len(r) > 4:
            out[int(str(r[0])[:4])] = r[1:]
    return out


def food():
    snap, wic, lunch = table("snap-annualsummary-12.xlsx"), table("wisummary-12.xlsx"), table("slsummar-12.xlsx")
    src = lambda n, page: {"name": f"USDA Food and Nutrition Service, {n}", "url": f"https://www.fns.usda.gov/pd/{page}"}
    trend = lambda t, col, scale, label: {"label": label, "rows": [[y, round(float(t[y][col]) * scale)] for y in sorted(t)[-10:]]}
    s, w, l = max(snap), max(wic), max(lunch)
    who = json.loads((ROOT / "curated/benefits.json").read_text())["snap"]
    return {
        "snap": {"lines": [FNS + "Supplemental Nutrition Assistance Program"], "count": round(float(snap[s][0]) * 1000), "unit": "people", "asOf": f"fiscal {s}",
                 "average": {"amount": round(float(snap[s][1]), 2), "per": "month"}, "source": src("SNAP participation and costs", "supplemental-nutrition-assistance-program-snap"),
                 "note": "Average number of people helped in a month.", "trend": trend(snap, 0, 1000, "People helped in an average month"),
                 "breakdowns": [dict(b, asOf=who["asOf"], source=who["source"]) for b in who["breakdowns"]]},
        "wic": {"lines": [FNS + "Special Supplemental Nutrition Program for Women, Infants, and Children (WIC)"], "count": round(float(wic[w][0]) * 1000), "unit": "people", "asOf": f"fiscal {w}",
                "average": {"amount": round(float(wic[w][4]), 2), "per": "month"}, "source": src("WIC participation and costs", "wic-program"),
                "note": "Pregnant women, new mothers, babies and children under five. The average covers food only.", "trend": trend(wic, 0, 1000, "People helped in an average month"), "breakdowns": []},
        "school-lunch": {"lines": [FNS + "Child Nutrition Programs"], "count": round(float(lunch[l][3]) * 1e6), "unit": "children", "asOf": f"fiscal {l}", "rounded": True,
                         "source": src("National School Lunch Program", "child-nutrition-tables"), "note": "Children eating a school lunch on an average day. The budget line also pays for breakfast, child care and summer meals.",
                         "trend": trend(lunch, 3, 1e6, "Children eating school lunch"),
                         "breakdowns": [{"title": "By price paid", "rows": [["Free", round(float(lunch[l][0]) * 1e6)], ["Full price", round(float(lunch[l][2]) * 1e6)], ["Reduced price", round(float(lunch[l][1]) * 1e6)]]}]},
    }


def main():
    old = json.loads((OUT / "benefits.json").read_text())["programs"] if (OUT / "benefits.json").exists() else {}
    programs = dict(old, **json.loads((ROOT / "curated/benefits.json").read_text())["programs"])
    for source in (medicare, medicaid, marketplace, food):
        try:
            programs.update(source())
        except Exception as e:  # a source that is down keeps its last good numbers
            print(f"  failed: {source.__name__}: {e!r}")
            if not old:
                raise
    index = {line: key for key, p in programs.items() for line in p["lines"]}
    write("benefits.json", {"updated": datetime.date.today().isoformat(), "index": index, "programs": {k: {a: b for a, b in p.items() if a != "lines"} for k, p in programs.items()}})
    for k, p in programs.items():
        print(f"  {k:16} {p['count']:>12,} {p['unit']}, {p['asOf']}")


if __name__ == "__main__":
    main()
