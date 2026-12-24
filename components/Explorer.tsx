"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { change, money, pct } from "@/lib/format";
import { about } from "@/lib/about";
import type { Node } from "@/lib/types";
import Trail from "./Trail";

const SLOTS = 8; // the palette has eight colors; anything past them folds into one gray slice
const RING = 14; // more pieces than this in the outer ring are too thin to see
const LIST = 12;
const WIDE = 0.62; // share of the circle an open slice gets
const R = 240, HOLE = 134;

type Item = { node: Node; color: string; ink: string; group?: boolean };
type Hot = { node: Node; of: number; noun: string };
const sum = (l: Node[]) => l.reduce((s, k) => s + k.amount, 0);
const positive = (n: Node) => (n.children ?? []).filter((k) => k.amount > 0).sort((a, b) => b.amount - a.amount);
/** Small items get the palette again, then a lighter round of it. The big slices fade meanwhile, so no color means two things. */
const again = (i: number) => (i < SLOTS ? `var(--c${i + 1})` : `color-mix(in oklab, var(--c${(i % SLOTS) + 1}) 50%, var(--page))`);
/** Steps of one color, strongest first. */
const tint = (color: string, i: number, n: number) => `color-mix(in oklab, ${color} ${Math.round(100 - (62 * i) / Math.max(n - 1, 1))}%, var(--page))`;

function arc(r0: number, r1: number, a: number, b: number) {
  const end = Math.min(b, a + 0.99999), p = (r: number, t: number) => `${(r * Math.sin(t * 2 * Math.PI)).toFixed(2)} ${(-r * Math.cos(t * 2 * Math.PI)).toFixed(2)}`, big = end - a > 0.5 ? 1 : 0;
  return `M${p(r1, a)}A${r1} ${r1} 0 ${big} 1 ${p(r1, end)}L${p(r0, end)}A${r0} ${r0} 0 ${big} 0 ${p(r0, a)}Z`;
}

