"""California bills that passed at least one house, with every member's floor votes.

The Legislature publishes its whole database as one zip of up to 1.3 GB. We read only the parts we need.
"""
import collections, datetime, io, json, re, struct, sys, urllib.request, zipfile, zlib
from concurrent.futures import ThreadPoolExecutor
import xml.etree.ElementTree as ET
from common import OUT, UA, fetch, write

HOST = "https://downloads.leginfo.legislature.ca.gov/pubinfo_{}.zip"
SITE = "https://leginfo.legislature.ca.gov/faces/"
HOUSES = {"AFLOOR": "Assembly", "SFLOOR": "Senate"}
DIR = "states/ca/bills"


class Remote(io.RawIOBase):
    """A seekable view of a remote file, read with range requests."""
    def __init__(self, url):
        self.url, self.at = url, 0
        with urllib.request.urlopen(urllib.request.Request(url, method="HEAD", headers=UA), timeout=60) as r:
            self.size = int(r.headers["Content-Length"])

    readable = seekable = lambda self: True
    tell = lambda self: self.at

    def seek(self, to, whence=0):
        self.at = [to, self.at + to, self.size + to][whence]
        return self.at

    def part(self, start, length):
        data = fetch(self.url, extra={"Range": f"bytes={start}-{min(start + length, self.size) - 1}"})
        if len(data) > length:
            raise OSError("the server ignored the range request")
        return data

    def readinto(self, b):
        if self.at >= self.size:
            return 0
        data = self.part(self.at, len(b))
        b[:len(data)] = data
        self.at += len(data)
        return len(data)


class Archive:
    def __init__(self, year):
        self.file = Remote(HOST.format(year))
        self.zip = zipfile.ZipFile(io.BufferedReader(self.file, 1 << 20))

    def table(self, name):
        rows = self.zip.read(f"{name}.dat").decode("utf-8", "replace").split("\n")
        return [[None if c == "NULL" else c.strip("`") for c in r.split("\t")] for r in rows if r]

    def text(self, name):
        """One small member in one request, safe to call from many threads."""
        i = self.zip.getinfo(name)
        raw = self.file.part(i.header_offset, i.compress_size + 30 + len(name) + 300)
        n, extra = struct.unpack("<HH", raw[26:30])
        body = raw[30 + n + extra:][:i.compress_size]
        if len(body) < i.compress_size:
            raise OSError(f"short read for {name}")
        return (zlib.decompress(body, -15) if i.compress_type else body).decode("utf-8", "replace")


def clean(s):
    return re.sub(r"\s+", " ", s or "").strip()


def digest(xml):
    root = ET.fromstring(xml)
    d = next((e for e in root.iter() if e.tag.endswith("DigestText")), None)
    if d is None:
        return []
    ps = [clean("".join(p.itertext())) for p in d.iter() if p.tag.endswith("}p")]
    return [p for p in ps if p]


def steps_of(history):
    out = []
    for when, text in history:
        step = None
        if re.search(r"\bPassed\b", text) and text.startswith("Read"):
            to = re.search(r"Ordered to the (Senate|Assembly)", text)
            step = {"Senate": "house", "Assembly": "senate"}[to[1]] if to else None
        elif re.search(r"(Senate|Assembly) amendments concurred in", text):
            step = "house" if "Senate amendments concurred" in text else "senate"
        elif text.startswith("Enrolled and presented to the Governor"):
            step = "president"
        elif text.startswith("Vetoed by"):
            step = "vetoed"
        elif text.startswith("Chaptered by Secretary of State"):
            step = "law"
        elif text.startswith("Action rescinded whereby the bill was read third time, passed") and out:
            out.pop()
        if step:
            out.append({"step": step, "date": when, "text": text})
    return out


