"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import shapes from "@/public/data/states-map.json";
import who from "@/curated/state-who-pays.json";
import { Toggle } from "./Explorer";
import { day, dollars, money, pct } from "@/lib/format";
import { STATES, type StateRow } from "@/lib/places";
import { useQuery } from "@/lib/usePath";

type Id = "change" | "balance" | "person" | "tax";
type Measure = { title: string; sub: string; value: (s: StateRow) => number; show: (v: number) => string; say: (s: StateRow, v: number) => string; ends: [string, string]; cap: number; from?: number };
const T = who.states as Record<string, { total: number[] }>;
const signed = (v: number) => `${v > 0 ? "+" : ""}${pct(v)}`;
const FY = STATES.fiscalYear;

const M: Record<Id, Measure> = {
  change: {
    title: "How state spending changed", sub: `Figures are for fiscal ${FY}, not adjusted for inflation.`, value: (s) => (s.spending / s.spendingPrior - 1) * 100, show: signed, cap: 12,
    say: (s, v) => `spent ${money(s.spending, "long")}, ${v >= 0 ? "up" : "down"} ${pct(Math.abs(v))}`, ends: ["Spending fell", "Spending rose"],
  },
  balance: {
    title: "Which states spent more than they took in", sub: `The map shows the gap as a share of spending in fiscal ${FY}. States can cover a gap with reserves or borrowing.`, value: (s) => ((s.revenue - s.spending) / s.spending) * 100, show: signed, cap: 15,
    say: (s) => `${s.revenue >= s.spending ? "took in" : "spent"} ${money(Math.abs(s.revenue - s.spending), "long")} more than it ${s.revenue >= s.spending ? "spent" : "took in"}`, ends: ["Spent more", "Took in more"],
  },
  person: {
    title: "What states spend per resident", sub: `All state spending in fiscal ${FY}, including federal money passed through, divided by population.`, value: (s) => s.spending / s.people, show: dollars, cap: 17000, from: 5000,
    say: (s, v) => `spent ${dollars(v)} per resident`, ends: ["$5,000", "$17,000"],
  },
  tax: {
    title: "Who pays a bigger share of income", sub: "The map shows the difference between the two rates, in percentage points.", value: (s) => T[s.code].total[6] - T[s.code].total[0], show: (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}`, cap: 10,
    say: (s) => `takes ${pct(T[s.code].total[0])} of income from the poorest 20% and ${pct(T[s.code].total[6])} from the richest 1%`, ends: ["Poorest pay more", "Richest pay more"],
  },
};

function shade(m: Measure, v: number) {
  if (m.from !== undefined) return `color-mix(in oklab, var(--fill) ${Math.round(12 + 88 * Math.min(1, Math.max(0, (v - m.from) / (m.cap - m.from))))}%, var(--mid))`;
  return `color-mix(in oklab, var(${v < 0 ? "--low" : "--high"}) ${Math.round(Math.min(1, Math.abs(v) / m.cap) * 100)}%, var(--mid))`;
}

export default function StatesMap() {
  const [q, set] = useQuery();
  const [hot, setHot] = useState<string | null>(null);
  const router = useRouter();
  const id = (q.by && q.by in M ? q.by : "change") as Id, m = M[id];
  const ranked = STATES.states.map((s) => ({ s, v: m.value(s) })).sort((a, b) => b.v - a.v);
  const tip = ranked.find((r) => r.s.code === hot);
  const count = id === "tax" ? ranked.filter((r) => r.v < 0).length : id === "balance" ? ranked.filter((r) => r.v < 0).length : id === "change" ? ranked.filter((r) => r.v > 0).length : null;
  const top = Math.max(...ranked.map((r) => Math.abs(r.v)));
  return (
    <>
      <div className="lead">
        <div>
          <h1>{m.title}</h1>
          <p className="hero">{count === null ? `${dollars(ranked[49].v)} to ${dollars(ranked[0].v)}` : `${count} of 50 states`}</p>
          <p className="sub">{id === "tax" ? "take a larger share of income from the poorest 20% than from the richest 1%. " : id === "balance" ? "spent more than they took in. " : id === "change" ? "spent more than the year before. " : ""}{m.sub}</p>
        </div>
      </div>
      <Toggle<Id> label="Color the map by" value={id} onChange={(v) => set({ by: v === "change" ? undefined : v })}
        options={[["change", "Spending change"], ["balance", "Surplus or deficit"], ["person", "Spending per resident"], ["tax", "Taxes, poorest vs. richest"]]} />
      <div className="usmap">
        <svg viewBox="0 0 975 610" aria-hidden="true" onMouseLeave={() => setHot(null)}>
          {ranked.map(({ s, v }) => (
            <path key={s.code} d={(shapes as Record<string, string>)[s.code]} style={{ fill: shade(m, v) }} className={hot === s.code ? "hot" : undefined}
              onMouseEnter={() => setHot(s.code)} onClick={() => router.push(`/states/${s.code}/budget/`)} />
          ))}
          {hot && <path className="ring" d={(shapes as Record<string, string>)[hot]} />}
        </svg>
        <p className="readout">{tip ? <><b>{tip.s.name}</b> {m.say(tip.s, tip.v)}.</> : "Select a state to open it."}</p>
        <div className="scale" aria-hidden="true">
          <span>{m.ends[0]}</span><i className={m.from === undefined ? "two" : "one"} /><span>{m.ends[1]}</span>
        </div>
      </div>
      <section className="block">
        <h2>All states, highest first</h2>
        <ol className="ranks">
          {ranked.map(({ s, v }) => (
            <li key={s.code} onMouseEnter={() => setHot(s.code)} onMouseLeave={() => setHot(null)}>
              <Link href={`/states/${s.code}/budget/`}>{s.name}</Link><span className="amt">{m.show(v)}</span>
              <i style={{ width: `${(Math.abs(v) / top) * 100}%`, background: m.from !== undefined ? "var(--fill)" : v < 0 ? "var(--low)" : "var(--high)" }} />
            </li>
          ))}
        </ol>
      </section>
      <p className="source">
        {id === "tax"
          ? <>From <a href={who.source.url}>{who.source.title}</a>. {who.note} ITEP is a research group that favors progressive taxes; its method is widely used, and some economists dispute it.</>
          : <>From the Census Bureau’s <a href="https://www.census.gov/programs-surveys/gov-finances.html">survey of state government finances</a>, the newest that covers every state on equal terms. It leaves out pensions, unemployment benefits, state utilities and liquor stores. Checked {day(STATES.updated)}.</>}
      </p>
    </>
  );
}
