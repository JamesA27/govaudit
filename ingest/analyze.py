"""Pro, con and neutral analysis of bills by an AI model. Costs money; run by hand from the "Analyze bills" workflow.

usage: ANTHROPIC_API_KEY=... python3 ingest/analyze.py OUT_DIR MAX_DOLLARS BILL_ID...
Every point must quote the bill, and each quote is checked against the text. Needs `pip install anthropic`.
"""
import datetime, html, json, pathlib, re, sys, threading, urllib.error
from concurrent.futures import ThreadPoolExecutor
import anthropic
from common import OUT, fetch

MODEL = "claude-opus-5-6"
PRICE = {"in": 4e-6, "write": 5e-6, "read": 0.2e-6, "out": 20e-6}  # dollars per token
MAX_TOKENS = 16000
PRIORITIES = ["Lower federal cost", "Low-income families", "Economic growth", "Safety and security", "Privacy and civil liberties", "Environment and public health"]


def obj(**props):
    return {"type": "object", "properties": props, "required": list(props), "additionalProperties": False}


def arr(items):
    return {"type": "array", "items": items}


TEXT = {"type": "string"}
LEVEL = {"type": "string", "enum": ["low", "medium", "high"]}
BASIS = {"type": "string", "enum": ["bill text", "inference", "background knowledge"]}
SIDE = obj(case=TEXT, points=arr(obj(claim=TEXT, why=TEXT, affects=TEXT, quote=TEXT, basis=BASIS)), weakest_link=TEXT)
NEUTRAL = obj(
    what_it_does=TEXT,
    gains=arr(obj(who=TEXT, how=TEXT, quote=TEXT, basis=BASIS)), loses=arr(obj(who=TEXT, how=TEXT, quote=TEXT, basis=BASIS)),
    cost=obj(estimate=TEXT, reasoning=TEXT, assumptions=arr(TEXT), confidence=LEVEL),
    disagreements=arr(obj(question=TEXT, supporters=TEXT, opponents=TEXT)),
    corrections=arr(obj(side={"type": "string", "enum": ["pro", "con"]}, problem=TEXT)),
    by_priority=arr(obj(priority={"type": "string", "enum": PRIORITIES}, verdict={"type": "string", "enum": ["favors", "opposes", "mixed", "little effect"]}, reason=TEXT)),
    unknowns=arr(TEXT), confidence=LEVEL,
)

RULES = """You write for a neutral public website that explains bills in Congress to ordinary readers.

Rules for everything you write:
- The bill text below is the only authority on what the bill does. The title and older summaries can be wrong or out of date.
- `quote` must be copied exactly from the bill text, 6 to 40 words from one passage. If nothing in the bill supports the point directly, leave it empty.
- `basis` says where a point comes from: "bill text" when the quote establishes it, "inference" when you reason from the bill to a likely effect, "background knowledge" when it depends on facts outside the bill. You cannot look anything up, so background facts may be stale; word them accordingly.
- Never invent a number, study, estimate, organization's position or quotation. If a Congressional Budget Office estimate is listed, you have not seen its contents, so say that it exists and do not guess what it says.
- Do not mention parties, politicians' motives or how members voted.
- Plain words, short sentences, no legal jargon, no loaded language. Expand an abbreviation the first time.
- Many bills only amend other laws by cutting and inserting words. If the text does not show what the amended law says, say what cannot be known from it."""

ASK = {
    "pro": "Make the strongest honest case FOR this bill, as its most thoughtful supporter would. Give 2 to 5 points, most important first, fewer if the bill is small. In `weakest_link`, admit in one or two sentences where this case is weakest.",
    "con": "Make the strongest honest case AGAINST this bill, as its most thoughtful critic would. Give 2 to 5 points, most important first, fewer if the bill is small. Do not exaggerate to fill space. In `weakest_link`, admit in one or two sentences where this case is weakest.",
    "neutral": """Two writers argued for and against this bill. Their work is below. Weigh both against the bill text and write the neutral analysis.
- `what_it_does`: two to four sentences covering every major part, including parts the title hides.
- `gains` and `loses`: specific groups, not "Americans". Leave a list empty if there is nobody to name.
- `cost`: federal cost or savings. Give a range only if the bill's own figures support one; otherwise say it cannot be estimated from the text. State the assumptions.
- `disagreements`: what the two sides really disagree on, one to three questions.
- `corrections`: claims by either writer that the bill text does not support or that overreach. Empty if none.
- `by_priority`: one entry for each priority, in this order: """ + "; ".join(PRIORITIES) + """. Judge only how the bill serves that priority. Never give an overall recommendation.
- `unknowns`: what a reader would need to know that is not in the text.""",
}


