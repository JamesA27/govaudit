"""Federal income tax compared with growth in net worth, by income group.

ESTIMATE. No agency publishes this. Net worth growth is the average yearly change over the last five
full years in the Federal Reserve's Distributional Financial Accounts; tax is Treasury's 2025 table.
Households move between groups, and the Fed and Treasury define income groups slightly differently.
"""
import csv, io, json, zipfile
from common import ROOT, fetch, write

URL = "https://www.federalreserve.gov/releases/z1/dataviz/download/zips/dfa.zip"
NAMES = [("pct00to20", "0–20", "Lowest-income 20%"), ("pct20to40", "20–40", "20th to 40th percentile"), ("pct40to60", "40–60", "Middle 20%"),
         ("pct60to80", "60–80", "60th to 80th percentile"), ("pct80to99", "80–99", "80th to 99th percentile"), ("pct99to100", "Top 1", "Top 1% by income")]


def main():
    z = zipfile.ZipFile(io.BytesIO(fetch(URL, timeout=90)))
    nw = {}
    for r in csv.DictReader(io.TextIOWrapper(z.open("dfa-income-levels.csv"))):
        nw.setdefault(r["Category"], {})[r["Date"]] = int(r["Net worth"]) / 1000  # $ billions
    end = max(d for d in nw["pct99to100"] if d.endswith("Q4"))
    start = f"{int(end[:4]) - 5}:Q4"
    tax = json.loads((ROOT / "curated/tax-distribution.json").read_text())["incomeTaxByWealthGroup"]
    groups = []
    for key, short, label in NAMES:
        growth = (nw[key][end] - nw[key][start]) / 5
        groups.append({"id": key, "short": short, "label": label, "netWorth": round(nw[key][end]), "growth": round(growth),
                       "tax": tax[key], "rate": round(tax[key] / growth * 100, 1) if growth > 0 else None})
    write("wealth.json", {"start": start, "end": end, "groups": groups,
                          "source": {"title": "Federal Reserve, Distributional Financial Accounts", "url": "https://www.federalreserve.gov/releases/z1/dataviz/dfa/"}})
    for g in groups:
        print(g)


if __name__ == "__main__":
    main()
