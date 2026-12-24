"use client";
import Link from "next/link";
import { useState } from "react";
import { day } from "@/lib/format";
import { useJson } from "@/lib/useJson";
import type { BillPlace } from "@/lib/places";
import type { Bill, Vote } from "@/lib/types";

type Member = [name: string, party: string, state: string, position: string];
const PARTY: Record<string, string> = { R: "Republicans", D: "Democrats", I: "Independents", ID: "Independents" };
const ORDER = ["R", "I", "ID", "L", "D"];

/** How a chamber passed a bill, read from the official action text. */
function how(text: string) {
  const n = text.match(/Ayes (\d+)\. Noes\s+(\d+)/) ?? text.match(/(\d+)\s*-\s*(\d+)(?:,\s*\d+ Present)?/);
  if (/yea|recorded vote|roll no|record vote|ayes/i.test(text) && n) return `${n[1]}–${n[2]}`;
  if (/unanimous consent/i.test(text)) return "unanimous consent";
  if (/voice vote/i.test(text)) return "voice vote";
  if (/without objection/i.test(text)) return "without objection";
  return "";
}

function Track({ bill, place }: { bill: Bill; place: BillPlace }) {
  const last = (s: string) => [...bill.steps].reverse().find((x) => x.step === s);
  const first = bill.number.startsWith(place.firstPrefix) ? ["house", "senate"] : ["senate", "house"];
  const label: Record<string, string> = { house: `Passed ${place.first}`, senate: `Passed ${place.second}`, president: `Sent to ${place.signer}`, law: "Became law", vetoed: "Vetoed" };
  const end = last("vetoed") && !last("law") ? "vetoed" : "law";
  const when = (s: string) => last(s)?.date ?? "9999";
  first.sort((a, b) => when(a).localeCompare(when(b)));
  const list = [{ key: "in", label: "Introduced", date: bill.introduced, note: "" },
    ...[...first, "president", end].map((s) => { const x = last(s); return { key: s, label: label[s], date: x?.date, note: x && (s === "house" || s === "senate") ? how(x.text) : "" }; })];
  return (
    <ol className="track">
      {list.map((s) => <li key={s.key} className={s.date ? "done" : ""}><b>{s.label}</b><span>{s.date ? day(s.date) : "Not yet"}</span>{s.note && <span>{s.note}</span>}</li>)}
    </ol>
  );
}

function RollCall({ vote, roster }: { vote: Vote; roster?: string }) {
  const file = useJson<{ members: Member[] }>(vote.cast ? null : `votes/${vote.id}.json`);
  const people = useJson<[string, string, string][]>(vote.cast ? roster : null);
  const said = { Y: "Yes", N: "No", "-": "Not voting" };
  const data = vote.cast ? people && { members: (["Y", "N", "-"] as const).flatMap((k) => (vote.cast![k] ?? []).map((i): Member => [...people[i], said[k]])) } : file;
  const [find, setFind] = useState("");
  const [hot, setHot] = useState<Member | null>(null);
  const members = data?.members ?? [];
  const f = find.trim().toLowerCase();
  const hits = f ? members.filter(([n, , s]) => n.toLowerCase().includes(f) || s.toLowerCase() === f.replace(/^district /, "")) : [];
  const side = (pos: string) => members.filter((m) => m[3] === pos).sort((a, b) => ORDER.indexOf(a[1]) - ORDER.indexOf(b[1]) || a[0].localeCompare(b[0]));
  const absent = members.filter((m) => m[3] === "Not voting" || m[3] === "Present");
  const isHit = new Set(hits);
  return (
    <div className="roll">
      <p className="say"><b>{vote.result}</b>, {vote.yes} to {vote.no}{vote.yes === vote.no && vote.chamber === "Senate" && /passed|agreed/i.test(vote.result) && ", with the vice president breaking the tie"}</p>
      <p className="muted">{vote.chamber}, {day(vote.date)}. Question: {vote.question}. <a href={vote.url}>Official record</a></p>
      {data === null && <p>The member list did not load. Use the official record above.</p>}
      {data && (
        <>
          <div className="sides" onMouseLeave={() => setHot(null)}>
            {["Yes", "No"].map((pos) => (
              <div key={pos}>
                <h3>{pos} <span>{side(pos).length}</span></h3>
                <div className="dots" aria-hidden="true">
                  {side(pos).map((m, i) => <i key={i} className={`p${m[1][0]}${f && !isHit.has(m) ? " dim" : ""}`} onMouseEnter={() => setHot(m)} onClick={() => setHot(m)} />)}
                </div>
                <p className="muted">{Object.entries(vote.byParty).map(([p, n]) => [PARTY[p] ?? p, n[pos === "Yes" ? 0 : 1]] as const).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([p, n]) => `${n} ${n === 1 ? p.slice(0, -1) : p}`).join(", ") || "Nobody"}</p>
              </div>
            ))}
          </div>
          <p className="legend"><i className="pR" /> Republican <i className="pD" /> Democrat <i className="pI" /> Independent<span className="hover">{hot ? `${hot[0]} (${hot[1]}-${hot[2]}) voted ${hot[3].toLowerCase()}` : absent.length ? `${absent.length} did not vote yes or no` : ""}</span></p>
          <label className="find">{roster ? "Find a member or district" : "Find a member or state"} <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={roster ? "Name, or a district such as 12" : "Name, or a state such as TX"} /></label>
          {f && <ul className="found">{hits.slice(0, 60).map((m, i) => <li key={i}><span>{m[0]} ({m[1]}-{m[2]})</span><b>{m[3]}</b></li>)}{hits.length === 0 && <li>Nobody by that name voted here.</li>}</ul>}
        </>
      )}
    </div>
  );
}

