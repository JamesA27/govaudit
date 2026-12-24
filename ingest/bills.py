"""Bills that moved: enacted, sent to the president, passed a chamber, scheduled, or voted on.

Most of the ~20,000 measures filed in a Congress never leave committee, so they are not listed.
Bill records come from GovInfo's bulk files, the same data as Congress.gov, but a day or two behind.
If CONGRESS_API_KEY is set, the newest actions are added from the live API.
"""
import collections, datetime, html, io, json, os, re, sys, urllib.error, zipfile
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from common import OUT, fetch, fetch_json, write

TYPES = {"HR": ("hr", "H.R.", "house-bill"), "S": ("s", "S.", "senate-bill"), "HJRES": ("hjres", "H.J.Res.", "house-joint-resolution"), "SJRES": ("sjres", "S.J.Res.", "senate-joint-resolution")}
# Action codes are the Library of Congress's own.
PASS_H, PASS_S = {"8000"}, {"17000"}
LAW = re.compile(r"Became (Public|Private) Law")
CEREMONIAL = re.compile(r"designate the (facility|community-based|medical center|Department of Veterans|clinic|outpatient)|to (name|rename|redesignate) the |(re)?appointment of .* citizen regent|commemorative coin|Congressional Gold Medal|VA Clinic|Post Office (Building|Designation)", re.I)


def congress_on(day):
    y = day.year if (day.month, day.day) >= (1, 3) else day.year - 1
    return (y - 1789) // 2 + 1


def clean(s):
    return re.sub(r"\bU\. S\.", "U.S.", re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or "")))).strip()


def paragraphs(s):
    """Official summary as plain paragraphs. HTML is dropped here so the site never renders it."""
    parts = [re.sub(r" ([.,;:)])", r"\1", clean(p)) for p in re.split(r"</p>|</li>|<br\s*/?>", s or "")]
    return [p for p in parts if p]


def bill_id(congress, kind, number):
    return f"{congress}-{TYPES[kind][0]}-{number}"


def parse_ref(text):
    """'Senate Amendment to H.R. 4931' -> ('HR', '4931'). The bill is the last thing named."""
    hit = re.findall(r"(H\.?\s*J\.?\s*Res\.?|S\.?\s*J\.?\s*Res\.?|H\.?\s*R\.?(?!\s*es)|(?<![A-Za-z.])S\.?)\s*(\d+)", text)
    return (re.sub(r"[^A-Z]", "", hit[-1][0].upper()), hit[-1][1]) if hit else None


def house_schedule(today):
    """Bills the House majority leader listed for this week, or the last week with a list."""
    monday = today - datetime.timedelta(today.weekday())
    for back in range(4):
        week = monday - datetime.timedelta(7 * back)
        try:
            root = ET.fromstring(fetch(f"https://docs.house.gov/floor/Download.aspx?file=/billsthisweek/{week:%Y%m%d}/{week:%Y%m%d}.xml", tries=2))
        except (ET.ParseError, urllib.error.HTTPError):
            continue
        refs = {parse_ref(e.text or "") for e in root.iter("legis-num")} - {None}
        if refs:
            return week.isoformat(), refs
    return None, set()


def everything(congress):
    """Every bill's full status record, parsed from the four bulk files."""
    def one(kind):
        slug = TYPES[kind][0]
        z = zipfile.ZipFile(io.BytesIO(fetch(f"https://www.govinfo.gov/bulkdata/BILLSTATUS/{congress}/{slug}/BILLSTATUS-{congress}-{slug}.zip", timeout=240)))
        return [ET.fromstring(z.read(n)).find("bill") for n in z.namelist() if n.endswith(".xml")]
    with ThreadPoolExecutor(4) as pool:
        return [b for part in pool.map(one, TYPES) for b in part]


