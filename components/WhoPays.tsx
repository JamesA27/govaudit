"use client";
import { useState } from "react";
import T from "@/curated/tax-distribution.json";
import { Toggle } from "./Explorer";
import { dollars, money, pct } from "@/lib/format";

type Src = { title: string; url: string };
export type Wealth = { start: string; end: string; source: Src; groups: { id: string; short: string; label: string; netWorth: number; growth: number; tax: number; rate: number | null }[] };
type Measure = "all" | "income" | "wealth";
type Stop = {
  id: string; short: string; label: string; rate: number; apart?: boolean; est?: boolean;
  say: string; facts: [string, string][]; parts?: [string, number][]; note?: string; sources: Src[];
};
const O = T.ota;
const range = (id: string, label: string) => (id === "d1" || id === "p999" ? label : `The ${label}`);

function stops(m: Measure, w: Wealth): Stop[] {
  if (m === "wealth") {
    return [
      ...w.groups.filter((g) => g.rate !== null).map((g): Stop => ({
        id: g.id, short: g.short, label: g.label, rate: g.rate!, est: true,
        say: g.tax < 0 ? "received more in income tax refunds and credits than it paid in income tax." : `paid ${dollars(g.rate!)} in federal income tax for every $100 its net worth grew.`,
        facts: [["Yearly net worth growth", money(g.growth * 1e9)], ["Yearly federal income tax", money(g.tax * 1e9)], ["Total net worth", money(g.netWorth * 1e9)]],
        note: `Our estimate. It divides Treasury’s 2025 tax table by average yearly growth in net worth from the end of ${w.start.slice(0, 4)} to the end of ${w.end.slice(0, 4)}. No agency publishes this, and families move between groups.`,
        sources: [O.source, w.source],
      })),
      {
        id: "r25", short: "Richest 25", label: "25 richest Americans", rate: T.richest25.rate, apart: true,
        say: `paid $${T.richest25.rate.toFixed(2)} in federal income tax for every $100 their net worth grew.`,
        facts: [["Net worth growth, 2014–18", money(T.richest25.wealthGrowth * 1e9)], ["Federal income tax, 2014–18", money(T.richest25.tax * 1e9)]],
        note: `A different study, older years, and ranked by wealth, not income. Counting every tax, including those paid by the companies they own, another study puts the top 400 at ${T.top400.wealthRate}% of wealth growth plus taxes over 2010–19, against ${T.top400.wealthRateEveryone}% for everyone.`,
        sources: [T.richest25.source, T.top400.source],
      },
    ];
  }
  const list = O.groups.map((g): Stop => {
    const rate = m === "all" ? g.rate : g.parts[0], avg = g.id === "p999" ? null : (g.income / g.families) * 1000;
    return {
      id: g.id, short: g.short, label: g.label, rate,
      say: rate < 0 ? `got back ${pct(-rate)} of its income: refundable credits were larger than ${m === "all" ? "all its federal taxes" : "its income tax"}.` : `paid ${pct(rate)} of its income in federal ${m === "all" ? "taxes" : "income tax"}.`,
      facts: [
        ["Income starts at, family of two", g.floor ? dollars(g.floor) : "$0"],
        ...(avg ? [["Average family income", dollars(Math.round(avg / 100) * 100)] as [string, string]] : []),
        ["Share of all income", pct(g.incomeShare)], ["Share of all federal taxes", pct(g.taxShare)], ["People", `${g.people} million`],
      ],
      parts: m === "all" ? O.partNames.map((n, i) => [n, g.parts[i]]) : undefined,
      sources: [O.source],
    };
  });
  list.push(m === "all" ? {
    id: "t400", short: "Top 400", label: "400 wealthiest Americans", rate: T.top400.rate, apart: true,
    say: `paid ${pct(T.top400.rate)} of their income in taxes of every kind. On the same measure, the whole population paid ${pct(T.top400.everyone)}.`,
    facts: [["Average yearly income", money(T.top400.avgIncome)], ["Everyone, same measure", pct(T.top400.everyone)]],
    parts: T.top400.partNames.map((n, i) => [n, T.top400.parts[i]]),
    note: "A different study, so do not compare it directly with the bars beside it. It covers 2018–20, adds state, local and foreign taxes, and counts profits kept inside companies as the owners’ income.",
    sources: [T.top400.source],
  } : {
    id: "t400", short: "Top 400", label: "400 wealthiest families", rate: T.whiteHouse.rate, apart: true,
    say: `paid ${pct(T.whiteHouse.rate)} of their income in federal income tax, when growth in the value of unsold investments counts as income.`,
    facts: [["Range the authors give", `${T.whiteHouse.low}% to ${T.whiteHouse.high}%`]],
    note: "A different study, so do not compare it directly with the bars beside it. It covers 2010–18. The other groups’ income leaves out gains on unsold investments, except at death.",
    sources: [T.whiteHouse.source],
  });
  return list;
}

const INTRO: Record<Measure, string> = {
  all: "All federal taxes, including the employer’s share of payroll tax and each group’s share of corporate tax, divided by income.",
  income: "Federal income tax alone, divided by income. Below zero means credits paid out more than the tax owed.",
  wealth: "Federal income tax compared with how much each group’s net worth grew. Growth in value is not taxed until something is sold.",
};

