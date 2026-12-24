"""Revenue, spending and taxes of all 50 states, from the Census Bureau's annual surveys.

Census recasts every state's books into one set of categories, so states can be compared.
"General" totals leave out pensions, unemployment insurance, utilities and liquor stores, as Census does.
"""
import collections, datetime, io, json, re, urllib.error, zipfile
from common import OUT, fetch, slug, write, xlsx

BASE = "https://www2.census.gov/programs-surveys/"
STATES = dict(x.split(":") for x in "01:Alabama|02:Alaska|04:Arizona|05:Arkansas|06:California|08:Colorado|09:Connecticut|10:Delaware|12:Florida|13:Georgia|15:Hawaii|16:Idaho|17:Illinois|18:Indiana|19:Iowa|20:Kansas|21:Kentucky|22:Louisiana|23:Maine|24:Maryland|25:Massachusetts|26:Michigan|27:Minnesota|28:Mississippi|29:Missouri|30:Montana|31:Nebraska|32:Nevada|33:New Hampshire|34:New Jersey|35:New Mexico|36:New York|37:North Carolina|38:North Dakota|39:Ohio|40:Oklahoma|41:Oregon|42:Pennsylvania|44:Rhode Island|45:South Carolina|46:South Dakota|47:Tennessee|48:Texas|49:Utah|50:Vermont|51:Virginia|53:Washington|54:West Virginia|55:Wisconsin|56:Wyoming".split("|"))
CODES = dict(zip(STATES, "al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy".split()))
OUTSIDE = {"90", "91", "92", "93", "94"}  # liquor stores and utilities
SPEND = "EFGIJKLMNOPQRS"
PURPOSES = {
    "K-12 schools": ["12"], "Colleges and universities": ["16", "18", "19"], "Other education": ["21"], "Medicaid and public assistance": ["77", "79"],
    "Hospitals": ["36"], "Public health": ["32"], "Highways": ["44", "45"], "Prisons and corrections": ["04", "05"], "Police": ["62"],
    "Parks and natural resources": ["59", "61"], "Courts and administration": ["23", "25", "29", "31"], "Housing and community development": ["50"],
    "General aid to local governments": ["30"], "Safety inspection and regulation": ["66"], "Unemployment offices": ["22"], "Veterans’ services": ["85"],
    "Sewers, waste and water": ["80", "81", "87"], "Airports": ["01"], "Libraries": ["52"],
}
HOW = [("Sent to local governments", "MNQR"), ("Run directly by the state", "E"), ("Construction and equipment", "FGK"), ("Aid paid to people", "J"), ("Paid to the federal government", "LS")]
TAXES = [
    ("Income taxes", [("Personal income tax", "T40"), ("Corporate income tax", "T41")]),
    ("Sales taxes", [("General sales tax", "T09"), ("Fuel tax", "T13"), ("Insurance premiums tax", "T12"), ("Tobacco tax", "T16"), ("Alcohol tax", "T10"), ("Utilities tax", "T15"), ("Betting on races", "T14"), ("Gambling and amusements tax", "T11"), ("Sports betting tax", "T18"), ("Other sales taxes", "T19")]),
    ("Licenses", [("Vehicle licenses", "T24"), ("Driver licenses", "T25"), ("Business and professional licenses", "T28"), ("Corporation licenses", "T22"), ("Public utility licenses", "T27"), ("Hunting and fishing licenses", "T23"), ("Alcohol licenses", "T20"), ("Amusement licenses", "T21"), ("Other licenses", "T29")]),
    ("Property tax", [("Property tax", "T01")]),
    ("Other taxes", [("Oil, gas and mining (severance) tax", "T53"), ("Estate and gift tax", "T50"), ("Property transfer and documents tax", "T51"), ("All other taxes", "T99")]),
]
AID = {"21": "Education", "22": "Unemployment offices", "30": "General support", "42": "Health and hospitals", "46": "Highways", "50": "Housing", "59": "Natural resources", "79": "Medicaid and public assistance", "80": "Sewers", "89": "Other", "01": "Airports"}
FEES = {"18": "College tuition", "16": "College housing and dining", "36": "Hospital charges", "45": "Tolls", "44": "Road charges", "89": "Other charges"}
OTHER = {"20": "Interest earned", "95": "Lottery profit", "30": "Fines", "40": "Rents", "41": "Royalties", "50": "Private donations", "01": "Special assessments", "11": "Property sales"}


def node(name, now, before, kids=None):
    return {"id": slug(name), "name": name, "amount": now, "prior": before, **({"children": kids} if kids else {})}


def group(name, kids):
    kids = sorted((k for k in kids if k["amount"] or k["prior"]), key=lambda k: -k["amount"])
    total = [sum(k[f] for k in kids) for f in ("amount", "prior")]
    # A lone child that repeats its parent would be a click to nowhere.
    return node(name, *total, kids if len(kids) > 1 else None)


def paths(n, at=""):
    n["path"] = f"{at} > {n['name']}" if at else n["name"]
    for k in n.get("children", []):
        paths(k, n["path"])
    return n


def finances(year):
    z = zipfile.ZipFile(io.BytesIO(fetch(f"{BASE}gov-finances/tables/{year}/{year}_Individual_Unit_Files.zip", timeout=120)))
    out = collections.defaultdict(collections.Counter)
    for line in z.read(next(n for n in z.namelist() if n.endswith("statetypepu.txt"))).decode("latin-1").splitlines():
        if len(line) > 20 and line[2] == "2":  # state governments only
            out[line[:2]][line[4:7]] = int(line[8:20]) * 1000
    return out


