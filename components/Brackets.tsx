"use client";
import { useState } from "react";
import T from "@/curated/tax-distribution.json";
import { Toggle } from "./Explorer";
import { dollars, pct } from "@/lib/format";

const L = T.law2026;
const LO = 10_000, HI = 5_000_000;
/** The slider is logarithmic: equal steps multiply income by equal amounts. */
const toIncome = (v: number) => {
  const x = LO * (HI / LO) ** (v / 1000), step = x < 100_000 ? 1000 : x < 1_000_000 ? 5000 : 50_000;
  return Math.round(x / step) * step;
};

export default function Brackets() {
  const [who, setWho] = useState<"single" | "joint">("single");
  const [v, setV] = useState(340);
  const income = toIncome(v), law = L[who], taxable = Math.max(0, income - law.deduction);
  const rows = L.rates.map((rate, i) => {
    const from = law.starts[i], to = law.starts[i + 1] ?? Infinity, inside = Math.max(0, Math.min(taxable, to) - from);
    return { rate, from, to, inside, tax: (inside * rate) / 100 };
  });
  const tax = rows.reduce((s, r) => s + r.tax, 0);
  const marginal = [...rows].reverse().find((r) => r.inside > 0)?.rate ?? 0;
  return (
    <section className="block" id="brackets">
      <div className="lead small">
        <div><h2>What the brackets charge</h2><p className="sub">Each rate applies only to the slice of income inside its bracket. This is 2026 law for wages, before credits and payroll tax.</p></div>
        <Toggle label="Filing status" value={who} onChange={setWho} options={[["single", "Single"], ["joint", "Married, joint"]]} />
      </div>
      <label className="income"><span>Yearly income <b>{dollars(income)}</b></span>
        <input type="range" min={0} max={1000} value={v} onChange={(e) => setV(+e.target.value)} aria-valuetext={dollars(income)} /></label>
      <p className="say">Income tax is <b>{dollars(tax)}</b>, or <b>{pct((tax / income) * 100)}</b> of income. The top bracket reached is {marginal}%.</p>
      <div className="scroll">
        <table className="brackets">
          <thead><tr><th scope="col">Rate</th><th scope="col">Taxable income</th><th scope="col">Your income</th><th scope="col">Tax</th></tr></thead>
          <tbody>
            <tr className={income ? "" : "off"}><td>0%</td><td>Standard deduction</td><td>{dollars(Math.min(income, law.deduction))}</td><td>$0</td></tr>
            {rows.map((r) => (
              <tr key={r.rate} className={r.inside ? "" : "off"}>
                <td>{r.rate}%</td><td>{r.to === Infinity ? `Over ${dollars(r.from)}` : `${dollars(r.from)}–${dollars(r.to)}`}</td>
                <td>{dollars(r.inside)}</td><td>{dollars(r.tax)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="source">Source: <a href={L.source.url}>{L.source.title}</a>.</p>
    </section>
  );
}
