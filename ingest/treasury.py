"""Builds the budget and revenue trees from the Monthly Treasury Statement."""
import re, sys
from common import fetch_json, write
from crosswalk import FUNCTIONS, SHORT

API = "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/mts/"


def num(v):
    return None if v in (None, "null", "") else float(v)


def rows(table, date):
    r = fetch_json(f"{API}{table}?filter=record_date:eq:{date}&page%5Bsize%5D=2000")["data"]
    return sorted(r, key=lambda x: int(x["src_line_nbr"]))


def clean(s):
    return re.sub(r"\s+", " ", s).strip().rstrip(":").strip()


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def short(s):
    """Department of the Treasury -> Treasury. The path keeps the official name."""
    s = s.replace("--Military Programs", "").replace("--", ": ")
    return re.sub(r"^Department of (the )?(?=[A-Z])", "", s)


def total(n, k):
    return sum(total(c, k) for c in n["children"]) if n.get("children") else (n.get(k) or 0)


def finish(n):
    """Drop empty lines, set subtotals from children, give siblings unique ids, sort by size."""
    if "children" in n:
        n["children"] = [finish(c) for c in n["children"]]
        n["children"] = [c for c in n["children"] if c["amount"] or c["prior"]]
        if not n["children"]:
            del n["children"]
        else:
            n["amount"], n["prior"] = total(n, "amount"), total(n, "prior")
            n["children"].sort(key=lambda c: -c["amount"])
            seen = {}
            for c in n["children"]:
                base = slug(c["name"])
                seen[base] = seen.get(base, 0) + 1
                c["id"] = base if seen[base] == 1 else f"{base}-{seen[base]}"
    n["amount"], n["prior"] = round(n.get("amount") or 0), round(n.get("prior") or 0)
    return n


def nest(data, cur, pri):
    """Tree from parent ids. T rows are printed subtotals: used to verify, never as leaves."""
    nodes, roots, checks = {}, [], []
    for r in data:
        if r["data_type_cd"] == "T":
            checks.append((r["parent_id"], clean(r["classification_desc"]), num(r[cur])))
            continue
        name = clean(r["classification_desc"])
        n = {"name": short(name), "amount": num(r[cur]) or 0, "prior": num(r[pri]) or 0}
        nodes[r["classification_id"]] = n
        parent = nodes.get(r["parent_id"])
        if parent:
            if "children" not in parent:
                parent["children"] = []
                if parent["amount"] or parent["prior"]:  # a line that is also a parent, e.g. Peace Corps
                    parent["children"].append({"name": "Program spending", "path": f"{parent['path']} > Program spending",
                                               "amount": parent["amount"], "prior": parent["prior"]})
            parent["children"].append(n)
            n["path"] = f"{parent['path']} > {name}"
        else:
            roots.append(n)
            n["path"] = name
    return nodes, roots, checks


def agency_tree(date):
    data = rows("mts_table_5", date)
    end = next(i for i, r in enumerate(data) if clean(r["classification_desc"]) == "Total Outlays")
    grand, grand_prior = num(data[end]["current_fytd_net_outly_amt"]), num(data[end]["prior_fytd_net_outly_amt"])
    nodes, roots, checks = nest(data[:end], "current_fytd_net_outly_amt", "prior_fytd_net_outly_amt")
    # Only agency-level printed totals are checked: lower subtotals carry the parent they sit in.
    top = {id(r): r for r in roots}
    for pid, name, val in checks:
        n = nodes.get(pid)
        if n and id(n) in top and val is not None and abs(total(n, "amount") - val) > 5e6:
            sys.exit(f"{date}: {name} children sum to {total(n, 'amount'):,.0f}, Treasury prints {val:,.0f}")
    if abs(sum(total(r, "amount") for r in roots) - grand) > 5e6:
        sys.exit(f"{date}: agencies do not sum to total outlays")
    return roots, grand, grand_prior


def official(n):
    return n["path"].split(" > ")[-1]


def match(roots, path):
    level = roots
    for i, seg in enumerate(path.split(" > ")):
        hit = [n for n in level if (official(n).startswith(seg[:-1]) if seg.endswith("*") else official(n) == seg)]
        if i == len(path.split(" > ")) - 1:
            return hit
        level = [c for n in hit for c in n.get("children", [])]


def copy(n, name=None):
    c = dict(n, name=name or n["name"])
    if n.get("children"):
        c["children"] = [copy(k) for k in n["children"]]
    return c


def leaves(n):
    return [x for c in n["children"] for x in leaves(c)] if n.get("children") else [n["path"]]


