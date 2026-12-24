"use client";
import { pct } from "@/lib/format";

export type Src = { title: string; url: string };
export type Stop = {
  id: string; short: string; label: string; rate: number; apart?: boolean; est?: boolean;
  say: string; facts: [string, string][]; parts?: [string, number][]; note?: string; sources: Src[];
};

/** Tax rate by income group: bars, a slider to move between them, and the detail of the chosen one. */
export default function RateChart({ list, at: i, onPick, avg, avgLabel = "Average" }: {
  list: Stop[]; at: number; onPick: (n: number) => void; avg?: number | null; avgLabel?: string;
}) {
  const s = list[i];
  const hi = Math.max(...list.map((x) => x.rate)), lo = Math.min(0, ...list.map((x) => x.rate)), span = hi - lo;
  const y = (v: number) => ((hi - v) / span) * 100;
  const top = Math.max(...(s.parts ?? []).map(([, v]) => Math.abs(v)), 1);
  return (
    <>
      <div className="rates" style={{ "--n": list.length } as React.CSSProperties}>
        <div className="plot">
          {avg != null && <div className="avg" style={{ top: `${y(avg)}%`, width: `${(list.filter((x) => !x.apart).length / list.length) * 100}%` }}><span>{avgLabel} {pct(avg)}</span></div>}
          <div className="zero" style={{ top: `${y(0)}%` }} />
          {list.map((x, n) => (
            <button key={x.id} tabIndex={-1} aria-hidden="true" className={`col${n === i ? " on" : ""}${x.apart ? " apart" : ""}`} onClick={() => onPick(n)} title={`${x.label}: ${pct(x.rate)}`}>
              <i className={x.rate < 0 ? "neg" : ""} style={{ top: `${y(Math.max(0, x.rate))}%`, height: `${(Math.abs(x.rate) / span) * 100}%` }} />
              {n === i && <b style={x.rate < 0 ? { top: `calc(${y(x.rate)}% + 4px)` } : { bottom: `calc(${100 - y(x.rate)}% + 4px)` }}>{pct(x.rate)}</b>}
            </button>
          ))}
        </div>
        <input type="range" min={0} max={list.length - 1} step={1} value={i} onChange={(e) => onPick(+e.target.value)}
          aria-label="Income group, lowest to highest" aria-valuetext={`${s.label}: ${pct(s.rate)}`} />
        <div className="ticks" aria-hidden="true">{list.map((x, n) => <span key={x.id} className={n === i ? "on" : undefined}>{x.short}</span>)}</div>
      </div>
      <div className="detail">
        <div>
          <p className="say"><b>{/^(Returns|Lowest|Top 0|Families|Under|\$)/.test(s.label) ? s.label : `The ${s.label}`}</b> {s.say}</p>
          {s.note && <p className="muted">{s.est && <span className="tag">Estimate</span>}{s.note}</p>}
          <p className="muted">Source: {s.sources.map((x, n) => <span key={x.url}>{n > 0 && "; "}<a href={x.url}>{x.title}</a></span>)}.</p>
        </div>
        <div>
          <dl>{s.facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {s.parts && (
            <ul className="parts" aria-label="Rate by type of tax">
              {s.parts.map(([n, v]) => <li key={n}><span>{n}</span><span className="amt">{pct(v)}</span><i className={v < 0 ? "neg" : ""} style={{ width: `${(Math.abs(v) / top) * 100}%` }} /></li>)}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}
