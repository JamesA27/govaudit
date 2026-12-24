"use client";
import Link from "next/link";
import { hierarchy, treemap, treemapSquarify } from "d3-hierarchy";
import { useEffect, useRef, useState } from "react";
import { change, money, pct } from "@/lib/format";
import { about } from "@/lib/about";
import type { Node } from "@/lib/types";

export function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Map plus ranked list of one level. The list is the full table; the map only shows positive amounts. */
export default function Explorer({ node, canOpen, onOpen, noun }: {
  node: Node; canOpen: (n: Node) => boolean; onOpen: (n: Node) => void; noun: string;
}) {
  const [ref, w] = useSize();
  const [hot, setHot] = useState<string | null>(null);
  const kids = node.children ?? [];
  const pos = kids.filter((k) => k.amount > 0), neg = kids.filter((k) => k.amount <= 0);
  const gross = pos.reduce((s, k) => s + k.amount, 0);
  const h = w < 560 ? 300 : 460;
  const cells = w
    ? treemap<Node>().size([w, h]).tile(treemapSquarify.ratio(1.3)).paddingInner(2).round(true)(
        hierarchy<Node>({ ...node, children: pos }, (d) => (d === node || d.name === node.name ? d.children : undefined))
          .sum((d) => (d.path === node.path && d.children ? 0 : d.amount))
          .sort((a, b) => (b.value ?? 0) - (a.value ?? 0)),
      ).leaves()
    : [];
  const row = (k: Node) => {
    const open = canOpen(k), c = change(k.amount, k.prior);
    const inner = (
      <>
        <span className="name">{k.name}{k.residual && <em> no published breakdown</em>}</span>
        <span className="amt">{money(k.amount)}</span>
        <span className="chg">{c ?? "–"}</span>
      </>
    );
    const on = { onMouseEnter: () => setHot(k.id!), onMouseLeave: () => setHot(null) };
    return (
      <li key={k.id} className={hot === k.id ? "hot" : undefined}>
        {open ? <button {...on} onClick={() => onOpen(k)}>{inner}</button> : <div {...on}>{inner}</div>}
      </li>
    );
  };
  const tip = pos.find((k) => k.id === hot);
  return (
    <div className="explorer">
      <div>
        <div ref={ref} className="map" style={{ height: h }}>
          {cells.map(({ data: k, x0, y0, x1, y1 }) => {
            const cw = x1 - x0, ch = y1 - y0, word = Math.max(...k.name.split(" ").map((s) => s.length)), room = cw - 22 > word * 8 && cw > 74 && ch > 54, open = canOpen(k);
            return (
              <button key={k.id} tabIndex={-1} aria-hidden="true" disabled={!open}
                className={`cell${hot === k.id ? " hot" : ""}${k.residual ? " residual" : ""}${room ? "" : " tiny"}`}
                style={{ left: x0, top: y0, width: cw, height: ch }}
                onMouseEnter={() => setHot(k.id!)} onMouseLeave={() => setHot(null)} onClick={() => onOpen(k)}>
                {room && <><b style={{ WebkitLineClamp: Math.max(1, Math.floor((ch - 34) / 18)) }}>{k.name}</b><span>{money(k.amount)}</span></>}
              </button>
            );
          })}
        </div>
        <p className="readout" aria-live="off">
          {tip ? <><b>{tip.name}</b> {money(tip.amount, "long")}, {pct((tip.amount / gross) * 100)} of {noun}. {about(tip.name)}</> : "Area shows size. Select a block to look inside."}
        </p>
      </div>
      <div className="list">
        <div className="head" aria-hidden="true"><span>Largest first</span><span>Amount</span><span>vs. year before</span></div>
        <ul>{pos.map(row)}</ul>
        {neg.length > 0 && <><h3>Subtracted from the total</h3><ul>{neg.map(row)}</ul></>}
      </div>
    </div>
  );
}

export function Crumbs({ trail, onGo, before = [] }: { trail: Node[]; onGo: (depth: number) => void; before?: [label: string, href: string][] }) {
  return (
    <nav aria-label="Breadcrumb" className="crumbs">
      <ol>
        {before.map(([label, href]) => <li key={href}><Link href={href}>{label}</Link></li>)}
        {trail.map((n, i) => (
          <li key={i}>{i < trail.length - 1 ? <button onClick={() => onGo(i)}>{n.name}</button> : <span aria-current="location">{n.name}</span>}</li>
        ))}
      </ol>
    </nav>
  );
}

export function Toggle<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: [T, string][]; onChange: (v: T) => void;
}) {
  return (
    <div className="toggle" role="group" aria-label={label}>
      {options.map(([v, text]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  );
}