def bill_text(bill):
    """The enrolled bill, which is what the president sees."""
    kind, number = bill.split("-")[1:]
    url = f"https://www.govinfo.gov/content/pkg/BILLS-119{kind}{number}enr/html/BILLS-119{kind}{number}enr.htm"
    page = fetch(url).decode("utf-8", "replace")
    if "Enrolled Bill" not in page[:3000]:
        sys.exit(f"{bill}: no enrolled text")
    return re.sub(r"\n{3,}", "\n\n", html.unescape(re.sub(r"<[^>]+>", "", page))).strip(), url


def flat(s):
    s = re.sub(r"[“”\"]|``|''", '"', s).replace("’", "'").replace("‘", "'").replace("`", "'").replace("—", "--")
    return re.sub(r"[^a-z0-9$%.]+", " ", re.sub(r"-\s*\n\s*", "-", s).lower()).strip()


class Meter:
    """Refuses any call whose worst case could pass the cap."""
    def __init__(self, cap):
        self.cap, self.spent, self.held, self.lock = cap, 0.0, 0.0, threading.Lock()

    def hold(self, worst):
        with self.lock:
            if self.spent + self.held + worst > self.cap:
                raise RuntimeError(f"stopped: this call could pass the ${self.cap:.2f} cap (${self.spent:.2f} spent)")
            self.held += worst

    def settle(self, worst, cost):
        with self.lock:
            self.held -= worst
            self.spent += cost


def call(client, meter, system, ask, schema):
    chars = sum(len(b["text"]) for b in system) + len(ask)
    worst = chars / 2.5 * PRICE["write"] + MAX_TOKENS * PRICE["out"]
    meter.hold(worst)
    cost = worst  # if the call breaks, count it in full
    try:
        with client.beta.messages.stream(
            model=MODEL, max_tokens=MAX_TOKENS, system=system, messages=[{"role": "user", "content": ask}],
            output_config={"effort": "high", "format": {"type": "json_schema", "schema": schema}},
            betas=["server-side-fallback-2026-07-01"], fallbacks="default",
        ) as stream:
            r = stream.get_final_message()
        u = r.usage
        cost = u.input_tokens * PRICE["in"] + (u.cache_creation_input_tokens or 0) * PRICE["write"] + (u.cache_read_input_tokens or 0) * PRICE["read"] + u.output_tokens * PRICE["out"]
    finally:
        meter.settle(worst, cost)
    if r.stop_reason != "end_turn":
        raise RuntimeError(f"no usable output: {r.stop_reason}")
    return json.loads(next(b.text for b in reversed(r.content) if b.type == "text")), {"model": r.model, "input": u.input_tokens, "cache_write": u.cache_creation_input_tokens or 0, "cache_read": u.cache_read_input_tokens or 0, "output": u.output_tokens, "dollars": round(cost, 4)}


def analyze(client, meter, bill):
    d = json.loads((OUT / "bills" / f"{bill}.json").read_text())
    text, url = bill_text(bill)
    facts = [f"Bill: {d['number']}, {d['title']}", "Status: passed both chambers, waiting for the president's signature"]
    if d["cbo"]:
        facts.append("Congressional Budget Office estimates exist (contents not provided): " + "; ".join(f"{c['title']} ({c['note']})" for c in d["cbo"]))
    if d["summary"]:
        facts.append(f"Official summary, of the version \"{d['summary']['of']}\" dated {d['summary']['date']}" + (", now OUT OF DATE" if d["outdated"] else "") + ": " + " ".join(d["summary"]["text"])[:4000])
    system = [{"type": "text", "text": RULES}, {"type": "text", "text": "\n".join(facts) + "\n\n<bill_text>\n" + text + "\n</bill_text>", "cache_control": {"type": "ephemeral"}}]
    out, use = {}, {}
    for side in ("pro", "con"):  # one after the other, so the second reads the bill from cache
        out[side], use[side] = call(client, meter, system, ASK[side], SIDE)
    ask = f"{ASK['neutral']}\n\n<for>\n{json.dumps(out['pro'], ensure_ascii=False)}\n</for>\n\n<against>\n{json.dumps(out['con'], ensure_ascii=False)}\n</against>"
    out["neutral"], use["neutral"] = call(client, meter, system, ask, NEUTRAL)
    whole, good, bad = flat(text), 0, []
    for part in (out["pro"]["points"], out["con"]["points"], out["neutral"]["gains"], out["neutral"]["loses"]):
        for p in part:
            q = flat(p["quote"])
            p["quote_checked"] = bool(q) and q in whole
            good += p["quote_checked"]
            if q and not p["quote_checked"]:
                bad.append(p["quote"])
    return {"id": bill, "number": d["number"], "title": d["title"], "text": url, "text_chars": len(text), "written": datetime.date.today().isoformat(), **out, "quotes": {"found": good, "not_found": bad}, "usage": use}