def purpose_tree(date, roots):
    data = rows("mts_table_9", date)
    start = next(i for i, r in enumerate(data) if clean(r["classification_desc"]) == "Net Outlays")
    out, claimed, report = [], set(), []
    for r in data[start + 1:]:
        fn = clean(r["classification_desc"])
        if fn == "Total":
            break
        amount, prior = num(r["current_fytd_rcpt_outly_amt"]) or 0, num(r["prior_fytd_rcpt_outly_amt"]) or 0
        if fn not in FUNCTIONS:
            sys.exit(f"Treasury added an unknown budget function: {fn}")
        kids = []
        for label, paths in FUNCTIONS[fn].items():
            found = [n for p in paths for n in match(roots, p)]
            if not found:
                print(f"  warning {date}: nothing matches {fn} / {label}")
                continue
            for n in found:
                for leaf in leaves(n):
                    if leaf in claimed and "Refundable Premium" not in leaf:
                        sys.exit(f"double counted: {leaf}")
                    claimed.add(leaf)
            kids.append(copy(found[0], label) if len(found) == 1 else
                        {"name": label, "path": f"{fn} > {label}", "children": [copy(n) for n in found]})
        gap, gap_prior = amount - sum(total(k, "amount") for k in kids), prior - sum(total(k, "prior") for k in kids)
        kids.append({"name": "Not itemized", "path": f"{fn} > Not itemized", "residual": True, "amount": gap, "prior": gap_prior})
        report.append((fn, amount, gap))
        out.append({"name": SHORT.get(fn, fn), "official": fn, "path": fn, "children": kids})
    return out, report


def revenue_tree(date):
    data = rows("mts_table_4", date)
    end = next(i for i, r in enumerate(data) if clean(r["classification_desc"]) == "Total -- Receipts")
    grand = num(data[end]["current_fytd_net_rcpt_amt"])
    _, roots, _ = nest(data[:end], "current_fytd_net_rcpt_amt", "prior_fytd_net_rcpt_amt")
    ind = next(r for r in roots if r["name"] == "Individual Income Taxes")
    t = next(r for r in data if clean(r["classification_desc"]) == "Total -- Individual Income Taxes")
    # Refunds are reported only for the total, so withheld and other payments are shown gross.
    gross = {clean(r["classification_desc"]): r for r in data[1:4]}
    kids = [{"name": label, "path": f"Individual Income Taxes > {label}", "amount": num(gross[k]["current_fytd_gross_rcpt_amt"]) or 0,
             "prior": num(gross[k]["prior_fytd_gross_rcpt_amt"]) or 0}
            for k, label in (("Withheld", "Withheld from paychecks"), ("Other", "Paid directly by filers"))]
    net, netp = num(t["current_fytd_net_rcpt_amt"]), num(t["prior_fytd_net_rcpt_amt"])
    kids.append({"name": "Refunds", "path": "Individual Income Taxes > Refunds",
                 "amount": net - sum(k["amount"] for k in kids), "prior": netp - sum(k["prior"] for k in kids)})
    ind["children"] = kids
    si = next(r for r in roots if r["name"].startswith("Social Insurance"))
    flat = []
    for c in si["children"]:
        flat += c["children"] if c["name"] == "Employment and General Retirement" else [c]
    si["children"] = flat
    si["name"] = "Payroll Taxes"
    ren = {"Federal Old-Age and Survivors Insurance Trust Fund": "Social Security: retirement", "Federal Disability Insurance Trust Fund": "Social Security: disability",
           "Federal Hospital Insurance Trust Fund": "Medicare hospital insurance", "Customs Duties": "Tariffs", "Corporation Income Taxes": "Corporate Income Taxes",
           "Deposit of Earnings, Federal Reserve System": "Federal Reserve earnings", "Other Retirement": "Federal employees' retirement contributions"}
    for n in roots + flat + [c for r in roots for c in r.get("children", [])]:
        n["name"] = ren.get(n["name"], n["name"])
    if abs(sum(total(r, "amount") for r in roots) - grand) > 5e6:
        sys.exit(f"{date}: receipts do not sum to total")
    return roots


def period(date, label):
    roots, _, _ = agency_tree(date)
    purpose, report = purpose_tree(date, roots)
    fy = int(date[:4]) + (date[5:7] >= "10")
    root = lambda name, kids: finish({"name": name, "path": name, "children": kids})
    out = {"asOf": date, "fiscalYear": fy, "label": label,
           "purpose": root("All spending", purpose), "agency": root("All spending", [copy(r) for r in roots]),
           "revenue": root("All revenue", revenue_tree(date))}
    assert abs(out["purpose"]["amount"] - out["agency"]["amount"]) < 5e6, "purpose and agency totals differ"
    return out, report


def main():
    latest = fetch_json(API + "mts_table_9?sort=-record_date&page%5Bsize%5D=1&fields=record_date")["data"][0]["record_date"]
    y, m = int(latest[:4]), int(latest[5:7])
    full = f"{y if m >= 9 else y - 1}-09-30"
    out, report = period(full, "Full year")
    print(f"FY{out['fiscalYear']}  function / official $B / not itemized $B")
    for fn, a, g in report:
        print(f"  {fn[:44]:44} {a / 1e9:9.1f} {g / 1e9:8.1f}")
    periods = [out]
    if latest != full:
        periods.append(period(latest, "Year to date")[0])
    write("treasury.json", {"periods": periods})


if __name__ == "__main__":
    main()
