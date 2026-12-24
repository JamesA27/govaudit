"use client";
import { useState } from "react";
import Explorer, { Crumbs, Toggle } from "./Explorer";
import { StateBalance } from "./StateBudget";
import RateChart, { type Stop } from "./RateChart";
import Brackets, { type Law } from "./Brackets";
import who from "@/curated/state-who-pays.json";
import ca from "@/curated/california-tax.json";
import { about } from "@/lib/about";
import { change, dollars, money, pct } from "@/lib/format";
import { STATES } from "@/lib/places";
import { idsOf, trailOf, useQuery } from "@/lib/usePath";
import type { StateFile } from "@/lib/types";

type Row = { url: string; ranges: string[]; avg: number[]; total: number[]; sales: number[]; property: number[]; income: number[]; other: number[] };

function allTaxes(code: string): Stop[] {
  const t = (who.states as Record<string, Row>)[code];
  return who.groups.map((g, i): Stop => ({
    id: String(i), short: g.replace("Poorest", "Low"), label: g.replace("Poorest", "poorest").replace(/^(Second|Middle|Fourth|Next|Top)/, (m) => m.toLowerCase()), rate: t.total[i],
    say: `paid ${pct(t.total[i])} of its income in state and local taxes.`,
    facts: [["Family income", t.ranges[i].replace("-", " to ")], ["Average income", dollars(t.avg[i])]],
    parts: [["Sales and excise tax", t.sales[i], "var(--c2)"], ["Property tax", t.property[i], "var(--c1)"], ["Income tax", t.income[i], "var(--c3)"], ["Other taxes", t.other[i], "var(--c4)"]],
    note: `An estimate from a computer model, not tax returns. ${who.note} Renters are counted as paying part of their landlord’s property tax. ITEP favors progressive taxes, and some economists dispute its method.`,
    sources: [{ title: who.source.title, url: t.url }],
  }));
}

function incomeTax(): Stop[] {
  const t = ca.incomeTax;
  return t.groups.map((g, i): Stop => {
    const rate = (g.tax / g.income) * 100;
    return {
      id: String(i), short: g.label.replace("Under ", "<").replace(" and up", "+"), label: `Returns with ${g.label.replace("–", " to ").replace("Under", "under")}`, rate,
      say: `in income paid ${pct(rate)} of it in state income tax.`,
      facts: [["Tax returns", g.returns.toLocaleString("en-US")], ["Share of returns", pct((g.returns / t.totalReturns) * 100, g.returns / t.totalReturns < 0.001 ? 2 : 1)], ["Average income", money(g.income / g.returns)], ["Share of all income tax", pct((g.tax / t.totalTax) * 100)]],
      note: `From actual returns filed by residents for ${t.year}. Income is what the state counts as income, so growth in investments that were not sold is missing.`,
      sources: [t.source],
    };
  });
}

function StateWhoPays({ state }: { state: StateFile }) {
  const isCa = state.code === "ca";
  const [m, setM] = useState<"all" | "income">("all");
  const [at, setAt] = useState({ all: 2, income: 4 });
  const list = m === "all" ? allTaxes(state.code) : incomeTax();
  const lo = list[0].rate, hi = list[list.length - 1].rate;
  return (
    <section className="block" id="who-pays">
      <div className="lead small">
        <div>
          <h2>Who pays</h2>
          <p className="sub">{m === "all"
            ? <>State and local taxes as a share of family income. {Math.abs(lo - hi) < 1 ? `In ${state.name}, the poorest and the richest pay about the same share.` : lo > hi ? `In ${state.name}, the poorest 20% pay a larger share than the richest 1%.` : `In ${state.name}, the richest 1% pay a larger share than the poorest 20%.`}</>
            : "State income tax alone, as a share of income, by size of income."}</p>
        </div>
        {isCa && <Toggle label="Measure" value={m} onChange={setM} options={[["all", "All state and local taxes"], ["income", "Income tax only"]]} />}
      </div>
      <RateChart list={list} at={at[m]} onPick={(n) => setAt({ ...at, [m]: n })} avg={m === "income" ? (ca.incomeTax.totalTax / ca.incomeTax.totalIncome) * 100 : null} avgLabel="All returns" />
      <details>
        <summary>See all groups as a table</summary>
        <table><thead><tr><th scope="col">Group</th><th scope="col">Rate</th></tr></thead><tbody>{list.map((x) => <tr key={x.id}><td>{x.label.replace(/^./, (c) => c.toUpperCase())}</td><td>{pct(x.rate)}</td></tr>)}</tbody></table>
      </details>
      {m === "all" && <p className="muted gapped">No source measures state taxes against growth in wealth. The federal <a href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/federal/taxes/#who-pays`}>Taxes tab</a> does that for the country.</p>}
    </section>
  );
}

export default function StateTaxes({ state }: { state: StateFile }) {
  const [q, set] = useQuery();
  const all = q.view === "all";
  const tree = { ...(all ? state.revenue : state.taxes), name: state.name };
  const trail = trailOf(tree, q.at), node = trail[trail.length - 1], c = change(node.amount, node.prior), top = trail.length === 1;
  const row = STATES.states.find((s) => s.code === state.code)!;
  return (
    <>
      <Crumbs before={[["States", "/states/"]]} trail={trail} onGo={(d) => set({ at: idsOf(trail.slice(0, d + 1)) || undefined })} />
      <div className="lead under">
        <div>
          <h1>{top ? (all ? `Where ${state.name}’s money comes from` : `What ${state.name} taxes`) : node.name}</h1>
          <p className="hero">{money(node.amount, "long")}</p>
          <p className="sub">
            {top ? <>Collected in fiscal {all ? state.fiscalYear : state.taxYear}{c && <>, {c} from the year before</>}.{!all && <> That is {dollars(row.taxes / row.taxPeople)} per resident. Cities, counties and school districts collect their own taxes on top.</>}</>
              : <>{node.amount > 0 && <>{pct((node.amount / tree.amount) * 100)} of all {all ? "state revenue" : "state taxes"}. </>}{c && <>{c} from the year before. </>}{about(node.name)}</>}
          </p>
        </div>
        <div className="controls"><Toggle label="Show" value={all ? "all" : "tax"} options={[["tax", `Taxes, ${state.taxYear}`], ["all", `All revenue, ${state.fiscalYear}`]]} onChange={(v) => set({ view: v === "all" ? v : undefined, at: undefined })} /></div>
      </div>
      <StateBalance state={state} small={!top} />
      <Explorer key={String(all)} trail={trail} noun={top ? (all ? "revenue" : "taxes") : node.name} canOpen={(n) => !!n.children} onOpen={(k) => set({ at: idsOf([...trail, k]) })} onUp={(d) => set({ at: idsOf(trail.slice(0, d + 1)) || undefined })} />
      <p className="source">From the Census Bureau’s {all ? <a href="https://www.census.gov/programs-surveys/gov-finances.html">survey of state government finances</a> : <a href="https://www.census.gov/programs-surveys/stc.html">survey of state tax collections</a>}.</p>
      <StateWhoPays state={state} />
      {state.code === "ca" && <Brackets law={ca.law as Law} title="What California takes from a paycheck" sub="State income tax plus disability insurance, the state payroll tax taken from pay. This is 2026 state law for wages, before credits. Federal tax comes on top." />}
    </>
  );
}
