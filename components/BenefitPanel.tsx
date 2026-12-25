import Bars from "./Bars";
import { count, dollars, pct } from "@/lib/format";
import type { Benefit } from "@/lib/types";

const PER: Record<string, string> = { week: "a week", month: "a month", year: "a year", return: "a return" };

/** How many people a benefit reaches and who they are. `spent` is the line's full-year total, given only when dividing by the count makes sense. */
export default function BenefitPanel({ b, spent }: { b: Benefit; spent?: number }) {
  const t = b.trend?.rows, now = t?.[t.length - 1], then = t?.[0];
  return (
    <section className="reach">
      <div className="facts">
        <div><h2>Who it reaches</h2><p className="net">{b.rounded && "About "}{count(b.count)}</p><p className="muted">{b.unit}, {b.asOf}</p></div>
        {b.average && <div><h2>Average paid</h2><p className="net">{dollars(b.average.amount)}</p><p className="muted">{PER[b.average.per]}</p></div>}
        {!!spent && spent > 0 && <div><h2>Spending per person</h2><p className="net">{dollars(spent / b.count)}</p><p className="muted">Our estimate: this line’s total for the year divided by the count</p></div>}
      </div>
      {b.note && <p className="muted">{b.note}</p>}
      <div className="evidence">
        {b.breakdowns.map((x) => {
          const all = x.rows.reduce((s, r) => s + r[1], 0);
          return (
            <div key={x.title}>
              <h2>{x.title}{x.asOf && <small>, {x.asOf}</small>}</h2>
              <Bars rows={x.rows.map(([name, n, avg]) => ({ name, value: n, text: count(n), note: <>{n / all < 0.001 ? "Under 0.1%" : pct((n / all) * 100)}{avg !== undefined && `. Average ${dollars(avg)} ${PER[x.averagePer!]}`}</> }))} />
              {(x.note || x.source) && <p className="muted">{x.note} {x.source && <a href={x.source.url}>{x.source.name}</a>}</p>}
            </div>
          );
        })}
        {t && now && then && t.length > 1 && (
          <div>
            <h2>Over time</h2>
            <Bars rows={t.map(([y, n]) => ({ name: y, value: n, text: count(n) }))} />
            <p className="muted">{b.trend!.label}. {now[1] === then[1] ? "No change" : `${now[1] > then[1] ? "Up" : "Down"} ${pct((Math.abs(now[1] - then[1]) / then[1]) * 100, 0)}`} since {then[0]}.</p>
          </div>
        )}
      </div>
      <p className="muted">Source: <a href={b.source.url}>{b.source.name}</a>. The government publishes these counts, never names.</p>
    </section>
  );
}
