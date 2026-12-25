"use client";
import Link from "next/link";
import Bars from "./Bars";
import { day, money, pct, titleCase } from "@/lib/format";
import { useJson } from "@/lib/useJson";
import type { Evidence, Node } from "@/lib/types";

export default function EvidencePanel({ node, file, people }: { node: Node; file?: string; people?: boolean }) {
  const ev = useJson<Evidence>(file && `evidence/${file}.json`), failed = ev === null;
  const max = ev?.recipients?.[0]?.amount ?? 1;
  const at = node.path.split(" > ").map((s) => s.replace(/--.*/, "")), last = at[at.length - 1];
  // "Department of the Navy" alone finds everything; "Procurement Department of the Navy" finds this line.
  const search = encodeURIComponent(at.length > 1 && /^(Department|Other|Defense Agencies|Operat|Science|Construction)/.test(last) ? `${at[at.length - 2]} ${last}` : last);
  const n = ev?.count, top = ev?.recipients?.reduce((s, r) => s + r.amount, 0) ?? 0;
  const kinds = n ? ([["contract", n.contracts], ["grant", n.grants], ["other award", n.direct]] as const).filter(([, v]) => v > 0).map(([k, v]) => `${v.toLocaleString("en-US")} ${k}${v === 1 ? "" : "s"}`) : [];
  return (
    <section className="evidence">
      {file && !ev && !failed && <p className="muted">Loading records…</p>}
      {failed && <p className="muted">The records for this line did not load. Reload the page to try again.</p>}
      {ev && ev.recipients && ev.recipients.length > 0 && (
        <div>
          <h2>Who received it</h2>
          <ol className="bars">
            {ev.recipients.map((r) => (
              <li key={r.name}>
                <span>{r.id ? <Link href={`/federal/recipients/?id=${r.id}`}>{titleCase(r.name)}</Link> : titleCase(r.name)}</span>
                <span className="amt">{money(r.amount)}</span>
                <i style={{ width: `${(r.amount / max) * 100}%` }} />
              </li>
            ))}
          </ol>
          {!!ev.total && ev.total > 0 && kinds.length > 0 && <p className="muted">{kinds.join(", ")}, worth {money(ev.total)} in all.{top < ev.total && ` The recipients above account for ${pct((top / ev.total) * 100, 0)}.`} Open a name to see what it sold and whether it competed.</p>}
          <p className="muted">New commitments in fiscal {ev.fiscalYear}. These are promises to pay, and one award can draw on several accounts, so they do not add up to the spending total above.</p>
        </div>
      )}
      {ev && ev.states && ev.states.length > 1 && (
        <div>
          <h2>By state</h2>
          <Bars rows={ev.states.map(([name, v]) => ({ name, value: v, text: money(v) }))} />
          <p className="muted">States and territories with the largest commitments, by where the work is done or the benefit is used.</p>
        </div>
      )}
      {ev && ev.awards && ev.awards.length > 0 && (
        <div>
          <h2>Largest contracts and grants</h2>
          <ul className="records">
            {ev.awards.map((a) => (
              <li key={a.key}>
                {a.recipientId ? <Link href={`/federal/recipients/?id=${a.recipientId}`}>{titleCase(a.recipient)}</Link> : <span>{titleCase(a.recipient)}</span>}<span className="amt">{money(a.amount)}</span>
                <p>{a.description ? titleCase(a.description) : "The agency gave no description."} <a href={`https://www.usaspending.gov/award/${encodeURIComponent(a.key)}`}>Record</a></p>
              </li>
            ))}
          </ul>
          <p className="muted">Value over the life of each award, which can span many years and several accounts.</p>
        </div>
      )}
      {ev && ev.documents.length > 0 && (
        <div>
          <h2>Recent official documents</h2>
          <ul className="records">
            {ev.documents.map((d) => <li key={d.url}><a href={d.url}>{d.title}</a><p>{d.type}, {day(d.date)}</p></li>)}
          </ul>
          <p className="muted">Closest matches in the Federal Register from the last two years.</p>
        </div>
      )}
      {!people && !node.children && !ev?.recipients?.length && (!file || ev) && (
        <p className="plain">{node.amount < 0
          ? "This line is money coming in or an internal transfer, so there are no recipients to list."
          : "Treasury’s breakdown ends here. We have not linked this line to individual payment records. Benefits paid to individuals are never published by name."}</p>
      )}
      <div className="links">
        <h2>Look further</h2>
        <ul>
          {ev?.accounts.map((a) => <li key={a}><a href={`https://www.usaspending.gov/federal_account/${a}`}>Account {a} on USAspending</a></li>)}
          <li><a href={`https://www.gao.gov/search?keyword=${search}`}>Government audits (GAO)</a></li>
          <li><a href={`https://news.google.com/search?q=${search}%20federal%20spending`}>News coverage</a></li>
        </ul>
      </div>
    </section>
  );
}