/** Glide between two sets of numbers of the same length. */
function useGlide(to: number[]) {
  const [now, setNow] = useState(to);
  const at = useRef(to), key = to.join();
  useEffect(() => {
    const from = at.current, start = performance.now(), ms = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 420;
    let id = 0;
    const step = (t: number) => {
      const x = ms ? Math.min(1, Math.max(0, (t - start) / ms)) : 1, e = 1 - (1 - x) ** 3;
      at.current = to.map((v, i) => from[i] + (v - from[i]) * e);
      setNow(at.current);
      if (x < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return now;
}

/** One level as a ring and an accordion that open together. The list is the full table; the ring only shows positive amounts. */
export default function Explorer({ node, canOpen, onOpen, noun }: {
  node: Node; canOpen: (n: Node, parent?: Node) => boolean; onOpen: (...path: Node[]) => void; noun: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null); // stays drawn while its slice closes
  const [hot, setHot] = useState<Hot | null>(null);
  const [all, setAll] = useState(false);
  const { items, gross, neg } = useMemo(() => {
    const pos = positive(node), fold = pos.length > SLOTS, small = fold ? pos.slice(SLOTS - 1) : [];
    let slot = 0;
    const items = (fold ? pos.slice(0, SLOTS - 1) : pos).map((k): Item => (k.residual ? { node: k, color: "var(--residual)", ink: "#fff" } : { node: k, color: `var(--c${++slot})`, ink: `var(--c${slot}t)` }));
    if (fold) items.push({ group: true, color: "var(--small)", ink: "var(--ink)", node: { id: "~small", name: `${small.length} smaller items`, path: `${node.path}/~small`, amount: sum(small), prior: sum(small.map((k) => ({ ...k, amount: k.prior }))), children: small } });
    return { items, gross: sum(pos), neg: (node.children ?? []).filter((k) => k.amount <= 0) };
  }, [node]);

  const share = items.map((x) => x.node.amount / gross);
  const oi = items.findIndex((x) => x.node.id === open);
  const wide = oi < 0 ? 0 : Math.max(share[oi], items.length > 1 ? WIDE : 1);
  const size = share.map((s, i) => (oi < 0 ? s : i === oi ? wide : (s / (1 - share[oi] || 1)) * (1 - wide)));
  const now = useGlide([...size, oi < 0 ? 0 : 1]), fan = now[items.length];
  const from = items.map((_, i) => now.slice(0, i).reduce((s, v) => s + v, 0));
  const edge = R - 74 * fan; // the inner ring shrinks to make room for the outer one

  const li = items.findIndex((x) => x.node.id === last), shown = fan > 0.01 ? items[li] : undefined;
  const parts = shown ? positive(shown.node) : [], partsSum = sum(parts);
  const ring = parts.length > RING ? [...parts.slice(0, RING - 1), null] : parts;
  const hasKids = (x: Item) => positive(x.node).length > 0 && !x.node.residual;
  const press = (x: Item) => {
    if (!hasKids(x)) return canOpen(x.node, node) && onOpen(x.node);
    const next = open === x.node.id ? null : x.node.id!;
    setOpen(next); setAll(false); setHot(null);
    if (next) setLast(next);
  };
  const into = (x: Item, k: Node) => (x.group ? canOpen(k, node) && onOpen(k) : canOpen(k, x.node) && onOpen(x.node, k));
  const mine = (n: Node): Hot => ({ node: n, of: gross, noun });
  const inner = (x: Item, k: Node): Hot => (x.group ? mine(k) : { node: k, of: partsSum, noun: x.node.name });
  const tip = hot ?? (oi >= 0 ? mine(items[oi].node) : null);
  const some = items.some(hasKids);

  const cols = (k: Node, color?: string, dim = false) => (
    <>
      <i className="dot" style={{ background: color ?? "transparent", opacity: dim ? 0.3 : 1 }} />
      <span className="name">{k.name}{k.residual && <em> no published breakdown</em>}</span>
      <span className="amt">{money(k.amount)}</span>
      <span className="chg">{change(k.amount, k.prior) ?? "–"}</span>
    </>
  );
  const over = (h: Hot) => ({ onMouseEnter: () => setHot(h), onMouseLeave: () => setHot(null) });
  const lit = (n: Node) => (hot?.node === n ? " hot" : "");

  const shade = (x: Item, i: number, n: number) => (x.group ? (i === RING - 1 && parts.length > RING ? "var(--small)" : again(i)) : tint(x.color, i, n));
  const faded = items[oi]?.group;

  let at = li >= 0 ? from[li] : 0;
  return (
    <div className="explorer">
      <div className="pie">
        <svg viewBox="-242 -242 484 484" aria-hidden="true">
          {items.map((x, i) => {
            const a = from[i], b = a + now[i], mid = (a + b) / 2, r = (HOLE + edge) / 2, act = hasKids(x) || canOpen(x.node, node);
            return (
              <g key={x.node.id} className={`slice${act ? " act" : ""}${lit(x.node)}`} {...over(mine(x.node))} onClick={() => press(x)}>
                <path d={arc(HOLE, edge, a, b)} style={{ fill: x.color, opacity: faded && !x.group ? 1 - 0.7 * fan : 1 }} />
                {b - a > 0.055 && <text x={r * Math.sin(mid * 2 * Math.PI)} y={-r * Math.cos(mid * 2 * Math.PI)} style={{ fill: x.ink, opacity: Math.max(0, 1 - 3 * fan) }}>{pct(share[i] * 100, 0)}</text>}
              </g>
            );
          })}
          {shown && ring.map((k, i) => {
            const amount = k ? k.amount : sum(parts.slice(RING - 1)), a = at, b = (at += (amount / partsSum) * now[li]);
            const act = k ? canOpen(k, shown.group ? node : shown.node) : true;
            return <path key={k?.id ?? "rest"} className={`slice${act ? " act" : ""}${k ? lit(k) : ""}`} d={arc(edge + 5, edge + 5 + 69 * fan, a, b)} style={{ fill: shade(shown, i, ring.length), opacity: fan }}
              {...(k ? over(inner(shown, k)) : {})} onClick={() => (k ? into(shown, k) : shown.group ? setAll(true) : onOpen(shown.node))} />;
          })}
        </svg>
        <div className="hub">
          <b>{tip ? tip.node.name : neg.length ? "Before subtractions" : "Total"}</b>
          <strong>{money(tip ? tip.node.amount : gross)}</strong>
          <span>{tip ? `${pct((tip.node.amount / tip.of) * 100)} of ${tip.noun}` : `${items.length + (items.at(-1)?.group ? items.at(-1)!.node.children!.length - 1 : 0)} items`}</span>
        </div>
        <p className="readout">{oi >= 0 && share[oi] < WIDE ? "The open slice is enlarged so you can see inside it. Its true share is in the center." : some ? "Select a slice to open it up." : items.some((x) => canOpen(x.node, node)) ? "Select a slice for its details." : ""}</p>
      </div>
      <div className="list">
        <div className="head" aria-hidden="true"><i /><span>Largest first</span><span>Amount</span><span>vs. year before</span><i /></div>
        <ul>
          {items.map((x) => {
            const k = x.node, isOpen = open === k.id, kids = isOpen ? (x.group ? k.children! : [...(k.children ?? [])].sort((a, b) => b.amount - a.amount)) : [], cut = x.group && all ? kids.length : LIST;
            const expand = hasKids(x), text = about(k.name), n = Math.min(parts.length, RING);
            return (
              <li key={k.id} className={(isOpen ? "open" : "") + lit(k)}>
                {expand || canOpen(k, node)
                  ? <button className="row" aria-expanded={expand ? isOpen : undefined} onClick={() => press(x)} {...over(mine(k))}>{cols(k, x.color, faded && !x.group)}<svg className={`chev${expand ? " down" : ""}`} viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" /></svg></button>
                  : <div className="row" {...over(mine(k))}>{cols(k, x.color)}<i /></div>}
                {isOpen && (
                  <div className="inside">
                    {text && <p>{text}</p>}
                    <ul>
                      {kids.slice(0, cut).map((c) => {
                        const pi = parts.indexOf(c), color = pi < 0 ? undefined : shade(x, Math.min(pi, n - 1), n), can = canOpen(c, x.group ? node : k);
                        return <li key={c.id} className={lit(c)}>{can ? <button className="row" onClick={() => into(x, c)} {...over(inner(x, c))}>{cols(c, color)}<svg className="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" /></svg></button> : <div className="row" {...over(inner(x, c))}>{cols(c, color)}<i /></div>}</li>;
                      })}
                    </ul>
                    {x.group ? kids.length > cut && <button className="full" onClick={() => setAll(true)}>Show {kids.length - cut} more</button>
                      : <button className="full" onClick={() => onOpen(k)}>{kids.length > cut ? `See all ${kids.length} in ${k.name}` : `Go to ${k.name}`}</button>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {neg.length > 0 && <><h3>Subtracted from the total</h3><ul>{neg.map((k) => <li key={k.id}>{canOpen(k, node) ? <button className="row" onClick={() => onOpen(k)}>{cols(k)}<svg className="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" /></svg></button> : <div className="row">{cols(k)}<i /></div>}</li>)}</ul></>}
      </div>
    </div>
  );
}

export function Crumbs({ trail, onGo, before = [] }: { trail: Node[]; onGo: (depth: number) => void; before?: [label: string, href: string][] }) {
  return <Trail steps={[...before.map(([label, href]) => ({ label, href })), ...trail.map((n, i) => ({ label: n.name, onClick: () => onGo(i) }))]} />;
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
