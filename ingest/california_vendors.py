"""Who California departments paid, from the state's accounting system (FI$Cal).

About 1.4 GB of payment lines, republished monthly, so nothing is downloaded unless the files changed.
"""
import collections, csv, io, json, re, sys, time, urllib.request
from concurrent.futures import ProcessPoolExecutor
from common import OUT, UA, fetch, write

POINTER = "https://adwoutputfilesadlsstore.blob.core.windows.net/transparency/DepartmentVendorTransactionPointer/DepartmentVendorTransactionPointer.csv"
FLOOR = 250_000  # smaller totals can be payments to private individuals
SKIP = re.compile(r"single pay|^(confidential|multiple|various|one.?time|employee|payroll|state controller|do not use|redacted)", re.I)


def read(job):
    name, url = job
    code = name.split("_")[1]
    for attempt in range(3):
        try:
            got, what, first, last = collections.Counter(), collections.defaultdict(collections.Counter), "9", ""
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
                for row in csv.DictReader(io.TextIOWrapper(r, "utf-8-sig", errors="replace", newline="")):
                    v, amount = re.sub(r"\s+", " ", row["VENDOR_NAME"]).strip(), float(row["monetary_amount"] or 0)
                    if not v or SKIP.search(v):
                        continue
                    got[v] += amount
                    what[v][row["account_category"] if row["account_category"] != row["account_type"] else row["account_description"]] += abs(amount)
                    d = row["accounting_date"][:10]
                    first, last = min(first, d or first), max(last, d)
            top = [[v, round(a), what[v].most_common(1)[0][0]] for v, a in got.most_common(12) if a >= FLOOR]
            return code, {"from": first, "to": last, "vendors": top}
        except (OSError, csv.Error, ValueError) as e:
            err = e
            time.sleep(3)
    return code, f"{name}: {type(err).__name__} {err}"


def main():
    files = list(csv.DictReader(io.StringIO(fetch(POINTER).decode("utf-8-sig"))))
    year = max(re.search(r"_FY(\d\d)\.csv", f["FileName"])[1] for f in files)
    mine = [f for f in files if f["FileName"].endswith(f"_FY{year}.csv")]
    if len(mine) < 100:  # a new year has just begun
        year = f"{int(year) - 1:02}"
        mine = [f for f in files if f["FileName"].endswith(f"_FY{year}.csv")]
    stamp = {f["FileName"]: f"{f['UploadDate']} {f['FileSize']}" for f in mine}
    state = OUT / "states/ca/vendors.json"
    have = json.loads(state.read_text()) if state.exists() else {}
    if have.get("stamp") == stamp:
        print("vendors: no new files")
        return
    out, failed = {}, []
    with ProcessPoolExecutor(6) as pool:
        for code, r in pool.map(read, sorted(((f["FileName"], f["Download"]) for f in mine), key=lambda x: x[0])):
            if isinstance(r, str):
                failed.append(r)
            elif r["vendors"]:
                out[code] = r
    for x in failed:
        print("  failed", x)
    if len(failed) > 5:
        sys.exit("too many vendor files failed")
    for code, r in out.items():
        write(f"states/ca/vendors/{code}.json", r)
    write("states/ca/vendors.json", {"fiscalYear": 2000 + int(year), "departments": sorted(out), "stamp": stamp if not failed else {}})
    print(f"vendors: {len(out)} departments, fiscal 20{year}")


if __name__ == "__main__":
    main()
