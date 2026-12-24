"use client";
import Explorer, { Crumbs, Toggle } from "./Explorer";
import WhoPays, { type Wealth } from "./WhoPays";
import Brackets from "./Brackets";
import Balance from "./Balance";
import { about } from "@/lib/about";
import { change, day, money, pct } from "@/lib/format";
import { idsOf, trailOf, useQuery } from "@/lib/usePath";
import type { Period } from "@/lib/types";

export default function Taxes({ periods, wealth }: { periods: (Pick<Period, "asOf" | "fiscalYear" | "label" | "revenue"> & { spent: { amount: number; prior: number } })[]; wealth: Wealth }) {
  const [q, set] = useQuery();
  const period = (q.fy && periods.find((p) => String(p.fiscalYear) === q.fy)) || periods[0];
  const trail = trailOf(period.revenue, q.at);
  const node = trail[trail.length - 1], root = trail[0], c = change(node.amount, node.prior);
  const ytd = period.label !== "Full year", fy = period === periods[0] ? "" : `?fy=${period.fiscalYear}`;
  return (
    <>
      {trail.length > 1 && <Crumbs trail={trail} onGo={(d) => set({ at: idsOf(trail.slice(0, d + 1)) || undefined })} />}
      <div className={trail.length > 1 ? "lead under" : "lead"}>
        <div>
          <h1>{trail.length === 1 ? "Where the money comes from" : node.name}</h1>
          <p className="hero">{money(node.amount, "long")}</p>
          <p className="sub">
            {trail.length === 1 ? <>Collected {ytd ? `so far in fiscal ${period.fiscalYear}` : `in fiscal ${period.fiscalYear}`}{c && <>, {c} from {ytd ? "the same months a year before" : "the year before"}</>}.</>
              : <>{node.amount > 0 && <>{pct((node.amount / root.amount) * 100)} of all revenue. </>}{c && <>{c} from the year before. </>}{about(node.name)}</>}
          </p>
        </div>
        {periods.length > 1 && (
          <div className="controls">
            <Toggle label="Period" value={String(period.fiscalYear)} options={periods.map((p) => [String(p.fiscalYear), p.label === "Full year" ? `Fiscal ${p.fiscalYear}` : `${p.fiscalYear} so far`])}
              onChange={(v) => set({ fy: v === String(periods[0].fiscalYear) ? undefined : v })} />
          </div>
        )}
      </div>
      <Balance took={root} spent={period.spent} small={trail.length > 1} links={{ took: `/federal/taxes/${fy}`, spent: `/federal/budget/${fy}` }}
        when={ytd ? `Federal government, fiscal ${period.fiscalYear} through ${day(period.asOf)}` : `Federal government, fiscal ${period.fiscalYear}`} before={ytd ? "in the same months a year before" : undefined} />
      <Explorer trail={trail} noun={trail.length === 1 ? "revenue" : node.name} canOpen={(n) => !!n.children} onOpen={(k) => set({ at: idsOf([...trail, k]) })} onUp={(d) => set({ at: idsOf(trail.slice(0, d + 1)) || undefined })} />
      <p className="source">Net receipts through {day(period.asOf)}, from the <a href="https://fiscaldata.treasury.gov/datasets/monthly-treasury-statement/receipts-of-the-u-s-government">Monthly Treasury Statement</a>.</p>
      <WhoPays wealth={wealth} />
      <Brackets />
    </>
  );
}