def vote(url):
    """One roll call: totals plus every member as [name, party, state, position]."""
    root = ET.fromstring(fetch(url))
    t = lambda path: clean(root.findtext(path))
    if "house.gov" in url:
        when = datetime.datetime.strptime(t(".//action-date"), "%d-%b-%Y").date().isoformat()
        year, roll = re.search(r"/(\d{4})/roll(\d+)", url).groups()
        members = [[x.find("legislator").get("unaccented-name") or clean(x.findtext("legislator")), x.find("legislator").get("party"), x.find("legislator").get("state"), clean(x.findtext("vote"))] for x in root.iter("recorded-vote")]
        out = {"id": f"h-{year}-{int(roll)}", "chamber": "House", "question": t(".//vote-question"), "result": t(".//vote-result")}
    else:
        when = datetime.datetime.strptime(re.match(r"\w+ \d+, \d{4}", t("vote_date")).group(), "%B %d, %Y").date().isoformat()
        c, s, roll = re.search(r"vote_(\d+)_(\d)_(\d+)", url).groups()
        members = [[f"{clean(x.findtext('first_name'))} {clean(x.findtext('last_name'))}", x.findtext("party"), x.findtext("state"), clean(x.findtext("vote_cast"))] for x in root.iter("member")]
        out = {"id": f"s-{c}-{s}-{int(roll)}", "chamber": "Senate", "question": t("question"), "result": t("vote_result")}
    norm = {"Aye": "Yes", "Yea": "Yes", "No": "No", "Nay": "No", "Present": "Present"}
    for m in members:
        m[3] = norm.get(m[3], "Not voting")
    if not members or any(m[3] not in ("Yes", "No", "Present", "Not voting") for m in members):
        raise ValueError(f"unreadable roll call {url}")
    count = collections.Counter((m[3], m[1]) for m in members)
    out.update(date=when, url=url, yes=sum(v for (p, _), v in count.items() if p == "Yes"), no=sum(v for (p, _), v in count.items() if p == "No"),
               byParty={p: [count[("Yes", p)], count[("No", p)]] for p in sorted({m[1] for m in members})})
    write(f"votes/{out['id']}.json", dict(out, members=sorted(members)))
    return out


def stage(steps):
    names = [s["step"] for s in steps]
    if "law" in names:
        return "law"
    if "vetoed" in names:
        return "vetoed"
    h, s = "house" in names, "senate" in names
    if "president" in names and h and s:  # the official file once had a bill sent up that never passed
        return "president"
    return "both" if h and s else "house" if h else "senate" if s else "floor"


def step_of(code, text):
    if code in PASS_H:
        return "house"
    if code in PASS_S:
        return "senate"
    # A chamber accepting the other's changes is its final say on the bill.
    if code in ("19500", "20500") and re.search(r"agreed|concur", text, re.I) and not re.search(r"disagree|not agreed|fail|reject|insist|conference", text, re.I):
        return "house" if code == "19500" else "senate"
    if code == "28000":
        return "president"
    if code == "31000":
        return "vetoed"
    return "law" if LAW.match(text) else None


def live(congress, today):
    """Latest action of every bill touched in the last ten days, straight from Congress.gov."""
    key = os.environ.get("CONGRESS_API_KEY")
    if not key:
        print("CONGRESS_API_KEY is not set: bill status can be a day or two behind")
        return {}
    out, offset = {}, 0
    while True:
        page = fetch_json(f"https://api.congress.gov/v3/bill/{congress}?format=json&limit=250&offset={offset}&fromDateTime={today - datetime.timedelta(10)}T00:00:00Z", extra={"X-Api-Key": key})
        for b in page["bills"]:
            if b["type"] in TYPES and (b.get("latestAction") or {}).get("text"):
                out[bill_id(congress, b["type"], b["number"])] = {"date": b["latestAction"]["actionDate"], "text": clean(b["latestAction"]["text"])[:400]}
        offset += 250
        if offset >= page["pagination"]["count"]:
            return out


def refresh(r, now):
    if not now or now["date"] < r["latest"]["date"] or now["text"] == r["latest"]["text"]:
        return
    text = now["text"]
    step = "law" if LAW.match(text) else "president" if text.startswith("Presented to President") else "vetoed" if text.startswith("Vetoed") else None
    if step and step not in {s["step"] for s in r["steps"]}:
        r["steps"].append({"step": step, **now})
        r["stage"] = stage(r["steps"])
        r["law"] = r["law"] or (re.search(r"\d+-\d+", text)[0] if step == "law" else None)
    if step or now["date"] > r["latest"]["date"]:
        r["latest"] = now


