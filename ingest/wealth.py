"""All federal taxes, including both halves of payroll tax, compared with growth in net worth, by income group.

ESTIMATE. No agency publishes this. Net worth growth is the average yearly change over the last five
full years in the Federal Reserve's Distributional Financial Accounts; tax is Treasury's 2025 table.
Households move between groups, and the Fed and Treasury define income groups slightly differently.
"""
import csv, io, json, zipfile
from common import ROOT, fetch, write

URL = "https://www.federalreserve.gov/releases/z1/dataviz/download/zips/dfa.zip"
# The last item lists the rows of Treasury's table that make up each Federal Reserve group.
NAMES = [("pct00to20", "0–20", "Lowest-income 20%", "d1 d2"), ("pct20to40", "20–40", "20th to 40th percentile", "d3 d4"), ("pct40to60", "40–60", "Middle 20%", "d5 d6"),
         ("pct60to80", "60–80", "60th to 80th percentile", "d7 d8"), ("pct80to99", "80–99", "80th to 99th percentile", "d9 p90 p95"), ("pct99to100", "Top 1", "Top 1% by income", "p99 p999")]


def main():
    z = zipfile.ZipFile(io.BytesIO(fetch(URL, timeout=90)))
    nw = {}
    for r in csv.DictReader(io.TextIOWrapper(z.open("dfa-income-levels.csv"))):
        nw.setdefault(r["Category"], {})[r["Date"]] = int(r["Net worth"]) / 1000  # $ billions
    end = max(d for d in nw["pct99to100"] if d.endswith("Q4"))
    start = f"{int(end[:4]) - 5}:Q4"
    tax = json.loads((ROOT / "curated/tax-distribution.json").read_text())["ota"]["groups"]
    groups = []
    for key, short, label, ids in NAMES:
        rows = [g for g in tax if g["id"] in ids.split()]
        paid = sum(g["tax"] for g in rows)
        parts = [round(sum(g["income"] * g["parts"][i] / 100 for g in rows), 1) for i in range(5)]
        growth = (nw[key][end] - nw[key][start]) / 5
        groups.append({"id": key, "short": short, "label": label, "netWorth": round(nw[key][end]), "growth": round(growth),
                       "tax": round(paid, 1), "parts": parts, "rate": round(paid / growth * 100, 1) if growth > 0 else None})
    write("wealth.json", {"start": start, "end": end, "groups": groups,
                          "source": {"title": "Federal Reserve, Distributional Financial Accounts", "url": "https://www.federalreserve.gov/releases/z1/dataviz/dfa/"}})
    for g in groups:
        print(g)


if __name__ == "__main__":
    main()