export default function WhoPays({ wealth }: { wealth: Wealth }) {
  const [m, setM] = useState<Measure>("all");
  const [at, setAt] = useState<Record<Measure, number>>({ all: 5, income: 5, wealth: 2 });
  const list = stops(m, wealth), i = at[m], s = list[i];
  const hi = Math.max(...list.map((x) => x.rate)), lo = Math.min(0, ...list.map((x) => x.rate)), span = hi - lo;
  const y = (v: number) => ((hi - v) / span) * 100;
  const pick = (n: number) => setAt({ ...at, [m]: n });
  const avg = m === "all" ? O.total.rate : m === "income" ? O.total.incomeTaxRate : null;
  const top = Math.max(...(s.parts ?? []).map(([, v]) => Math.abs(v)), 1);
  const richest = i >= list.length - 1;
  return (
    <section className="block" id="who-pays">
      <div className="lead small">
        <div><h2>Who pays</h2><p className="sub">{INTRO[m]}</p></div>
        <Toggle<Measure> label="Measure" value={m} onChange={setM} options={[["all", "All taxes ÷ income"], ["income", "Income tax ÷ income"], ["wealth", "Income tax ÷ wealth growth"]]} />
      </div>
      <div className="rates" style={{ "--n": list.length } as React.CSSProperties}>
        <div className="plot">
          {avg !== null && <div className="avg" style={{ top: `${y(avg)}%`, width: `${((list.length - 1) / list.length) * 100}%` }}><span>All families {pct(avg)}</span></div>}
          <div className="zero" style={{ top: `${y(0)}%` }} />
          {list.map((x, n) => (
            <button key={x.id} tabIndex={-1} aria-hidden="true" className={`col${n === i ? " on" : ""}${x.apart ? " apart" : ""}`} onClick={() => pick(n)} title={`${x.label}: ${pct(x.rate)}`}>
              <i className={x.rate < 0 ? "neg" : ""} style={{ top: `${y(Math.max(0, x.rate))}%`, height: `${(Math.abs(x.rate) / span) * 100}%` }} />
              {n === i && <b style={x.rate < 0 ? { top: `calc(${y(x.rate)}% + 4px)` } : { bottom: `calc(${100 - y(x.rate)}% + 4px)` }}>{pct(x.rate)}</b>}
            </button>
          ))}
        </div>
        <input type="range" min={0} max={list.length - 1} step={1} value={i} onChange={(e) => pick(+e.target.value)}
          aria-label="Income group, lowest to highest" aria-valuetext={`${s.label}: ${pct(s.rate)}`} />
        <div className="ticks" aria-hidden="true">{list.map((x, n) => <span key={x.id} className={n === i ? "on" : undefined}>{x.short}</span>)}</div>
      </div>
      <div className="detail">
        <div>
          <p className="say"><b>{range(s.id, s.label)}</b> {s.say}</p>
          {s.note && <p className="muted">{s.est && <span className="tag">Estimate</span>}{s.note}</p>}
          <p className="muted">Source: {s.sources.map((x, n) => <span key={x.url}>{n > 0 && "; "}<a href={x.url}>{x.title}</a></span>)}.</p>
        </div>
        <div>
          <dl>{s.facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {s.parts && (
            <ul className="parts" aria-label="Rate by type of tax">
              {s.parts.map(([n, v]) => <li key={n}><span>{n}</span><span className="amt">{pct(v)}</span><i className={v < 0 ? "neg" : ""} style={{ width: `${(Math.abs(v) / top) * 100}%` }} /></li>)}
            </ul>
          )}
        </div>
      </div>
      <details open={richest || undefined}>
        <summary>Why rates fall for the very richest</summary>
        <ul>
          <li><b>Growth is taxed only on sale.</b> Most of their income is rising value in companies they own. If they never sell, no income tax is due.</li>
          <li><b>Heirs start fresh.</b> At death, an asset’s taxable starting value <a href="https://www.law.cornell.edu/uscode/text/26/1014">resets to its current price</a>, so growth during the owner’s life is never subject to income tax. Estate tax can still apply.</li>
          <li><b>Borrowing plays a smaller part.</b> Loans against investments are not income. But <a href="https://taxpolicycenter.org/taxvox/richs-real-tax-trick-isnt-buy-borrow-die">one study</a> finds the top 1% borrow little next to their untaxed gains. Mostly they hold and save.</li>
          <li><b>The numbers are disputed.</b> The <a href="https://www.cato.org/blog/whats-tax-rate-forbes-400">Cato Institute</a> argues that these methods understate what the richest pay and overstate what everyone else does.</li>
        </ul>
      </details>
      <details>
        <summary>See all groups as a table</summary>
        <table><thead><tr><th scope="col">Group</th><th scope="col">Rate</th></tr></thead><tbody>{list.map((x) => <tr key={x.id}><td>{x.label}{x.apart && " (separate study)"}</td><td>{pct(x.rate)}</td></tr>)}</tbody></table>
      </details>
    </section>
  );
}