def build(b, rolls):
    get = lambda path: clean(b.findtext(path))
    kind, number, congress = get("type"), get("number"), int(get("congress"))
    steps, seen = [], set()
    for a in sorted(b.iterfind("actions/item"), key=lambda a: a.findtext("actionDate")):
        text, when = clean(a.findtext("text")), a.findtext("actionDate")
        step = step_of(a.findtext("actionCode"), text)
        if step and (step, when) not in seen:
            seen.add((step, when))
            steps.append({"step": step, "date": when, "text": re.sub(r"^Resolving differences -- \w+ actions: ", "", text)[:400], **({"final": True} if a.findtext("actionCode") in ("19500", "20500") else {})})
    votes = sorted((rolls[u] for u in roll_urls(b) if rolls.get(u)), key=lambda v: (v["date"], int(v["id"].split("-")[-1])), reverse=True)
    summary = max(b.iterfind("summaries/summary"), key=lambda s: (s.findtext("actionDate"), s.findtext("updateDate") or ""), default=None)
    sponsor = b.find("sponsors/item")
    who = lambda tag: sponsor.findtext(tag) or "" if sponsor is not None else ""
    return {
        "id": bill_id(congress, kind, number), "congress": congress, "number": f"{TYPES[kind][1]} {number}", "title": get("title"),
        "url": f"https://www.congress.gov/bill/{congress}th-congress/{TYPES[kind][2]}/{number}",
        "introduced": get("introducedDate"), "topic": get("policyArea/name") or None,
        "sponsor": {"name": f"{who('firstName').title() if who('firstName').isupper() else who('firstName')} {who('lastName').title() if who('lastName').isupper() else who('lastName')}".strip(), "party": who("party"), "state": who("state")},
        "cosponsors": len(b.findall("cosponsors/item")), "latest": {"date": get("latestAction/actionDate"), "text": get("latestAction/text")[:400]},
        "law": get("laws/item/number") or None, "stage": stage(steps), "steps": steps,
        "summary": {"of": clean(summary.findtext("actionDesc")), "date": summary.findtext("actionDate"), "text": paragraphs(summary.findtext("text") or summary.findtext("cdata/text"))} if summary is not None else None,
        "cbo": sorted(({"title": clean(c.findtext("title")), "note": clean(c.findtext("description")), "url": c.findtext("url"), "date": c.findtext("pubDate")[:10]} for c in b.iterfind("cboCostEstimates/item")), key=lambda c: c["date"], reverse=True),
        "votes": votes, "names": names(b, get("title")), "outdated": outdated(b), "sections": None,
    }


def outdated(b):
    """True when a chamber passed changed text after the official summary was written."""
    written = max((s.findtext("actionDate") for s in b.iterfind("summaries/summary")), default=None)
    return bool(written) and any(
        a.findtext("actionCode") in ("8000", "17000", "19500", "20500") and a.findtext("actionDate") > written
        and re.search(r"amend", re.sub(r"without (an )?amendment", "", a.findtext("text")), re.I)
        for a in b.iterfind("actions/item"))


RANK = ["Enrolled Bill", "Public Law", "Engrossed Amendment House", "Engrossed Amendment Senate", "Engrossed in House", "Engrossed in Senate"]


def sections(b):
    """Section headings of the newest passed text, so readers can see what an outdated summary leaves out."""
    found = [(t.findtext("date") or "9999", t.findtext("type"), u.text) for t in b.iterfind("textVersions/item") for u in t.iter("url")
             if u.text and u.text.endswith(".xml") and "uslm" not in u.text and t.findtext("type") in RANK]
    if not found:
        return None
    final = [f for f in found if f[1] in RANK[:2]]
    when, kind, url = max(final or found)
    passed = max(a.findtext("actionDate") for a in b.iterfind("actions/item") if a.findtext("actionCode") in ("8000", "17000", "19500", "20500"))
    if not final and when[:10] < passed:
        return None
    root = ET.fromstring(re.sub(rb"<!DOCTYPE[^>]*>", b"", fetch(url, tries=2)))
    heads = [clean(" ".join(h.itertext())) for s in root.iter("section") if s.find("enum") is not None and (h := s.find("header")) is not None and s.get("section-type") != "undesignated-section"]
    heads = [h for h in dict.fromkeys(heads) if h and not re.match(r"(Short title|Table of contents)", h, re.I)]
    return {"kind": kind, "url": url, "heads": heads[:60], "count": len(heads)} if heads else None


def names(b, title):
    """Other names people know the bill by, for search and display."""
    known = [clean(t.findtext("title")) for t in b.iterfind("titles/item") if (t.findtext("titleType") or "").startswith(("Popular", "Short Title")) and "portions" not in t.findtext("titleType")]
    return [n for n in dict.fromkeys(known) if n.lower() != title.lower()][:4]


def roll_urls(b):
    return list(dict.fromkeys(u.text.replace("http://", "https://") for u in b.iterfind("actions/item/recordedVotes/recordedVote/url") if u.text))