export default function BillView({ id, place, onBack }: { id: string; place: BillPlace; onBack: () => void }) {
  const bill = useJson<Bill>(/^[\w-]+$/.test(id) ? place.file(id) : "missing");
  const [at, setAt] = useState(0);
  const [all, setAll] = useState(false);
  const [heads, setHeads] = useState(8);
  const back = <nav aria-label="Breadcrumb" className="crumbs"><ol>{place.state && <li><Link href="/states/">States</Link></li>}{place.state && <li><Link href={`/states/${place.state}/budget/`}>California</Link></li>}<li><button onClick={onBack}>Bills</button></li><li><span aria-current="location">{bill?.number ?? "Bill"}</span></li></ol></nav>;
  if (bill === null) return <>{back}<p>We have no record of this bill. It may not have moved past committee.</p></>;
  if (!bill) return <>{back}<p className="muted">Loading bill…</p></>;
  // California's digests describe existing law first; lead with what the bill itself does.
  const does = place.state ? (bill.summary?.text ?? []).filter((p) => /^(\(\d+\) )?This bill/.test(p)) : [];
  const text = (!all && does.length ? does : bill.summary?.text) ?? [], long = (bill.summary?.text ?? []).join(" ").length > 1100 || does.length > 0;
  let used = 0;
  const cut = all || !long ? text : text.filter((p, i) => (used += p.length) <= 1100 || i === 0);
  const quiet = place.state ? [] : bill.steps.filter((s) => (s.step === "house" || s.step === "senate") && !/yea|recorded vote|roll no|record vote/i.test(s.text));
  const vote = bill.votes[Math.min(at, bill.votes.length - 1)];
  return (
    <article>
      {back}
      <h1 className="billtitle">{bill.title}</h1>
      <p className="sub">
        {bill.number}, {place.state ? `${bill.congress}–${(bill.congress + 1) % 100} session` : `${bill.congress}th Congress`}{bill.law && place.state && `. ${bill.law}`}. Sponsored by {bill.sponsor.name || "a committee"}{bill.sponsor.party && ` (${bill.sponsor.party}-${bill.sponsor.state})`}
        {bill.cosponsors > 0 && ` with ${bill.cosponsors} cosponsor${bill.cosponsors === 1 ? "" : "s"}`}.{bill.topic && ` Topic: ${bill.topic}.`}
      </p>
      {bill.names.length > 0 && <p className="sub">Also called: {bill.names.slice(0, 2).join("; ")}.</p>}
      <Track bill={bill} place={place} />
      <div className="billbody">
        <section>
          <h2>What it does</h2>
          {bill.outdated && (
            <div className="changed">
              <p><b>This bill changed after its official summary was written.</b> The summary below may leave out major parts.</p>
              {bill.sections ? (
                <>
                  <p>Sections in the current text:</p>
                  <ul>{bill.sections.heads.slice(0, heads).map((h) => <li key={h}>{h}</li>)}</ul>
                  {bill.sections.heads.length > heads && <button className="linkish" onClick={() => setHeads(60)}>Show {bill.sections.heads.length - heads} more</button>}
                  {bill.sections.count > 60 && heads === 60 && <p className="muted">First 60 of {bill.sections.count}.</p>}
                </>
              ) : <p><a href={`${bill.url}/text`}>Read the current text</a>.</p>}
            </div>
          )}
          {bill.summary ? (
            <>
              {cut.map((p, i) => <p key={i} className="para">{i === 0 && !all && p.length > 1400 ? p.slice(0, 1400) + "…" : p}</p>)}
              {long && <button className="linkish" onClick={() => setAll(!all)}>{all ? "Show less" : "Show the full summary"}</button>}
              <p className="muted">{place.summaryBy} Describes the bill as: {bill.summary.of.toLowerCase()}, {day(bill.summary.date)}. Later changes may not be covered.</p>
            </>
          ) : <p>No official summary has been published. <a href={place.state ? bill.url : `${bill.url}/text`}>Read the bill text</a>.</p>}
        </section>
        <section>
          <h2>What it costs</h2>
          {place.state && bill.money ? (
            <>
              <p>{bill.money.spends ? "This bill sets aside state money." : "This bill does not set aside money itself."}{bill.money.tax && " It changes a tax."}{bill.money.reviewed && " It could still cost the state something, so a fiscal committee reviewed it."}</p>
              <p className="muted">California has no office that scores every bill, as Congress does. <a href={bill.url.replace("billNavClient", "billAnalysisClient")}>Committee analyses</a> discuss costs.</p>
            </>
          ) : bill.cbo.length ? (
            <>
              <ul className="records">{bill.cbo.slice(0, 5).map((c) => <li key={c.url}><a href={c.url}>{c.title}</a><p>{day(c.date)}{c.note && c.note.length < 200 && `. ${c.note}`}</p></li>)}</ul>
              <p className="muted">Estimates by the Congressional Budget Office, which works for both parties.</p>
            </>
          ) : <p>The Congressional Budget Office has not published a cost estimate for this bill.</p>}
          <h2 className="gap">Latest action</h2>
          <p>{bill.latest.text}</p>
          <p className="muted">{day(bill.latest.date)}. {place.state ? <><a href={bill.url.replace("billNavClient", "billHistoryClient")}>Full history</a>, <a href={bill.url}>bill text</a></> : <><a href={bill.url}>Full history</a>, <a href={`${bill.url}/text`}>bill text</a></>}</p>
        </section>
      </div>
      {!!bill.veto?.length && (
        <section className="block">
          <h2>Why the governor vetoed it</h2>
          {bill.veto.map((p) => <p key={p} className="para">{p}</p>)}
        </section>
      )}
      <section className="block votes">
        <h2>How they voted</h2>
        {quiet.map((s) => <p key={s.step + s.date} className="plain">The {s.step === "house" ? place.first : place.second} passed it on {day(s.date)}{how(s.text) ? ` by ${how(s.text).replace("without objection", "agreement without objection")}` : ""}, so no individual votes were recorded.</p>)}
        {bill.votes.length > 1 && (
          <label className="find">Vote <select value={at} onChange={(e) => setAt(+e.target.value)}>
            {bill.votes.map((v, i) => <option key={v.id} value={i}>{day(v.date)}, {v.chamber}: {v.question} ({v.yes}–{v.no})</option>)}
          </select></label>
        )}
        {vote ? <RollCall key={vote.id} vote={vote} roster={place.roster?.(bill.congress)} /> : !quiet.length && <p>No recorded votes yet.</p>}
      </section>
    </article>
  );
}