def taxes(year):
    rows = xlsx(fetch(f"{BASE}stc/tables/{year}/FY{year}-STC-Detailed-Table-Transposed.xlsx"))
    head = next(r for r in rows if r and r[0] == "Tax Type")[2:]
    out = {s: {} for s in STATES.values()}
    for r in rows:
        if len(r) > 40 and re.fullmatch(r"T[A0-9]\d", r[1]):
            for s, v in zip(head, r[2:]):
                if s in out:
                    out[s][r[1]] = int(float(v)) * 1000 if re.fullmatch(r"-?[\d.]+", v) else 0
    return out


def newest(load, first):
    for y in range(first, first - 5, -1):
        try:
            return y, load(y), load(y - 1)
        except (urllib.error.HTTPError, StopIteration):
            continue
    raise SystemExit("no Census files found")


def population():
    y = datetime.date.today().year
    for end in (y, y - 1):
        try:
            rows = xlsx(fetch(f"{BASE}popest/tables/2020-{end}/state/totals/NST-EST{end}-POP.xlsx"))
        except urllib.error.HTTPError:
            continue
        years = next([int(v) for v in r] for r in rows if r and r[0] == "2020")
        return {r[0].lstrip("."): dict(zip(years, map(int, r[2:]))) for r in rows if r and r[0].startswith(".")}
    raise SystemExit("no population file")


def tax_tree(name, now, before):
    pick = lambda c, t: [node(n, now.get(c_, 0), before.get(c_, 0)) for n, c_ in t]
    return group(name, [group(g, pick(None, items)) for g, items in TAXES])


def shape():
    """State outlines as SVG paths, from the Census-derived US Atlas file (already projected to 975 by 610)."""
    f = OUT / "states-map.json"
    if f.exists():
        return
    t = json.loads(fetch("https://cdn.jsdelivr.net/npm/us-atlas@3/states-albers-10m.json"))
    (sx, sy), (tx, ty) = t["transform"]["scale"], t["transform"]["translate"]
    arcs = []
    for a in t["arcs"]:
        x = y = 0
        pts = []
        for dx, dy in a:
            x, y = x + dx, y + dy
            pts.append((round(x * sx + tx, 1), round(y * sy + ty, 1)))
        arcs.append(pts)
    out = {}
    for g in t["objects"]["states"]["geometries"]:
        if g["id"] not in CODES:
            continue
        d = ""
        for poly in g["arcs"] if g["type"] == "MultiPolygon" else [g["arcs"]]:
            for ring in poly:
                pts = []
                for i in ring:
                    pts += (arcs[i] if i >= 0 else arcs[~i][::-1])[1 if pts else 0:]
                keep = [p for i, p in enumerate(pts) if not i or p != pts[i - 1]]
                if len(keep) > 3:
                    d += "M" + "L".join(f"{x:g},{y:g}" for x, y in keep) + "Z"
        out[CODES[g["id"]]] = d
    write("states-map.json", out)


def main():
    year = datetime.date.today().year
    fy, now, before = newest(finances, year)
    ty, tnow, tbefore = newest(taxes, year)
    people, rows = population(), []
    for f, name in STATES.items():
        a, b, code = now[f], before[f], CODES[f]
        both = lambda test: tuple(sum(v for k, v in c.items() if k[1:].isdigit() and test(k)) for c in (a, b))
        used, kids = set(), []
        for p, nums in PURPOSES.items():
            used |= set(nums)
            kids.append(group(p, [node(h, *both(lambda k: k[0] in letters and k[1:] in nums)) for h, letters in HOW]))
        kids.append(node("Interest on debt", a["I89"], b["I89"]))
        kids.append(group("Everything else", [node(h, *both(lambda k: k[0] in letters and k[1:] not in used | OUTSIDE)) for h, letters in HOW]))
        spending = paths(group("All spending", kids))
        lines = lambda letter, names, rest: [node(n, a[letter + c], b[letter + c]) for c, n in names.items()] + [node(rest, *both(lambda k: k[0] == letter and k[1:] not in set(names) | OUTSIDE))]
        revenue = paths(group("All revenue", [
            tax_tree("Taxes", a, b), group("Federal aid", lines("B", AID, "Other aid")), group("Fees and charges", lines("A", FEES, "Other fees")),
            group("Interest, lottery and other", lines("U", OTHER, "Everything else")), node("From local governments", *both(lambda k: k[0] in "CD"))]))
        tax = paths(tax_tree("All state taxes", tnow[name], tbefore[name]))
        write(f"states/{code}.json", {"code": code, "name": name, "fiscalYear": fy, "taxYear": ty, "spending": spending, "revenue": revenue, "taxes": tax})
        rows.append({"code": code, "name": name, "people": people[name][fy], "taxPeople": people[name].get(ty) or people[name][fy], "spending": spending["amount"], "spendingPrior": spending["prior"],
                     "revenue": revenue["amount"], "revenuePrior": revenue["prior"], "taxes": tax["amount"], "taxesPrior": tax["prior"], "taxTotalPublished": tnow[name]["T00"],
                     "generalPublished": sum(v for k, v in a.items() if k[1:].isdigit() and k[0] in SPEND and k[1:] not in OUTSIDE)})
    shape()
    write("states.json", {"fiscalYear": fy, "taxYear": ty, "updated": datetime.date.today().isoformat(), "states": sorted(rows, key=lambda r: -r["people"])})
    print(f"states: 50 for fiscal {fy}, taxes {ty}")


if __name__ == "__main__":
    main()
