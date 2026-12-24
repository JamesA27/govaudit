"use client";
import { day, money, titleCase } from "@/lib/format";
import { useJson } from "@/lib/useJson";
import type { Dept, Node, Vendors } from "@/lib/types";

function Bars({ rows }: { rows: [name: string, amount: number, note?: string][] }) {
  const max = Math.max(...rows.map((r) => r[1]), 1);
  return (
    <ol className="bars">
      {rows.map(([n, v, note]) => <li key={n}><span>{n}{note && <small>{note}</small>}</span><span className="amt">{money(v)}</span><i style={{ width: `${(Math.max(0, v) / max) * 100}%` }} /></li>)}
    </ol>
  );
}

export default function DeptPanel({ dept, program }: { dept: Node; program?: Node }) {
  const d = useJson<Dept>(`states/ca/dept/${dept.org}.json`);
  const paid = useJson<Vendors>(`states/ca/vendors/${dept.org}.json`);
  const text = program ? d?.programs[program.id!.replace(/-\d$/, "")] : d?.about;
  const news = encodeURIComponent(`California ${program ? program.name : dept.name}`);
  if (d === null) return <p className="muted">The details for this department did not load. Reload the page to try again.</p>;
  if (!d) return <p className="muted">Loading details…</p>;
  return (
    <section className="evidence">
      <div className="wide">
        <h2>What it does</h2>
        {text?.length ? text.map((p) => <p key={p} className="para">{p}</p>) : <p>{program ? "The budget gives no description of this program." : "The budget gives no description of this item."}</p>}
        {!program && !!d.staff && <p className="muted">{Math.round(d.staff).toLocaleString("en-US")} positions.</p>}
      </div>
      {d.classes.length > 0 && (
        <div>
          <h2>Where the money comes from</h2>
          <Bars rows={d.classes.length > 1 ? d.classes : d.funds} />
          <p className="muted">{program ? `For the whole department. The budget does not split funding by program here.` : "Planned for this budget year."}</p>
        </div>
      )}
      {paid && paid.vendors.length > 0 && (
        <div>
          <h2>Who it paid</h2>
          <Bars rows={paid.vendors.slice(0, 10).map(([n, v, what]) => [titleCase(n), v, what])} />
          <p className="muted">Largest recipients in the state’s accounting system, {day(paid.from)} to {day(paid.to)}{program && `, for the whole department`}. Benefits and other payments handled outside that system are missing, and totals under $250,000 are left out.</p>
        </div>
      )}
      <div className="links">
        <h2>Look further</h2>
        <ul>
          <li><a href={d.url}>Budget page for this department</a></li>
          <li><a href={`https://news.google.com/search?q=${news}%20budget`}>News coverage</a></li>
          <li><a href="https://www.auditor.ca.gov/reports/">State Auditor reports</a></li>
        </ul>
      </div>
    </section>
  );
}
