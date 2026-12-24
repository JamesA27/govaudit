"use client";
import { useState } from "react";
import BillView from "./BillView";
import { day } from "@/lib/format";
import { useJson } from "@/lib/useJson";
import { useQuery } from "@/lib/usePath";
import type { BillIndex, BillRow, Tally } from "@/lib/types";

type Group = "president" | "scheduled" | "passed" | "floor" | "law" | "vetoed" | "expired";
const GROUPS: [Group, string, (b: BillRow) => boolean][] = [
  ["president", "On the president’s desk", (b) => b.stage === "president"],
  ["scheduled", "On the House schedule", (b) => b.scheduled && !["president", "law", "vetoed"].includes(b.stage)],
  ["passed", "Passed a chamber", (b) => ["house", "senate", "both"].includes(b.stage)],
  ["floor", "Voted on, not passed", (b) => b.stage === "floor" && !b.scheduled],
  ["law", "Became law", (b) => b.stage === "law"],
  ["vetoed", "Vetoed", (b) => b.stage === "vetoed"],
  ["expired", "Expired", (b) => b.stage === "expired"],
];
const ABOUT: Record<Group, string> = {
  president: "Both chambers passed these. The president can sign or veto them. After ten days, not counting Sundays, a bill becomes law unsigned, unless Congress has adjourned in a way that prevents its return.",
  scheduled: "Listed by the House majority leader for a possible vote.",
  passed: "At least one chamber passed these. Both must pass the same text before a bill goes to the president.",
  floor: "These reached a recorded vote, often a procedural one, but neither chamber has passed them.",
  law: "Signed by the president, or enacted without a signature.",
  vetoed: "Rejected by the president. Congress can override a veto with two-thirds of both chambers.",
  expired: "Not finished when their Congress ended. They must be introduced again to move.",
};
const PAGE = 25;

export function VoteBar({ vote }: { vote: Tally }) {
  const all = vote.yes + vote.no || 1;
  return (
    <span className="votebar" title={`${vote.chamber}: ${vote.yes} yes, ${vote.no} no`}>
      <i style={{ width: `${(vote.yes / all) * 100}%` }} /><span>{vote.chamber} {vote.yes}–{vote.no}</span>
    </span>
  );
}

export default function Bills() {
  const [q, set] = useQuery();
  const index = useJson<BillIndex>("bills.json");
  const [shown, setShown] = useState(PAGE);
  const [minor, setMinor] = useState(false);
  if (q.bill) return <BillView id={q.bill} onBack={() => set({ bill: undefined })} />;
  if (index === null) return <p>The list of bills did not load. Reload the page to try again.</p>;
  if (!index) return <p className="muted">Loading bills…</p>;

  const groups = GROUPS.map(([id, label, test]) => ({ id, label, bills: index.bills.filter(test) })).filter((g) => g.bills.length);
  const text = (q.q ?? "").trim().toLowerCase();
  const group = groups.find((g) => g.id === q.stage) ?? groups[0];
  // A search looks through every stage: people look for a bill, not for where it stands.
  const pool = text ? index.bills : group.bills;
  const topics = [...new Set(pool.map((b) => b.topic).filter((t): t is string => !!t))].sort();
  const match = pool.filter((b) => (!q.topic || b.topic === q.topic) && (!text || `${b.number} ${b.number.replaceAll(".", "").replace(" ", "")} ${b.title} ${b.names?.join(" ")} ${b.lead}`.toLowerCase().includes(text)));
  const hidden = text || minor ? [] : match.filter((b) => b.ceremonial);
  const list = hidden.length ? match.filter((b) => !b.ceremonial) : match;
  const go = (next: Record<string, string | undefined>) => { setShown(PAGE); setMinor(false); set(next); };
  return (
    <>
      <div className="lead">
        <div>
          <h1>Bills that moved</h1>
          <p className="hero">{index.bills.filter((b) => b.congress === index.congress).length.toLocaleString("en-US")} of {index.filed.toLocaleString("en-US")}</p>
          <p className="sub">
            Most bills filed in Congress never leave committee. These passed a chamber, were scheduled in the House, or had a recorded vote.
            The current Congress ends {day(index.ends)}, and unfinished bills end with it.
          </p>
        </div>
      </div>
      <div className="stages" role="group" aria-label="Stage">
        {groups.map((g) => (
          <button key={g.id} aria-pressed={!text && g.id === group.id} onClick={() => go({ stage: g.id, topic: undefined, q: undefined })}>
            <b>{g.bills.length}</b>{g.label}
          </button>
        ))}
      </div>
      <div className="filters">
        <input type="search" placeholder="Search by title or number" aria-label="Search bills" value={q.q ?? ""} onChange={(e) => { setShown(PAGE); set({ q: e.target.value || undefined }, true); }} />
        <select aria-label="Topic" value={q.topic ?? ""} onChange={(e) => go({ topic: e.target.value || undefined })}>
          <option value="">All topics</option>
          {topics.map((t) => <option key={t}>{t}</option>)}
        </select>
      </div>
      <p className="muted">{text ? `${match.length} ${match.length === 1 ? "bill matches" : "bills match"}, in any stage.` : ABOUT[group.id]}{!text && group.id === "scheduled" && index.scheduleWeek && ` Week of ${day(index.scheduleWeek)}.`}</p>
      <ul className="bills">
        {list.slice(0, shown).map((b) => (
          <li key={b.id}>
            <button onClick={() => { set({ bill: b.id }); scrollTo(0, 0); }}>
              <span className="title">{b.title}</span>
              <span className="meta">{b.number}{b.topic && `, ${b.topic}`}. {day(b.date)}{b.cbo && ". Has a cost estimate"}</span>
              {b.lead && <span className="text">{b.lead}</span>}
            </button>
            {b.vote ? <VoteBar vote={b.vote} /> : <span className="votebar none">No recorded vote</span>}
          </li>
        ))}
      </ul>
      {list.length === 0 && !hidden.length && <p>No bills match. Try fewer words, or clear the topic.</p>}
      <div className="more">
        {list.length > shown && <button onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more</button>}
        {hidden.length > 0 && <button onClick={() => setMinor(true)}>Include {hidden.length} that name buildings, make appointments or award medals</button>}
      </div>
      <p className="source">
        From <a href="https://www.congress.gov">Congress.gov</a>, the <a href="https://clerk.house.gov/Votes">House Clerk</a>, the <a href="https://www.senate.gov/legislative/votes_new.htm">Senate</a> and
        the <a href="https://docs.house.gov/floor/">House floor schedule</a>. Checked {day(index.updated)}.
      </p>
    </>
  );
}