def row(b, scheduled):
    main = next((v for v in b["votes"] if re.search(r"pass|concur|agree", v["question"], re.I) and "ecommit" not in v["question"]), b["votes"][0] if b["votes"] else None)
    lead = b["summary"]["text"] if b["summary"] else []
    lead = next((p for p in lead if len(p) > 60 and not re.match(r"The following analysis|\(This measure", p) and not re.search(r"\bor the [\w' ,&-]+ Act( of \d{4})?$", p)), "")
    if b["outdated"]:
        heads = b["sections"]["heads"] if b["sections"] else []
        # A short bill's headings say what it became. A long bill's first few ("Definitions") do not.
        lead = f"Changed since its summary. Now covers: {'; '.join(heads)}" if 0 < len(heads) <= 4 else f"Before later changes: {lead}" if lead else "Changed since its official summary was written."
    return {"id": b["id"], "congress": b["congress"], "number": b["number"], "title": b["title"], "topic": b["topic"], "stage": b["stage"], "date": b["latest"]["date"],
            "lead": lead if len(lead) <= 260 else lead[:260].rsplit(" ", 1)[0].rstrip(".,;:") + "…", "cbo": bool(b["cbo"]), "weight": b["cosponsors"] + 25 * len(b["votes"]),
            "ceremonial": bool(CEREMONIAL.search(b["title"])), "scheduled": scheduled, "names": b["names"],
            "vote": {k: main[k] for k in ("chamber", "yes", "no", "byParty")} if main else None}


def roll(url, today):
    """Roll calls rarely change once published, so only recent ones are read again."""
    m = re.search(r"evs/(\d{4})/roll(\d+)", url)
    name = f"h-{m[1]}-{int(m[2])}" if m else "s-{}-{}-{}".format(*(int(x) for x in re.search(r"vote_(\d+)_(\d)_(\d+)", url).groups()))
    f = OUT / "votes" / f"{name}.json"
    if f.exists():
        have = json.loads(f.read_text())
        if have["date"] < (today - datetime.timedelta(14)).isoformat():
            have.pop("members")
            return url, have
    try:
        return url, vote(url)
    except Exception as e:
        print(f"  failed {url}: {type(e).__name__} {e}")
        return url, None


def main():
    today = datetime.date.today()
    now = congress_on(today)
    # Bills sent up in the last days of a Congress are signed after it ends.
    congresses = [now] + ([now - 1] if congress_on(today - datetime.timedelta(60)) < now else [])
    index_file = OUT / "bills.json"
    old = {r["id"]: r for r in json.loads(index_file.read_text())["bills"]} if index_file.exists() else {}
    week, refs = house_schedule(today)
    chosen, filed = [], {}
    for c in congresses:
        try:
            bills = everything(c)
        except urllib.error.HTTPError:  # a new Congress has no files for its first days
            bills = []
        filed[c] = len(bills)
        for b in bills:
            codes = {a.findtext("actionCode") for a in b.iterfind("actions/item")}
            if codes & {"8000", "17000", "31000"} or roll_urls(b) or (c == now and (b.findtext("type"), b.findtext("number")) in refs):
                chosen.append(b)
    urls = {u for b in chosen for u in roll_urls(b)}
    print(f"{sum(filed.values())} bills filed, {len(chosen)} moved, {len(urls)} roll calls", flush=True)
    with ThreadPoolExecutor(10) as pool:
        rolls = dict(pool.map(lambda u: roll(u, today), urls))
    failed = sum(v is None for v in rolls.values())
    if failed > max(5, len(urls) / 20):
        sys.exit("too many roll calls failed")
    rows, newest = {}, {}
    for c in congresses:
        try:
            newest |= live(c, today)
        except Exception as e:  # the bulk record is complete enough to publish without it
            print(f"::warning::live status unavailable: {type(e).__name__} {e}")
    def look(b):
        try:
            return sections(b) if outdated(b) else None
        except Exception as e:
            print(f"  no section list for {b.findtext('type')} {b.findtext('number')}: {type(e).__name__} {e}")
    with ThreadPoolExecutor(10) as pool:
        parts = list(pool.map(look, chosen))
    for b, part in zip(chosen, parts):
        r = build(b, rolls)
        r["sections"] = part
        refresh(r, newest.get(r["id"]))
        write(f"bills/{r['id']}.json", r)
        rows[r["id"]] = row(r, r["congress"] == now and (b.findtext("type"), b.findtext("number")) in refs)
    for i, r in old.items():  # keep past Congresses
        if r["congress"] not in filed or not filed[r["congress"]]:
            rows.setdefault(i, dict(r, scheduled=False))
    for r in rows.values():
        if r["congress"] < now and r["stage"] in ("house", "senate", "both", "floor"):
            r["stage"] = "expired"
    for f in (OUT / "bills").glob("*.json"):  # drop bills that no longer qualify
        if f.stem not in rows:
            f.unlink()
    out = sorted(rows.values(), key=lambda r: (r["date"], r["weight"], r["id"]), reverse=True)
    write("bills.json", {"updated": today.isoformat(), "congress": now, "ends": f"{1789 + 2 * now}-01-03", "filed": filed[now], "scheduleWeek": week, "bills": out})
    print(f"bills: {len(out)} listed, {failed} roll calls failed; {dict(collections.Counter(r['stage'] for r in out))}")


if __name__ == "__main__":
    main()
