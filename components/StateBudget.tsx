"use client";
import Explorer, { Crumbs, Toggle } from "./Explorer";
import DeptPanel from "./DeptPanel";
import Balance from "./Balance";
import { about } from "@/lib/about";
import { change, day, dollars, money, pct } from "@/lib/format";
import { DEEP, STATES } from "@/lib/places";
import { useJson } from "@/lib/useJson";
import { idsOf, trailOf, useQuery } from "@/lib/usePath";
import type { CaBudget, StateFile } from "@/lib/types";

const place = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

/** Census figures, the only ones that count every state the same way. */
export function StateBalance({ state, small }: { state: StateFile; small?: boolean }) {
  const s = STATES.states.find((x) => x.code === state.code)!, at = `/states/${state.code}`;
  return (
    <Balance small={small} took={{ amount: s.revenue, prior: s.revenuePrior }} spent={{ amount: s.spending, prior: s.spendingPrior }} when={`${state.name}, fiscal ${state.fiscalYear}`}
      links={{ took: `${at}/taxes/?view=all`, spent: `${at}/budget/${DEEP.includes(state.code) ? "?view=compare" : ""}` }}>
      Money in includes federal aid and fees, not only taxes. These are Census figures without pensions, so the state’s own budget may show a different balance.
    </Balance>
  );
}

export default function StateBudget({ state }: { state: StateFile }) {
  const [q, set] = useQuery();
  const deep = DEEP.includes(state.code);
  const own = useJson<CaBudget>(deep ? `states/${state.code}/budget.json` : null);
  const view = deep && q.view !== "compare" && own !== null ? "own" : "compare";
  const row = STATES.states.find((s) => s.code === state.code)!;
  const crumbs: [string, string][] = [["States", "/states/"]];
  const toggle = deep && own && (
    <div className="controls"><Toggle label="Which budget" value={view} onChange={(v) => set({ view: v === "compare" ? v : undefined, at: undefined })}
      options={[["own", `Enacted ${own.year}`], ["compare", `Spent in ${state.fiscalYear}, comparable`]]} /></div>
  );
  if (view === "own" && !own) return <><Crumbs before={crumbs} trail={[{ ...state.spending, name: state.name }]} onGo={() => {}} /><p className="muted">Loading budget…</p></>;
  const tree = { ...(view === "own" ? own!.tree : state.spending), name: state.name };
  const trail = trailOf(tree, q.at), node = trail[trail.length - 1], c = change(node.amount, node.prior), top = trail.length === 1;
  const rank = [...STATES.states].sort((a, b) => b.spending / b.people - a.spending / a.people).findIndex((s) => s.code === state.code) + 1;
  const [was, gf] = own?.general.slice(-2) ?? [];
  const dept = view === "own" ? trail.find((n) => n.org) : undefined;
  return (
    <>
      <Crumbs before={crumbs} trail={trail} onGo={(d) => set({ at: idsOf(trail.slice(0, d + 1)) || undefined })} />
      <div className="lead under">
        <div>
          <h1>{top ? `Where ${state.name}’s money goes` : node.name}</h1>
          <p className="hero">{money(node.amount, "long")}</p>
          <p className="sub">
            {top && view === "own" && <>Planned for {own!.year}{own!.signed && `, signed ${day(own!.signed)}`}. {money(own!.stateFunds, "long")} of it is state money. The rest is mostly federal aid, university income and pension funds.</>}
            {top && view === "compare" && <>Spent in fiscal {state.fiscalYear}, or {dollars(row.spending / row.people)} per resident, {place(rank)} highest of 50 states.</>}
            {!top && <>{node.amount > 0 && <>{pct((node.amount / tree.amount) * 100)} of {view === "own" ? "the budget" : "state spending"}. </>}{c && <>{c} from the year before. </>}{about(node.name)}</>}
          </p>
        </div>
        {toggle}
      </div>
      {view === "own" && gf && was
        ? <Balance planned small={!top} took={{ amount: gf.revenue, prior: was.revenue }} spent={{ amount: gf.spending, prior: was.spending }} when={`${state.name}’s General Fund, ${gf.year}`}>
            This covers only the General Fund, which taxes pay for, not the whole budget.{gf.spending > gf.revenue && " Money carried over from earlier years covers the gap."}
          </Balance>
        : <StateBalance state={state} small={!top} />}
      {node.children && <Explorer key={view} trail={trail} noun={top ? "spending" : node.name} canOpen={(n) => !n.residual && (!!n.children || !!n.org || !!dept)} onOpen={(k) => set({ at: idsOf([...trail, k]) })} onUp={(d) => set({ at: idsOf(trail.slice(0, d + 1)) || undefined })} />}
      {dept && <DeptPanel key={dept.org + node.path} dept={dept} program={node === dept ? undefined : node} />}
      <p className="source">
        {view === "own"
          ? <>From the <a href={own!.url}>{own!.year} enacted budget</a>, Department of Finance. Departments that pay each other are counted twice, so this total is higher than what leaves the state’s accounts. Last year’s figures are revised estimates that include unspent money carried forward, so grant programs can look cut when they were not. Checked {day(own!.updated)}.</>
          : <>From the Census Bureau’s <a href="https://www.census.gov/programs-surveys/gov-finances.html">survey of state government finances</a>, which sorts every state’s spending the same way. It leaves out pensions, unemployment benefits, state utilities and liquor stores. Federal money to the state: <a href={`https://www.usaspending.gov/state/${state.name.toLowerCase().replaceAll(" ", "-")}/latest`}>USAspending</a>.</>}
      </p>
    </>
  );
}