def session(year, over, old):
    z = Archive(year)
    key = f"{year}{year + 1}"
    bills = {b[0]: b for b in z.table("BILL_TBL") if b[3] in ("AB", "SB")}
    history = collections.defaultdict(list)
    for h in sorted(z.table("BILL_HISTORY_TBL"), key=lambda h: (h[2], int(h[6] or 0))):
        if h[0] in bills:
            history[h[0]].append((h[2][:10], clean(h[3])))
    steps = {i: steps_of(history[i]) for i in bills}
    moved = [i for i in bills if steps[i]]
    versions = {v[0]: v for v in z.table("BILL_VERSION_TBL")}
    roster, people = [], {}
    for m in z.table("LEGISLATOR_TBL"):
        if m[4]:
            people[({"A": "AFLOOR", "S": "SFLOOR"}[m[3]], m[4])] = len(roster)
            roster.append([clean(f"{m[5] or ''} {m[6] or ''}"), {"DEM": "D", "REP": "R"}.get(m[11], "I"), str(int(m[0][2:]))])

    def person(house, name):
        if (house, name) not in people:  # a member's listed name can change mid-session
            near = [i for (h, n), i in people.items() if h == house and n.startswith(name + " ")]
            if len(near) == 1:
                people[(house, name)] = near[0]
            else:
                people[(house, name)] = len(roster)
                roster.append([name, "?", ""])
        return people[(house, name)]
    cast = collections.defaultdict(dict)
    for d in z.table("BILL_DETAIL_VOTE_TBL"):
        if d[1] in HOUSES and d[0] in bills:
            cast[(d[0], d[1], d[3], d[4], d[6])][person(d[1], d[2])] = {"AYE": "Y", "NOE": "N"}.get(d[5], "-")
    votes, off = collections.defaultdict(list), 0
    for v in z.table("BILL_SUMMARY_VOTE_TBL"):
        if v[1] not in HOUSES or v[0] not in bills:
            continue
        c, yes, no = cast.get((v[0], v[1], v[2], v[3], v[4]), {}), int(v[5]), int(v[6])
        if collections.Counter(c.values())["Y"] != yes or collections.Counter(c.values())["N"] != no:
            off += 1
            continue
        what = [clean(x) for x in re.split(r"</?BR/?>", v[13] or "") if clean(x)]
        question = next((x for x in what if re.search(r"reading|concur|consent|veto|urgency|reconsider|rule|motion|table|amend", x, re.I)), "Floor vote")
        by = collections.defaultdict(lambda: [0, 0])
        for i, p in c.items():
            if p != "-":
                by[roster[i][1]][p == "N"] += 1
        votes[v[0]].append({"id": f"{v[0]}-{v[1][0]}-{v[4]}-{v[3]}", "chamber": HOUSES[v[1]], "question": question, "result": {"(PASS)": "Passed", "(FAIL)": "Failed"}.get(v[8], "Recorded"),
                            "date": v[2][:10], "url": f"{SITE}billVotesClient.xhtml?bill_id={v[0]}", "yes": yes, "no": no, "byParty": dict(by), "cast": {p: [i for i, q in c.items() if q == p] for p in "YN-"}})
    authors = collections.defaultdict(list)
    for a in z.table("BILL_VERSION_AUTHORS_TBL"):
        if a[4] == "LEAD_AUTHOR" and len(authors[a[0]]) < 3:
            authors[a[0]].append((a[2], a[3]))
    vetoes = {v[0]: v[2] for v in z.table("VETO_MESSAGE_TBL")} if "VETO_MESSAGE_TBL.dat" in z.zip.namelist() else {}
    print(f"{key}: {len(bills)} bills, {len(moved)} passed a house, {sum(map(len, votes.values()))} floor votes, {off} left out because members do not match the total", flush=True)

    def one(i):
        b = bills[i]
        v = versions.get(b[10])
        f = OUT / DIR / f"{i}.json"
        have = json.loads(f.read_text()) if f.exists() else {}
        same = have.get("version") == b[10]
        text = have["summary"]["text"] if same and have.get("summary") else digest(z.text(v[14])) if v and v[14] else []
        veto = have.get("veto") or (paragraphs(z.text(vetoes[i])) if i in vetoes else None)
        s = steps[i]
        names = {x["step"] for x in s}
        stage = "law" if "law" in names else "vetoed" if "vetoed" in names else "expired" if over else "president" if "president" in names else "both" if {"house", "senate"} <= names else "house" if "house" in names else "senate"
        lead = authors.get(b[10]) or [(None, "a committee")]
        who = [roster[people[k]] if (k := ({"ASSEMBLY": "AFLOOR", "SENATE": "SFLOOR"}.get(h), n)) in people else [n, None, None] for h, n in lead]
        vs = sorted(votes[i], key=lambda x: (x["date"], x["id"]), reverse=True)
        when, last = history[i][-1]
        r = {"id": i, "version": b[10], "congress": year, "number": f"{b[3]} {b[4]}", "title": clean(v[6]).rstrip(".") if v and v[6] else f"{b[3]} {b[4]}",
             "url": f"{SITE}billNavClient.xhtml?bill_id={i}", "introduced": history[i][0][0], "topic": None, "stage": stage, "law": f"Chapter {b[8]}, Statutes of {b[6]}" if stage == "law" and b[8] else None,
             "sponsor": {"name": " and ".join(", ".join(w[0] for w in who).rsplit(", ", 1)), **({"party": who[0][1], "state": f"district {who[0][2]}"} if len(who) == 1 and who[0][1] else {})}, "cosponsors": 0,
             "latest": {"date": when, "text": last[:400]}, "steps": [dict(x, text=x["text"][:300]) for x in s],
             "summary": {"of": clean(v[4]), "date": v[3][:10], "text": text[:60]} if text else None, "cbo": [], "votes": vs, "names": [], "outdated": False, "sections": None,
             "veto": veto, "money": {"spends": v[8] == "Yes", "reviewed": v[9] == "Yes", "tax": v[13] == "Yes"} if v else None}
        write(f"{DIR}/{i}.json", r)
        main = next((x for x in vs if x["result"] == "Passed"), vs[0] if vs else None)
        say = [p for p in text if re.match(r"(\(\d+\) )?This bill", p)]
        lead = (say or text or [""])[0]
        lead = re.sub(r"^\(\d+\) ", "", lead)
        return {"id": i, "congress": year, "number": r["number"], "title": r["title"], "topic": None, "stage": stage, "date": s[-1]["date"], "lead": lead if len(lead) <= 220 else lead[:220].rsplit(" ", 1)[0].rstrip(".,;:") + "…",
                "cbo": False, "weight": max((x["no"] for x in vs if x["result"] == "Passed"), default=0), "ceremonial": False, "scheduled": False, "vote": {k: main[k] for k in ("chamber", "yes", "no", "byParty")} if main else None}
    failed = []

    def safe(i):
        try:
            return one(i)
        except Exception as e:
            failed.append(f"{i}: {type(e).__name__} {e}")
            return old.get(i)
    with ThreadPoolExecutor(12) as pool:
        rows = [r for r in pool.map(safe, moved) if r]
    for x in failed[:10]:
        print("  failed", x)
    if len(failed) > max(10, len(moved) / 20):
        sys.exit("too many bills failed")
    write(f"states/ca/roster-{year}.json", roster)
    return rows, len(bills)


