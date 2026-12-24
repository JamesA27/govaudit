"use client";
import { useState } from "react";
import T from "@/curated/tax-distribution.json";
import { Toggle } from "./Explorer";
import RateChart, { type Src, type Stop } from "./RateChart";
import { dollars, money, pct } from "@/lib/format";

export type Wealth = { start: string; end: string; source: Src; groups: { id: string; short: string; label: string; netWorth: number; growth: number; tax: number; parts: number[]; rate: number | null }[] };
type Measure = "all" | "income" | "payroll" | "wealth";
const O = T.ota;
/** Payroll tax sits on the baseline, where it is easiest to compare. Colors match the same taxes in the ring above. */
const PARTS: [index: number, color: string][] = [[1, "var(--c2)"], [0, "var(--c1)"], [2, "var(--c3)"], [3, "var(--c4)"], [4, "var(--c7)"]];
const label = (i: number) => (i === 1 ? "Payroll tax, worker and employer" : O.partNames[i]);
const split = (values: number[]) => PARTS.map(([i, color]): [string, number, string] => [label(i), values[i], color]);
const payrollAll = O.groups.reduce((s, g) => s + g.income * g.parts[1], 0) / O.total.income;

function stops(m: Measure, w: Wealth): Stop[] {
  if (m === "wealth") {
    return [
      ...w.groups.filter((g) => g.rate !== null).map((g): Stop => ({
        id: g.id, short: g.short, label: g.label, rate: g.rate!, est: true,
        say: g.tax < 0 ? "received more in refundable credits than it paid in all federal taxes, payroll tax included." : `paid ${dollars(g.rate!)} in federal taxes for every $100 its net worth grew.`,
        facts: [["Yearly net worth growth", money(g.growth * 1e9)], ["Yearly federal taxes", money(g.tax * 1e9)], ["Payroll tax part, both halves", money(g.parts[1] * 1e9)], ["Total net worth", money(g.netWorth * 1e9)]],
        parts: split(g.parts.map((p) => (p / g.growth) * 100)),
        note: `Our estimate. It divides Treasury’s 2025 tax table by average yearly growth in net worth from the end of ${w.start.slice(0, 4)} to the end of ${w.end.slice(0, 4)}. No agency publishes this, and families move between groups.`,
        sources: [O.source, w.source],
      })),
      {
        id: "r25", short: "Richest 25", label: "25 richest Americans", rate: T.richest25.rate, apart: true,
        say: `paid $${T.richest25.rate.toFixed(2)} in federal income tax for every $100 their net worth grew.`,
        facts: [["Net worth growth, 2014–18", money(T.richest25.wealthGrowth * 1e9)], ["Federal income tax, 2014–18", money(T.richest25.tax * 1e9)]],
        note: `Income tax only, unlike the other bars. Payroll tax would barely change it: in 2018 wages were 1.1% of the income these 25 reported. It is a different study with older years, and it ranks people by wealth, not income. Counting every tax, including those paid by the companies they own, another study puts the top 400 at ${T.top400.wealthRate}% of wealth growth plus taxes over 2010–19, against ${T.top400.wealthRateEveryone}% for everyone.`,
        sources: [T.richest25.source, { title: "ProPublica’s method", url: "https://www.propublica.org/article/how-we-calculated-the-true-tax-rates-of-the-wealthiest" }, T.top400.source],
      },
    ];
  }
  const list = O.groups.map((g): Stop => {
    const rate = m === "all" ? g.rate : g.parts[m === "payroll" ? 1 : 0], what = m === "all" ? "taxes" : m === "payroll" ? "payroll tax, counting the employer’s half" : "income tax", avg = g.id === "p999" ? null : (g.income / g.families) * 1000;
    return {
      id: g.id, short: g.short, label: g.label, rate,
      say: rate < 0 ? `got back ${pct(-rate)} of its income: refundable credits were larger than ${m === "all" ? "all its federal taxes" : "its income tax"}.` : `paid ${pct(rate)} of its income in federal ${what}.`,
      facts: [
        ["Income starts at, family of two", g.floor ? dollars(g.floor) : "$0"],
        ...(avg ? [["Average family income", dollars(Math.round(avg / 100) * 100)] as [string, string]] : []),
        ...(avg && m !== "income" ? [["Average payroll tax, both halves", dollars(Math.round(((g.income * g.parts[1]) / g.families) * 0.1) * 100)] as [string, string]] : []),
        ["Share of all income", pct(g.incomeShare)], ["Share of all federal taxes", pct(g.taxShare)], ["People", `${g.people} million`],
      ],
      parts: m === "all" ? split(g.parts) : undefined,
      sources: [O.source],
    };
  });
  if (m === "payroll") return list;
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
  all: "All federal taxes divided by income. Payroll tax counts both what is taken from the paycheck and what the employer pays, since Treasury assumes both come out of wages.",
  income: "Federal income tax alone, divided by income. Below zero means credits paid out more than the tax owed.",
  payroll: "Social Security, Medicare and unemployment tax, from worker and employer, divided by income. It applies to wages, not to investment income, and the Social Security part stops at $184,500 of wages in 2026.",
  wealth: "All federal taxes, payroll included, compared with how much each group’s net worth grew. Growth in value is not taxed until something is sold.",
};

export default function WhoPays({ wealth }: { wealth: Wealth }) {
  const [m, setM] = useState<Measure>("all");
  const [at, setAt] = useState<Record<Measure, number>>({ all: 5, income: 5, payroll: 12, wealth: 2 });
  const list = stops(m, wealth), i = at[m];
  const pick = (n: number) => setAt({ ...at, [m]: n });
  const avg = m === "all" ? O.total.rate : m === "income" ? O.total.incomeTaxRate : m === "payroll" ? payrollAll : null;
  const richest = m !== "payroll" && i >= list.length - 1;
  return (
    <section className="block" id="who-pays">
      <div className="lead small">
        <div><h2>Who pays</h2><p className="sub">{INTRO[m]}</p></div>
        <Toggle<Measure> label="Measure" value={m} onChange={setM} options={[["all", "All taxes"], ["income", "Income tax only"], ["payroll", "Payroll tax only"], ["wealth", "All taxes ÷ wealth growth"]]} />
      </div>
      <RateChart list={list} at={i} onPick={pick} avg={avg} avgLabel="All families" />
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
        {m === "all" ? <div className="scroll"><table><thead><tr><th scope="col">Group</th>{PARTS.map(([p]) => <th key={p} scope="col">{p === 1 ? "Payroll taxes" : O.partNames[p]}</th>)}<th scope="col">All taxes</th></tr></thead><tbody>{O.groups.map((g) => <tr key={g.id}><td>{g.label}</td>{PARTS.map(([p]) => <td key={p}>{pct(g.parts[p])}</td>)}<td><b>{pct(g.rate)}</b></td></tr>)}</tbody></table></div>
        : <table><thead><tr><th scope="col">Group</th><th scope="col">Rate</th></tr></thead><tbody>{list.map((x) => <tr key={x.id}><td>{x.label}{x.apart && " (separate study)"}</td><td>{pct(x.rate)}</td></tr>)}</tbody></table>}
      </details>
    </section>
  );
}
