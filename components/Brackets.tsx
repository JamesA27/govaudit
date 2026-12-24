"use client";
import { useState } from "react";
import T from "@/curated/tax-distribution.json";
import { Toggle } from "./Explorer";
import { dollars, pct } from "@/lib/format";

type Line = { by: string; label: string; rate: number; upTo?: number; over?: { single: number; joint: number } };
type Side = { starts: number[]; deduction: number };
export type Law = { year: number; rates: number[]; single: Side; joint: Side; source: { title: string; url: string }; payroll: { lines: Line[]; note: string; source: { title: string; url: string } }; surcharge?: { over: number; rate: number; label: string } };
const LO = 10_000, HI = 5_000_000;
/** The slider is logarithmic: equal steps multiply income by equal amounts. */
const toIncome = (v: number) => {
  const x = LO * (HI / LO) ** (v / 1000), step = x < 100_000 ? 1000 : x < 1_000_000 ? 5000 : 50_000;
  return Math.round(x / step) * step;
};

export default function Brackets({
  law: L = T.law2026 as Law, title = "What a paycheck is taxed",
  sub = "Federal income tax plus both halves of payroll tax: the part taken from your pay and the part your employer pays on top. This is 2026 law for wages, before credits.",
}: { law?: Law; title?: string; sub?: string }) {
  const [who, setWho] = useState<"single" | "joint">("single");
  const [v, setV] = useState(340);
  const income = toIncome(v), law = L[who], taxable = Math.max(0, income - law.deduction);
  const rows = L.rates.map((rate, i) => {
    const from = law.starts[i], to = law.starts[i + 1] ?? Infinity, inside = Math.max(0, Math.min(taxable, to) - from);
    return { rate, from, to, inside, tax: (inside * rate) / 100 };
  });
  const extra = L.surcharge ? { inside: Math.max(0, taxable - L.surcharge.over), ...L.surcharge } : null;
  const tax = rows.reduce((s, r) => s + r.tax, 0) + (extra ? (extra.inside * extra.rate) / 100 : 0);
  const payroll = L.payroll.lines.map((l) => {
    const inside = l.over ? Math.max(0, income - l.over[who]) : Math.min(income, l.upTo ?? Infinity);
    return { ...l, inside, tax: (inside * l.rate) / 100, from: l.over ? `Wages over ${dollars(l.over[who])}` : l.upTo ? `Wages up to ${dollars(l.upTo)}` : "All wages" };
  });
  const by = (x: string) => payroll.filter((l) => l.by === x).reduce((s, l) => s + l.tax, 0);
  const yours = by("you"), theirs = by("employer"), all = tax + yours + theirs, cost = income + theirs;
  const pieces: [string, number, string][] = [["Income tax", tax, "var(--c1)"], ["Payroll tax from your pay", yours, "var(--c2)"], ...(theirs ? [["Payroll tax your employer pays", theirs, "var(--c4)"] as [string, number, string]] : [])];
  const marginal = [...rows].reverse().find((r) => r.inside > 0)?.rate ?? 0;
  return (
    <section className="block" id="brackets">
      <div className="lead small">
        <div><h2>{title}</h2><p className="sub">{sub}</p></div>
        <Toggle label="Filing status" value={who} onChange={setWho} options={[["single", "Single"], ["joint", "Married, joint"]]} />
      </div>
      <label className="income"><span>Yearly income <b>{dollars(income)}</b></span>
        <input type="range" min={0} max={1000} value={v} onChange={(e) => setV(+e.target.value)} aria-valuetext={dollars(income)} /></label>
      <p className="say">Total tax is <b>{dollars(all)}</b>, or <b>{pct((all / cost) * 100)}</b> of {theirs ? <>the {dollars(cost)} it costs to employ you</> : "income"}.{theirs > 0 && yours + theirs > tax && " At this income, payroll tax takes more than income tax."}</p>
      <div className="takes" aria-hidden="true">{pieces.map(([n, v, c]) => <i key={n} style={{ width: `${(v / cost) * 100}%`, background: c }} />)}</div>
      <ul className="key">{pieces.map(([n, v, c]) => <li key={n}><i style={{ background: c }} />{n} <b>{dollars(v)}</b></li>)}<li><i className="left" />Left after these taxes <b>{dollars(cost - all)}</b></li></ul>
      <div className="scroll">
        <table className="brackets">
          <thead><tr><th scope="col">Rate</th><th scope="col">Applies to</th><th scope="col">Your income</th><th scope="col">Tax</th></tr></thead>
          <tbody>
            <tr className="part"><th scope="rowgroup" colSpan={3}>Income tax. Each rate covers only the slice inside its bracket. You reach {marginal}%.</th><td>{dollars(tax)}</td></tr>
            <tr className={income ? "" : "off"}><td>0%</td><td>Standard deduction</td><td>{dollars(Math.min(income, law.deduction))}</td><td>$0</td></tr>
            {rows.map((r) => (
              <tr key={r.rate} className={r.inside ? "" : "off"}>
                <td>{r.rate}%</td><td>{r.to === Infinity ? `Over ${dollars(r.from)}` : `${dollars(r.from)}–${dollars(r.to)}`}</td>
                <td>{dollars(r.inside)}</td><td>{dollars(r.tax)}</td>
              </tr>
            ))}
            {extra && <tr className={extra.inside ? "" : "off"}><td>+{extra.rate}%</td><td>{extra.label}, over {dollars(extra.over)}</td><td>{dollars(extra.inside)}</td><td>{dollars((extra.inside * extra.rate) / 100)}</td></tr>}
            {[["you", "Payroll tax from your pay", yours] as const, ["employer", "Payroll tax your employer pays", theirs] as const].filter((g) => payroll.some((l) => l.by === g[0])).flatMap(([id, name, total]) => [
              <tr key={id} className="part"><th scope="rowgroup" colSpan={3}>{name}</th><td>{dollars(total)}</td></tr>,
              ...payroll.filter((l) => l.by === id).map((l) => <tr key={id + l.label} className={l.inside ? "" : "off"}><td>{l.rate}%</td><td>{l.label}. {l.from}</td><td>{dollars(l.inside)}</td><td>{dollars(l.tax)}</td></tr>),
            ])}
          </tbody>
        </table>
      </div>
      <p className="source">{L.payroll.note} Sources: <a href={L.source.url}>{L.source.title}</a>; <a href={L.payroll.source.url}>{L.payroll.source.title}</a>.</p>
    </section>
  );
}