def paragraphs(xml):
    """Governor's veto messages are small HTML or XML pages."""
    body = re.sub(r"(?s)<(style|script|head).*?</\1>", "", xml)
    ps = [clean(re.sub(r"<[^>]+>", " ", p)) for p in re.split(r"</p>|<br\s*/?>|</div>", body, flags=re.I)]
    return [p.replace("&nbsp;", " ").replace("&#160;", " ").replace("&amp;", "&") for p in ps if len(p) > 25][:12]


def main():
    today = datetime.date.today()
    year = today.year if today.year % 2 else today.year + 1 if today.month == 12 else today.year - 1
    f = OUT / "states/ca/bills.json"
    old = {r["id"]: r for r in json.loads(f.read_text())["bills"]} if f.exists() else {}
    rows, sizes = [], {}
    # The governor's last signatures land just before a session's files close, so read the last one for a while too.
    for y in [year] + ([year - 2] if today < datetime.date(year, 3, 1) or not any(r["congress"] == year - 2 for r in old.values()) else []):
        got, sizes[y] = session(y, y < year, old)
        rows += got
    rows += [r for r in old.values() if r["congress"] not in sizes]
    main_year = year if sum(r["congress"] == year for r in rows) >= 100 else year - 2  # a new session has little to show at first
    filed = sizes.get(main_year) or json.loads(f.read_text())["filed"]
    rows.sort(key=lambda r: (r["date"], r["weight"], r["id"]), reverse=True)
    write("states/ca/bills.json", {"updated": today.isoformat(), "congress": main_year, "ends": f"{main_year + 1}-11-30", "filed": filed, "scheduleWeek": None, "bills": rows})
    print(f"california bills: {len(rows)}; {dict(collections.Counter((r['congress'], r['stage']) for r in rows))}")


if __name__ == "__main__":
    main()
