"use client";
import { pct } from "@/lib/format";

export type Src = { title: string; url: string };
export type Stop = {
  id: string; short: string; label: string; rate: number; apart?: boolean; est?: boolean;
  say: string; facts: [string, string][]; parts?: [name: string, rate: number, color?: string][]; note?: string; sources: Src[];
};

/** Parts with colors are stacked: what is paid above zero, what is paid out as credits below it. */
const stacked = (x: Stop) => (!x.apart && x.parts?.some((p) => p[2]) ? x.parts : null);
const above = (x: Stop) => stacked(x)?.reduce((s, [, v]) => s + Math.max(0, v), 0) ?? Math.max(0, x.rate);
const below = (x: Stop) => stacked(x)?.reduce((s, [, v]) => s + Math.min(0, v), 0) ?? Math.min(0, x.rate);

/** Tax rate by income group: bars, a slider to move between them, and the detail of the chosen one. */
export default function RateChart({ list, at: i, onPick, avg, avgLabel = "Average" }: {
  list: Stop[]; at: number; onPick: (n: number) => void; avg?: number | null; avgLabel?: string;
}) {
  const s = list[i];
  const hi = Math.max(...list.map(above)), lo = Math.min(...list.map(below)), span = hi - lo;
  const y = (v: number) => ((hi - v) / span) * 100;
  const top = Math.max(...(s.parts ?? []).map(([, v]) => Math.abs(v)), 1);
  const legend = list.map(stacked).find(Boolean);
  const bars = (x: Stop) => {
    const parts = stacked(x);
    if (!parts) return <i className={x.rate < 0 ? "neg" : ""} style={{ top: `${y(Math.max(0, x.rate))}%`, height: `${(Math.abs(x.rate) / span) * 100}%` }} />;
    let up = 0, down = 0;
    return parts.filter(([, v]) => v).map(([n, v, color]) => {
      const from = v > 0 ? (up += v) : down;
      if (v < 0) down += v;
      return <i key={n} className="seg" style={{ top: `${y(from)}%`, height: `${(Math.abs(v) / span) * 100}%`, background: color }} />;
    });
  };
  return (
    <>
      {legend && <ul className="key">{legend.map(([n, , c]) => <li key={n}><i style={{ background: c }} />{n}</li>)}{lo < 0 && <li><i className="net" />Rate after credits</li>}</ul>}
      <div className="rates" style={{ "--n": list.length } as React.CSSProperties}>
        <div className="plot">
          {avg != null && <div className="avg" style={{ top: `${y(avg)}%`, width: `${(list.filter((x) => !x.apart).length / list.length) * 100}%` }}><span>{avgLabel} {pct(avg)}</span></div>}
          <div className="zero" style={{ top: `${y(0)}%` }} />
          {list.map((x, n) => (
            <button key={x.id} tabIndex={-1} aria-hidden="true" className={`col${stacked(x) ? " stack" : ""}${n === i ? " on" : ""}${x.apart ? " apart" : ""}`} onClick={() => onPick(n)} title={`${x.label}: ${pct(x.rate)}`}>
              {bars(x)}
              {stacked(x) && below(x) < 0 && <u style={{ top: `${y(x.rate)}%` }} />}
              {n === i && <b style={x.rate < 0 && !stacked(x) ? { top: `calc(${y(x.rate)}% + 4px)` } : { bottom: `calc(${100 - y(above(x))}% + 4px)` }}>{pct(x.rate)}</b>}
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
              {s.parts.map(([n, v, c]) => <li key={n}><span>{n}</span><span className="amt">{pct(v)}</span><i className={v < 0 ? "neg" : ""} style={{ width: `${(Math.abs(v) / top) * 100}%`, background: c }} /></li>)}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}
