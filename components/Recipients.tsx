"use client";
import Link from "next/link";
import { useState } from "react";
import CompanyView from "./CompanyView";
import RecipientView from "./RecipientView";
import { day, money, pct, titleCase } from "@/lib/format";
import { useJson } from "@/lib/useJson";
import { useQuery } from "@/lib/usePath";
import type { RecipientIndex, RecipientRow } from "@/lib/types";

const PAGE = 50;

export default function Recipients({ links }: { links: Record<string, [name: string, href: string]> }) {
  const [q, set] = useQuery();
  const index = useJson<RecipientIndex>("recipients.json");
  const [shown, setShown] = useState(PAGE);
  const open = (to: { id?: string; company?: string }) => { set({ id: undefined, company: undefined, ...to }); scrollTo(0, 0); };
  if (q.company) return <CompanyView key={q.company} id={q.company} known={new Set(index?.rows.map((r) => r.id))} onBack={() => open({})} onOpen={(id) => open({ id })} />;
  if (q.id) {
    const row = index?.rows.find((r) => r.id === q.id);
    return <RecipientView key={q.id} id={q.id} row={row} company={index?.companies.find((c) => c.id === row?.company)} links={links} onBack={() => open({})} onCompany={(company) => open({ company })} />;
  }
  if (index === null) return <p>The list of recipients did not load. Reload the page to try again.</p>;
  if (!index) return <p className="muted">Loading recipients…</p>;
  const text = (q.q ?? "").trim().toLowerCase();
  // A company stands in for its registrations, so none is counted twice. A search or filter also looks inside.
  const names = new Map(index.companies.map((c) => [c.id, c.name]));
  const parts = new Map<string, RecipientRow[]>();
  index.rows.forEach((r) => r.company && parts.set(r.company, [...(parts.get(r.company) ?? []), r]));
  const all: Item[] = [
    ...index.companies.map((c) => ({ ...c, company: true, kind: parts.get(c.id)?.[0]?.kind ?? null, note: c.registrations > 1 ? `${c.registrations} registrations combined` : null })),
    ...index.rows.filter((r) => !r.company || text).map((r) => ({ ...r, name: titleCase(r.name), company: false, note: r.company ? `Part of ${names.get(r.company)}${r.state ? `, ${r.state}` : ""}` : null })),
  ];
  const kinds = [...new Set(all.map((r) => r.kind).filter((k): k is string => !!k))].sort();
  const list = all.filter((r) => (!q.kind || r.kind === q.kind) && (!text || r.name.toLowerCase().includes(text))).sort((a, b) => b.amount - a.amount);
  if (q.sort === "open") list.sort((a, b) => uncompeted(b) - uncompeted(a));
  return (
    <>
      <div className="lead"><div>
        <h1>Who gets the money</h1>
        <p className="hero">{(index.companies.length + index.rows.filter((r) => !r.company).length).toLocaleString("en-US")} recipients</p>
        <p className="sub">The largest companies, states, universities and nonprofits on the budget lines we can trace. Amounts are new commitments in fiscal {index.fiscalYear}, not payments. The biggest contractors are shown as whole companies, with all their registrations added up. People who receive benefits are counted on each <Link href="/federal/budget/">budget line</Link>, never named.</p>
      </div></div>
      <div className="filters">
        <input type="search" placeholder="Search by name" aria-label="Search recipients" value={q.q ?? ""} onChange={(e) => { setShown(PAGE); set({ q: e.target.value || undefined }, true); }} />
        <select aria-label="Type" value={q.kind ?? ""} onChange={(e) => { setShown(PAGE); set({ kind: e.target.value || undefined }); }}>
          <option value="">All types</option>{kinds.map((k) => <option key={k}>{k}</option>)}
        </select>
        <select aria-label="Order" value={q.sort ?? ""} onChange={(e) => { setShown(PAGE); set({ sort: e.target.value || undefined }); }}>
          <option value="">Largest first</option><option value="open">Most contract money without competition</option>
        </select>
      </div>
      <div className="scroll">
        <table className="who">
          <thead><tr><th>Name</th><th>Type</th><th>Committed</th><th>Contracts not open to competitors</th></tr></thead>
          <tbody>{list.slice(0, shown).map((r) => (
            <tr key={r.id}>
              <td><button className="linkish" onClick={() => open(r.company ? { company: r.id } : { id: r.id })}>{r.name}</button>{r.note && <small>{r.note}</small>}</td>
              <td>{r.kind ?? "–"}</td><td>{money(r.amount)}</td><td>{r.notCompeted === null ? "–" : pct(r.notCompeted * 100, 0)}</td>
            </tr>))}</tbody>
        </table>
      </div>
      {list.length === 0 && <p>No recipients match. Try fewer words, or clear the type.</p>}
      {list.length > shown && <div className="more"><button onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more</button></div>}
      <p className="source">From <a href="https://www.usaspending.gov">USAspending</a>. The last column is the share of this year’s contract money; a dash means few or no contracts, or more money taken back than committed. Checked {day(index.updated)}.</p>
    </>
  );
}
type Item = Omit<RecipientRow, "state" | "lines" | "company"> & { company: boolean; note: string | null };
const uncompeted = (r: Item) => (r.notCompeted ?? 0) * Math.max(0, r.contracts);
