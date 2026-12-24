import Link from "next/link";
import { money } from "@/lib/format";

type Pair = { amount: number; prior: number };

/** Money in against money out, drawn to one scale, with the gap named. `small` is the one-line form for pages inside a department or tax. */
export default function Balance({ took, spent, when, before = "the year before", planned, links, small, children }: {
  took: Pair; spent: Pair; when: string; before?: string; planned?: boolean; links?: { took: string; spent: string }; small?: boolean; children?: React.ReactNode;
}) {
  const net = took.amount - spent.amount, was = took.prior - spent.prior, over = net < 0, gap = Math.abs(net);
  const word = `${planned ? "Planned " : ""}${over ? "deficit" : "surplus"}`.replace(/^./, (c) => c.toUpperCase());
  const max = Math.max(took.amount, spent.amount), kind = over ? "short" : "extra";
  if (small) return <p className={`balance small ${kind}`}><b>{word}: {money(gap, "long")}</b> <span>{when}. Took in {money(took.amount)}, {planned ? "plans to spend" : "spent"} {money(spent.amount)}.</span></p>;
  const move = Math.sign(was) === Math.sign(net) ? gap - Math.abs(was) : null;
  const bar = (name: string, v: number, has: boolean, href?: string) => (
    <li>
      <span>{href ? <Link href={href}>{name}</Link> : name}</span>
      <div><i style={{ width: `${((has ? max - gap : v) / max) * 100}%` }} />{has && <i className="gap" style={{ width: `${(gap / max) * 100}%` }} />}</div>
      <b>{money(v)}</b>
    </li>
  );
  return (
    <section className={`balance ${kind}`} aria-label="Surplus or deficit">
      <div>
        <h2>{word}</h2>
        <p className="net">{over ? "−" : "+"}{money(gap, "long")}</p>
        <p className="muted">{when}</p>
      </div>
      <div>
        <ul>{bar("Money in", took.amount, !over, links?.took)}{bar("Money out", spent.amount, over, links?.spent)}</ul>
        <p className="muted">{planned ? "Plans to spend" : "Spent"} ${(spent.amount / took.amount).toFixed(2)} for every $1.00 taken in. {move === null ? `The year before had a ${money(Math.abs(was))} ${was < 0 ? "deficit" : "surplus"}.` : `The ${over ? "deficit" : "surplus"} is ${money(Math.abs(move))} ${move > 0 ? "larger" : "smaller"} than ${before}.`} {children}</p>
      </div>
    </section>
  );
}
