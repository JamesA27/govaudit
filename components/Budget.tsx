"use client";
import Explorer, { Crumbs, Toggle } from "./Explorer";
import EvidencePanel from "./Evidence";
import BenefitPanel from "./BenefitPanel";
import Balance from "./Balance";
import { about } from "@/lib/about";
import { change, day, money, pct } from "@/lib/format";
import { idsOf, trailOf, useQuery } from "@/lib/usePath";
import type { Benefits, Node, Period } from "@/lib/types";

type P = Omit<Period, "revenue"> & { revenue: { amount: number; prior: number } };
const months = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

export default function Budget({ periods, evidence, evidenceUpdated, benefits }: { periods: P[]; benefits: Benefits; evidence: Record<string, string>; evidenceUpdated: string }) {
  const [q, set] = useQuery();
  const period = (q.fy && periods.find((p) => String(p.fiscalYear) === q.fy)) || periods[0];
  const by = q.by === "agency" ? "agency" : "purpose";
  const trail = trailOf(period[by], q.at);
  const node = trail[trail.length - 1], root = trail[0];
  const ytd = period.label !== "Full year";
  const canOpen = (n: Node) => !n.residual;
  const fy = period === periods[0] ? "" : `?fy=${period.fiscalYear}`;
  const benefit = benefits.programs[benefits.index[node.path]];
  const c = change(node.amount, node.prior);
  return (
    <>
      {trail.length > 1 && <Crumbs trail={trail} onGo={(d) => set({ at: idsOf(trail.slice(0, d + 1)) || undefined })} />}
      <div className={trail.length > 1 ? "lead under" : "lead"}>
        <div>
          <h1>{trail.length === 1 ? "Where the money goes" : node.name}</h1>
          <p className="hero">{money(node.amount, "long")}</p>
          <p className="sub">
            {trail.length === 1
              ? <>Spent {ytd ? <>from October {period.fiscalYear - 1} through {months(period.asOf)}</> : <>in fiscal {period.fiscalYear}</>}.</>
              : <>{node.amount > 0 && <>{pct((node.amount / root.amount) * 100)} of all spending. </>}{c && <>{c} from the {ytd ? "same months a year" : "year"} before. </>}{about(node.name)}</>}
          </p>
        </div>
        <div className="controls">
          <Toggle label="Group by" value={by} options={[["purpose", "By purpose"], ["agency", "By agency"]]} onChange={(v) => set({ by: v === "agency" ? v : undefined, at: undefined })} />
          {periods.length > 1 && (
            <Toggle label="Period" value={String(period.fiscalYear)} options={periods.map((p) => [String(p.fiscalYear), p.label === "Full year" ? `Fiscal ${p.fiscalYear}` : `${p.fiscalYear} so far`])}
              onChange={(v) => set({ fy: v === String(periods[0].fiscalYear) ? undefined : v })} />
          )}
        </div>
      </div>
      <Balance took={period.revenue} spent={root} small={trail.length > 1} links={{ took: `/federal/taxes/${fy}`, spent: `/federal/budget/${fy}` }}
        when={ytd ? `Federal government, fiscal ${period.fiscalYear} through ${months(period.asOf)}` : `Federal government, fiscal ${period.fiscalYear}`} before={ytd ? "in the same months a year before" : undefined}>
        {!ytd && "The Treasury borrows to cover a deficit, which adds to the national debt."}
      </Balance>
      {node.children && <Explorer key={by} trail={trail} noun={trail.length === 1 ? "spending" : node.name} canOpen={canOpen} onOpen={(k) => set({ at: idsOf([...trail, k]) })} onUp={(d) => set({ at: idsOf(trail.slice(0, d + 1)) || undefined })} />}
      {trail.length > 1 && benefit && <BenefitPanel b={benefit} spent={benefit.perHead && !ytd && !node.children ? node.amount : undefined} />}
      {trail.length > 1 && (!node.children || evidence[node.path]) && <EvidencePanel key={node.path} node={node} file={evidence[node.path]} people={!!benefit} />}
      <footer className="source">
        <p>
          Net outlays through {day(period.asOf)}, from the <a href="https://fiscaldata.treasury.gov/datasets/monthly-treasury-statement/outlays-of-the-u-s-government">Monthly Treasury Statement</a>.
          Recipient records checked {day(evidenceUpdated)}.
        </p>
        {by === "purpose" && <p>Treasury publishes one total per purpose. We sort its program lines under each purpose, and show whatever we cannot place as “Not itemized”.</p>}
      </footer>
    </>
  );
}
