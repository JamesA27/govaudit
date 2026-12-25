"use client";
import Link from "next/link";
import Bars from "./Bars";
import Trail from "./Trail";
import { count, day, money, month, pct, titleCase } from "@/lib/format";
import { useJson } from "@/lib/useJson";
import type { Award, CompanyRow, Recipient, RecipientRow } from "@/lib/types";

/** Drops the staffing code some agencies put in front of a description, such as IGF::OT::IGF. */
const tidy = (s: string) => (/^\d+!/.test(s) ? "" : s.replace(/IGF::\w+::IGF\W*/gi, "").trim() || s); // old records hold only codes, as in 200204!008532
/** Record codes in capitals, as a sentence without the regulation it cites. */
const plain = (s: string) => { const t = s.replace(/\s*\(FAR .*$/i, "").replace(/-\s*OTHER$/i, "").replace(/(\w)- /g, "$1: "); return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase(); };
const share = (v: number) => (v < 1 && v > 0.9995 ? "over 99.9%" : pct(v * 100));
type Part = [label: string, amount: number, color: string];

/** One bar split into shares of a total. Hidden when money taken back makes a share negative. */
function Split({ total, parts }: { total: number; parts: Part[] }) {
  const rest = total - parts.reduce((s, p) => s + p[1], 0);
  const all: Part[] = [...parts, ["Not recorded or other", rest, "var(--small)"]];
  if (total <= 0 || all.some((p) => p[1] < -0.005 * total)) return <p>More money was taken back than committed in some categories this year, so shares would mislead.</p>;
  const shown = all.filter((p) => p[1] > 0.0005 * total);
  return (
    <>
      <div className="takes">{shown.map(([l, v, c]) => <i key={l} style={{ width: `${(v / total) * 100}%`, background: c }} />)}</div>
      <ul className="key">{shown.map(([l, v, c]) => <li key={l}><i style={{ background: c }} />{l} <b>{share(v / total)}</b></li>)}</ul>
    </>
  );
}

function AwardItem({ a, today }: { a: Award; today: string }) {
  const over = a.end && a.end < today;
  const facts: [string, React.ReactNode][] = [];
  if (a.start) facts.push(["Runs", <>{month(a.start)} to {a.end ? month(a.end) : "no end date"}{over && " (ended)"}</>]);
  if (a.kind === "contract") {
    if (a.ceiling && a.ceiling >= a.amount) facts.push(["Limit", <>{money(a.ceiling)}, {pct((a.amount / a.ceiling) * 100, 0)} committed so far</>]);
    facts.push(["Competition", a.competed === null ? "Not recorded" : <>{a.competed ? "Open to competitors" : "Not open to competitors"}{a.offers !== null && `, ${a.offers} ${a.offers === 1 ? "offer" : "offers"}`}{a.why && <small>Reason given: {plain(a.why)}</small>}</>]);
    if (a.pricing) facts.push(["Pricing", plain(a.pricing)]);
    if (a.changes !== undefined) facts.push(["Changes since signing", a.changes.toLocaleString("en-US")]);
  }
  if (a.passedOn) facts.push(["Passed to others", <>{money(a.passedOn[1])} in {a.passedOn[0].toLocaleString("en-US")} reported payments</>]);
  if (a.ended?.length) facts.push(["Terminations", <>{a.ended.slice(-3).map(([d, what, v], i) => <small key={i}>{day(d)}: {what}{v < 0 && `, ${money(-v)} taken back`}</small>)}{a.ended.length > 3 && <small>and {a.ended.length - 3} earlier</small>}</>]);
  return (
    <li>
      <h3><span>{titleCase(tidy(a.description)) || "No description given"}</span><span className="amt">{money(a.amount)}</span></h3>
      <p className="muted">{[a.product && `Bought: ${plain(a.product)}`, a.program && `Program: ${a.program}`, a.agency].filter(Boolean).join(". ")}</p>
      {a.goal && <details><summary>What the program is for</summary><p className="para">{a.goal}{a.goal.length >= 400 && "…"}</p></details>}
      <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <a href={`https://www.usaspending.gov/award/${encodeURIComponent(a.key)}`}>Full record, {a.id}</a>
    </li>
  );
}

/** What it sold and how it won the work. The same for one registration and for a whole company. */
export function Money({ r }: { r: Pick<Recipient, "competition" | "pricing" | "bought" | "programs" | "agencies"> }) {
  const c = r.competition, p = r.pricing;
  return (
    <>
      {c && c.total !== 0 && (
        <div>
          <h2>Did it compete for its contracts?</h2>
          <Split total={c.total} parts={[["Open to competitors", c.yes, "var(--c1)"], ["Not open to competitors", c.no, "var(--c2)"]]} />
          <p className="muted">Share of {money(c.total)} in contract commitments this year. Work can skip competition legally, for example when only one company can build it.</p>
        </div>
      )}
      {p && c && c.total !== 0 && (
        <div>
          <h2>Who pays if costs run over?</h2>
          <Split total={c.total} parts={[["Mostly the company: fixed price", p.fixed, "var(--c1)"], ["Mostly taxpayers: costs repaid", p.cost, "var(--c2)"], ["Taxpayers: paid by the hour", p.hours, "var(--c4)"]]} />
          <p className="muted">Based on how each contract is priced. Some fixed-price contracts split overruns up to a limit.</p>
        </div>
      )}
      {r.bought.length > 0 && <div><h2>What the government bought</h2><Bars rows={r.bought.map(([n, v]) => ({ name: plain(n), value: v, text: money(v) }))} /></div>}
      {r.programs.length > 0 && <div><h2>Grant programs that fund it</h2><Bars rows={r.programs.map(([n, v]) => ({ name: titleCase(n), value: v, text: money(v) }))} /></div>}
      {r.agencies.length > 0 && <div><h2>Agencies that pay it</h2><Bars rows={r.agencies.map(([n, v]) => ({ name: n, value: v, text: money(v) }))} /></div>}
    </>
  );
}

export function Work({ awards, title = "Its largest awards" }: { awards: Award[]; title?: string }) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      {awards.length > 0 && (
        <div className="wide">
          <h2>{title}</h2>
          <ul className="awards">{awards.map((a) => <AwardItem key={a.key} a={a} today={today} />)}</ul>
          <p className="muted">Amounts are committed over the life of each award. A termination can end one order or part of the work, not always the whole contract. Payments passed to others are reported by the recipient and are often incomplete.</p>
        </div>
      )}
      <div>
        <h2>Was the work any good?</h2>
        <p className="para">Public records mostly cannot say. Agencies grade contractors on quality, cost and schedule, but <a href="https://www.govinfo.gov/content/pkg/FR-2012-09-06/html/2012-21973.htm">those grades are withheld from the public</a>. What is public: whether it competed, what was bought, contract changes and terminations, all shown here, and the audits linked below.</p>
      </div>
    </>
  );
}

