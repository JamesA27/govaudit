"use client";
import { useState } from "react";
import { Money, Work } from "./RecipientView";
import Trail from "./Trail";
import { day, money, pct, titleCase } from "@/lib/format";
import { useJson } from "@/lib/useJson";
import type { Company } from "@/lib/types";

const FIRST = 12;

/** A parent company: every registration it holds, added up. `known` lists the registrations that have a profile of their own. */
export default function CompanyView({ id, known, onBack, onOpen }: { id: string; known: Set<string>; onBack: () => void; onOpen: (id: string) => void }) {
  const r = useJson<Company>(`companies/${id}.json`);
  const [all, setAll] = useState(false);
  const trail = (name: string) => <Trail steps={[{ label: "Budget", href: "/federal/budget/" }, { label: "Recipients", onClick: onBack }, { label: name }]} />;
  if (r === null) return <>{trail("Not found")}<p>We have no page for this company.</p></>;
  if (!r) return <p className="muted">Loading records…</p>;
  const q = encodeURIComponent(r.name.replace(/ \(.*$/, "")), regs = r.registrations;
  return (
    <>
      {trail(r.name)}
      <div className="lead under">
        <div>
          <h1>{r.name}</h1>
          <p className="hero">{money(r.amount, "long")}</p>
          <p className="sub">
            New federal commitments in fiscal {r.fiscalYear}, from every agency, after money taken back. This adds up {regs.length === 1 ? "its one registration" : `${regs.length} federal registrations`} with activity this year. {r.note}
          </p>
        </div>
      </div>
      <section className="evidence">
        <Money r={r} />
        <div className="wide">
          <h2>Where the money goes inside it</h2>
          <div className="scroll">
            <table className="who">
              <thead><tr><th>Registration</th><th>Committed</th><th>Share</th></tr></thead>
              <tbody>{(all ? regs : regs.slice(0, FIRST)).map(([rid, name, v]) => (
                <tr key={rid}>
                  <td>{known.has(rid) ? <button className="linkish" onClick={() => onOpen(rid)}>{titleCase(name)}</button> : <a href={`https://www.usaspending.gov/recipient/${encodeURIComponent(rid)}/latest`}>{titleCase(name)}</a>}</td>
                  <td>{money(v)}</td><td>{v > 0 && r.amount > 0 ? (v / r.amount < 0.001 ? "Under 0.1%" : pct((v / r.amount) * 100)) : "–"}</td>
                </tr>))}</tbody>
            </table>
          </div>
          {!all && regs.length > FIRST && <div className="more"><button onClick={() => setAll(true)}>Show all {regs.length}</button></div>}
          <p className="muted">Companies register each office or subsidiary separately, often under the same name. A negative amount means more was taken back than committed.</p>
        </div>
        <Work awards={r.awards} title="Its largest contracts active this year" />
        <div className="links">
          <h2>Check it yourself</h2>
          <ul>
            <li><a href={`https://www.gao.gov/search?keyword=${q}`}>Government audits (GAO)</a></li>
            <li><a href={`https://www.oversight.gov/reports/federal?search_api_fulltext=${q}`}>Inspector general reports</a></li>
            <li><a href={`https://news.google.com/search?q=${q}%20federal%20contract`}>News coverage</a></li>
          </ul>
        </div>
      </section>
      <footer className="source"><p>From <a href="https://www.usaspending.gov">USAspending</a>, as reported by agencies. We chose which records belong to each company by hand, because the published ownership links are partly out of date. Joint ventures registered on their own are left out. Checked {day(r.updated)}.</p></footer>
    </>
  );
}