def page(a):
    n = a["neutral"]
    q = lambda p: f" *“{p['quote']}”*" if p["quote_checked"] else f" ⚠️ quote not found in bill: “{p['quote']}”" if p["quote"] else ""
    lines = [f"## {a['number']}: {a['title']}", f"[Bill text]({a['text']}). {a['quotes']['found']} quotes found in the bill, {len(a['quotes']['not_found'])} not found. ${sum(u['dollars'] for u in a['usage'].values()):.2f}.", "", f"**What it does.** {n['what_it_does']}", ""]
    for name, side in (("The case for", a["pro"]), ("The case against", a["con"])):
        lines += [f"### {name}", side["case"], ""] + [f"- **{p['claim']}** {p['why']} Affects: {p['affects']} ({p['basis']}).{q(p)}" for p in side["points"]] + ["", f"Weakest link: {side['weakest_link']}", ""]
    lines += ["### Neutral", "**Gains**"] + [f"- {p['who']}: {p['how']} ({p['basis']}).{q(p)}" for p in n["gains"]] + ["", "**Loses**"] + [f"- {p['who']}: {p['how']} ({p['basis']}).{q(p)}" for p in n["loses"]]
    lines += ["", f"**Cost ({n['cost']['confidence']} confidence).** {n['cost']['estimate']} {n['cost']['reasoning']}"] + [f"- Assumes: {x}" for x in n["cost"]["assumptions"]]
    lines += ["", "**What they disagree on**"] + [f"- {x['question']} For: {x['supporters']} Against: {x['opponents']}" for x in n["disagreements"]]
    lines += ["", "**Corrections to the two cases**"] + ([f"- {x['side']}: {x['problem']}" for x in n["corrections"]] or ["- None"])
    lines += ["", "| If you care most about | The bill | Why |", "|---|---|---|"] + [f"| {x['priority']} | {x['verdict']} | {x['reason']} |" for x in n["by_priority"]]
    return "\n".join(lines + ["", "**Not known**"] + [f"- {x}" for x in n["unknowns"]] + ["", f"Overall confidence: {n['confidence']}.", ""])


def main():
    where, cap, bills = pathlib.Path(sys.argv[1]), float(sys.argv[2]), sys.argv[3:]
    if not bills or not all(re.fullmatch(r"119-[a-z]+-\d+", b) for b in bills):
        sys.exit("give bill ids such as 119-s-1353")
    client, meter, done, failed = anthropic.Anthropic(max_retries=1), Meter(cap), [], []
    with ThreadPoolExecutor(5) as pool:
        jobs = {b: pool.submit(analyze, client, meter, b) for b in bills}
        for b, j in jobs.items():
            try:
                done.append(j.result())
            except anthropic.AuthenticationError:
                failed.append(f"{b}: the API key was refused")
            except (anthropic.APIError, RuntimeError, ValueError, urllib.error.URLError) as e:
                failed.append(f"{b}: {type(e).__name__}: {e}")
    where.mkdir(parents=True, exist_ok=True)
    for a in done:
        (where / f"{a['id']}.json").write_text(json.dumps(a, indent=1, ensure_ascii=False) + "\n")
    if done:
        (where / "README.md").write_text(f"# AI bill analysis, trial of {len(done)}\n\nWritten by an AI model ({MODEL}). Not reviewed by a person. Not shown on the site.\n\n" + "\n".join(map(page, done)))
    print(f"{len(done)} analyzed, {len(failed)} failed, ${meter.spent:.2f} spent of ${cap:.2f}")
    for a in done:
        print(a["id"], a["quotes"]["found"], "quotes found,", len(a["quotes"]["not_found"]), "not found", json.dumps(a["usage"]))
    print("\n".join(failed))
    if not done:
        sys.exit(1)


if __name__ == "__main__":
    main()