export default function RecipientView({ id, row, company, links, onBack, onCompany }: { id: string; row?: RecipientRow; company?: CompanyRow; onCompany: (id: string) => void; links: Record<string, [name: string, href: string]>; onBack: () => void }) {
  const r = useJson<Recipient>(`recipients/${id}.json`);
  const trail = (name: string) => <Trail steps={[{ label: "Budget", href: "/federal/budget/" }, { label: "Recipients", onClick: onBack }, { label: name }]} />;
  if (r === null) return <>{trail("Not found")}<p>We have no profile for this recipient yet. <a href={`https://www.usaspending.gov/recipient/${encodeURIComponent(id)}/latest`}>See it on USAspending</a>.</p></>;
  if (!r) return <p className="muted">Loading records…</p>;
  const name = titleCase(r.name), q = encodeURIComponent(name);
  const taxExempt = r.kind === "Nonprofit" || r.kind === "University or college";
  const from = (row?.lines ?? []).filter(([path]) => links[path]).sort((a, b) => b[1] - a[1]);
  return (
    <>
      {trail(name)}
      <div className="lead under">
        <div>
          <h1>{name}</h1>
          <p className="hero">{money(r.amount, "long")}</p>
          <p className="sub">
            New federal commitments in fiscal {r.fiscalYear}, from every agency, after money taken back.
            {r.kind && ` ${r.kind}`}{r.city && `${r.kind ? "," : ""} ${titleCase(r.city)}${r.state ? `, ${r.state}` : r.country ? `, ${titleCase(r.country)}` : ""}`}{(r.kind || r.city) && "."}
            {r.parent && !company && ` Owned by ${titleCase(r.parent)}.`} This covers one federal registration{r.uei && ` (${r.uei})`}. {company ? <>It is part of <button className="linkish" onClick={() => onCompany(company.id)}>{company.name}</button>, which got {money(company.amount)} in all.</> : "Large organizations often hold several."}
          </p>
        </div>
      </div>
      <section className="evidence">
        <Money r={r} />
        <div><h2>By year</h2><Bars rows={r.years.map(([y, v]) => ({ name: y, value: v, text: money(v) }))} /><p className="muted">New commitments each fiscal year. A large contract signed in one year can pay out over many.</p></div>
        <Work awards={r.awards} />
        <div className="links">
          <h2>Check it yourself</h2>
          <ul>
            <li><a href={`https://www.usaspending.gov/recipient/${r.id}/latest`}>Every award, on USAspending</a></li>
            {r.uei && <li><a href={`https://sam.gov/search/?index=_all&page=1&keywords=${r.uei}`}>Registration and any ban from federal work, on SAM.gov</a></li>}
            <li><a href={`https://www.gao.gov/search?keyword=${q}`}>Government audits (GAO)</a></li>
            <li><a href={`https://www.oversight.gov/reports/federal?search_api_fulltext=${q}`}>Inspector general reports</a></li>
            {taxExempt && <li><a href={`https://projects.propublica.org/nonprofits/search?q=${q}`}>Tax returns of nonprofits, on ProPublica</a></li>}
            <li><a href={`https://news.google.com/search?q=${q}%20federal%20${r.contracts > 0 ? "contract" : "grant"}`}>News coverage</a></li>
          </ul>
        </div>
        {from.length > 0 && <div><h2>Budget lines that list it</h2><ul className="links">{from.map(([path]) => <li key={path}><Link href={links[path][1]}>{links[path][0]}</Link></li>)}</ul></div>}
      </section>
      <footer className="source"><p>From <a href="https://www.usaspending.gov">USAspending</a>, as reported by agencies. Checked {day(r.updated)}.</p></footer>
    </>
  );
}
