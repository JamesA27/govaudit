"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { change, money, pct } from "@/lib/format";
import type { Node } from "@/lib/types";
import Trail from "./Trail";
import { arc, layout, spot, type Slice } from "@/lib/ring";

const SLOTS = 8; // the palette has eight colors; anything past them folds into one gray slice
const GROW = 0.02; // share of the circle a pointed-at slice gains on each side

type Item = Slice & { color: string; ink: string; group?: boolean };
const sum = (l: Node[]) => l.reduce((s, k) => s + k.amount, 0);

/** The slices of one level: the largest pieces in palette order, then one gray slice for the rest. */
function slices(node: Node): Item[] {
  const pos = (node.children ?? []).filter((k) => k.amount > 0).sort((a, b) => b.amount - a.amount);
  const fold = pos.length > SLOTS, small = fold ? pos.slice(SLOTS - 1) : [], gross = sum(pos);
  let slot = 0;
  const items = (fold ? pos.slice(0, SLOTS - 1) : pos).map((k): Item => ({
    node: k, share: k.amount / gross, ...(k.residual ? { color: "var(--residual)", ink: "#fff" } : { color: `var(--c${++slot})`, ink: `var(--c${slot}t)` }),
  }));
  if (fold) items.push({ group: true, share: sum(small) / gross, color: "var(--small)", ink: "var(--smallt)", node: { id: "~small", name: `${small.length} smaller items`, path: `${node.path}/~small`, amount: sum(small), prior: small.reduce((s, k) => s + k.prior, 0), children: small } });
  return items;
}
/** The color a line had in the level above, so it keeps it when it becomes the outer circle. */
function lookOf(parent: Node, child: Node): { color: string; ink: string } {
  const items = slices(parent), hit = items.find((x) => x.node.id === child.id);
  if (hit) return hit;
  const rest = items.find((x) => x.group);
  return rest ? lookOf(rest.node, child) : { color: "var(--residual)", ink: "#fff" };
}

/** Glides toward `to`. When the scene changes it starts from `begin()`; `zooming` is true until that first glide ends. */
function useGlide(to: number[], scene: string, begin: () => number[]) {
  const [, tick] = useState(0);
  const at = useRef({ scene, now: to, zooming: false });
  if (at.current.scene !== scene) at.current = { scene, now: begin(), zooming: true };
  if (at.current.now.length !== to.length) at.current = { scene, now: to, zooming: false };
  useEffect(() => {
    const from = at.current.now, start = performance.now(), full = at.current.zooming ? 520 : 180;
    const ms = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : full;
    let id = 0;
    const step = (t: number) => {
      const x = ms ? Math.min(1, Math.max(0, (t - start) / ms)) : 1, e = 1 - (1 - x) ** 3;
      at.current = { scene, now: to.map((v, i) => from[i] + (v - from[i]) * e), zooming: at.current.zooming && x < 1 };
      tick((n) => n + 1);
      if (x < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [scene, to.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  return at.current;
}

/** One level as a ring and a table. Opening a slice turns it into the full outer circle, with its own parts inside. The table is complete; the ring only shows positive amounts. */
export default function Explorer({ trail, canOpen, onOpen, onUp, noun }: {
  trail: Node[]; canOpen: (n: Node) => boolean; onOpen: (n: Node) => void; onUp: (depth: number) => void; noun: string;
}) {
  const node = trail[trail.length - 1], here = trail.map((n) => n.id).join("/");
  const [opened, setOpened] = useState<{ at: string; list: Node[] }>({ at: here, list: [] }); // "smaller items" slices opened on this level
  const groups = opened.at === here ? opened.list : [];
  const levels = [...trail, ...groups], view = levels[levels.length - 1], scene = levels.map((n) => n.id).join("/");
  const [hot, setHot] = useState<{ scene: string; node?: Node; band?: number } | null>(null);
  const [width, setWidth] = useState(560);
  const pie = useRef<HTMLDivElement>(null), uid = useId();
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(Math.max(260, Math.round(e.contentRect.width))));
    watch.observe(pie.current!);
    return () => watch.disconnect();
  }, []);

  const items = useMemo(() => slices(view), [view]);
  const gross = sum((view.children ?? []).filter((k) => k.amount > 0));
  const neg = groups.length ? [] : (view.children ?? []).filter((k) => k.amount <= 0);

  const bands = levels.slice(1).map((n, i) => ({ node: n, depth: i + 1, ...lookOf(levels[i], n) }));
  const small = width < 460, font = small ? 12 : 13;
  const R = Math.min(width / 2 - (small ? 12 : 26), 262);
  // Parents further up are thin circles; the one you are in is wide enough to carry its name.
  const rings = bands.map((b, i) => ({ ...b, out: R - i * 13, in: R - i * 13 - (i === bands.length - 1 ? (small ? 21 : 24) : 8) }));
  const edge = rings.length ? rings[rings.length - 1].in - 5 : R, hole = edge * 0.5;
  const { rot, labels, top } = useMemo(() => layout(items, { hole, edge, R, width, font }), [items, hole, edge, R, width, font]);

  const on = hot?.scene === scene ? hot : null;
  const hi = on?.node ? items.findIndex((x) => x.node === on.node || (x.group && x.node.children!.includes(on.node!))) : -1;
  // A pointed-at slice grows evenly to both sides, so it never slips out from under the pointer.
  const wide = hi < 0 ? 0 : Math.min(1, items[hi].share + 2 * GROW), k = hi < 0 || items[hi].share >= 1 ? 1 : (1 - wide) / (1 - items[hi].share);
  const before = items.slice(0, Math.max(hi, 0)).reduce((s, x) => s + x.share, 0);
  const start = hi < 0 ? rot : rot + before + items[hi].share / 2 - wide / 2 - before * k;
  const to = [start, ...items.map((x, i) => (i === hi ? wide : x.share * k))];

  const last = useRef<{ levels: Node[]; items: Item[]; now: number[] }>(null);
  const { now, zooming } = useGlide(to, scene, () => {
    const p = last.current;
    if (!p) return to;
    const down = p.items.findIndex((x) => x.node.id === view.id || (x.group && x.node.children!.some((c) => c.id === view.id)));
    if (levels.length > p.levels.length && down >= 0) { // open out from the slice that was chosen
      const a = p.now[0] + p.now.slice(1, down + 1).reduce((s, v) => s + v, 0);
      return [a - Math.round(a - rot), ...items.map((x) => x.share * p.now[down + 1])];
    }
    const child = p.levels[levels.length];
    const up = child ? items.findIndex((x) => x.node.id === child.id || (x.group && x.node.children!.some((c) => c.id === child.id))) : -1;
    return up >= 0 ? [rot, ...items.map((_, i) => (i === up ? 1 : 0))] : to; // close back into its slice
  });
  useEffect(() => { last.current = { levels, items, now }; });
  const first = useRef(scene);
  useEffect(() => {
    if (first.current === scene) return;
    first.current = scene;
    if (pie.current && pie.current.getBoundingClientRect().top < 0) pie.current.scrollIntoView({ block: "start" });
  }, [scene]);

  const from = items.map((_, i) => now.slice(0, i + 1).reduce((s, v) => s + v, 0));
  const swept = now.slice(1).reduce((s, v) => s + v, 0);
  const inside = (n: Node) => n.id === "~small" || canOpen(n);
  const press = (n: Node) => {
    if (n.id === "~small") setOpened({ at: here, list: [...groups, n] });
    else if (canOpen(n)) onOpen(n);
  };
  /** A circle leads back up: the one you are in goes up one level, the others go to that level. */
  const upTo = (depth: number) => (depth === levels.length - 1 ? depth - 1 : depth);
  const climb = (depth: number) => {
    const d = upTo(depth);
    setOpened({ at: here, list: d < trail.length ? [] : groups.slice(0, d - trail.length + 1) });
    if (d < trail.length - 1) onUp(d);
  };

  // A mouse points, then clicks. A finger has no hover: the first tap or a sideways drag points, and a second tap opens.
  const touch = useRef({ is: false, moved: false });
  const point = (e: React.PointerEvent) => {
    const el = (e.pointerType === "mouse" ? (e.target as Element) : document.elementFromPoint(e.clientX, e.clientY))?.closest<SVGElement>("[data-s],[data-b]");
    if (!el || !pie.current?.contains(el)) return e.pointerType === "mouse" ? setHot(null) : undefined;
    const n = el.dataset.s ? items[+el.dataset.s]?.node : undefined, band = el.dataset.b ? +el.dataset.b : undefined;
    if (on && on.node === n && on.band === band) return;
    touch.current.moved = true;
    setHot({ scene, node: n, band });
  };
  const click = (go: () => void) => () => { if (!touch.current.is || !touch.current.moved) go(); };

  const tip = on?.node ?? (on?.band ? levels[on.band] : null);
  const hub = tip ? tip.name : groups.length ? view.name : neg.length ? "Before subtractions" : trail.length > 1 ? "" : "Total";
  const count = items.length + (items.at(-1)?.group ? items.at(-1)!.node.children!.length - 1 : 0);

  const row = (n: Node) => {
    const i = items.findIndex((x) => x.node === n), color = i >= 0 ? items[i].color : n.amount > 0 ? "var(--small)" : "transparent", act = inside(n);
    const cells = (
      <>
        <i className="dot" style={{ background: color }} />
        <span className="name">{n.name}{n.residual && <em> no published breakdown</em>}</span>
        <span className="amt">{money(n.amount)}</span>
        <span className="chg">{change(n.amount, n.prior) ?? "–"}</span>
        {act ? <svg className="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" /></svg> : <i />}
      </>
    );
    const over = n.amount > 0 ? { onMouseEnter: () => setHot({ scene, node: n }), onMouseLeave: () => setHot(null) } : {};
    return <li key={n.id} className={on?.node === n ? "hot" : undefined}>{act ? <button className="row" onClick={() => press(n)} {...over}>{cells}</button> : <div className="row" {...over}>{cells}</div>}</li>;
  };

  return (
    <div className="explorer">
      <div className="pie" ref={pie}>
        <svg viewBox={`${-width / 2} ${top} ${width} ${R + 12 - top}`} aria-hidden="true" className={zooming ? "zooming" : undefined}
          onPointerDown={(e) => { touch.current = { is: e.pointerType !== "mouse", moved: false }; point(e); }} onPointerMove={point}
          onPointerLeave={(e) => e.pointerType === "mouse" && setHot(null)}>
          {rings.map((b, i) => {
            const inner = i === rings.length - 1, r = (b.out + b.in) / 2 + font * 0.35;
            const text = `${b.node.name} ${money(b.node.amount)}`, room = Math.floor((Math.PI * r * 0.92) / (font * 0.56));
            return (
              <g key={b.depth} data-b={b.depth} className={`slice act${on?.band === b.depth ? " hot" : ""}`} onClick={click(() => climb(b.depth))}>
                <path d={arc(b.in, b.out, inner ? now[0] : 0, inner ? now[0] + swept : 1)} style={{ fill: b.color }} />
                {inner && <><path id={`${uid}b`} d={`M${-r} 0A${r} ${r} 0 0 0 ${r} 0`} style={{ fill: "none", stroke: "none" }} />
                  <text className="on" style={{ fill: b.ink, fontSize: font }}><textPath href={`#${uid}b`} startOffset="50%">{text.length > room ? `${text.slice(0, room - 1)}…` : text}</textPath></text></>}
              </g>
            );
          })}
          {items.map((x, i) => {
            const a = from[i], b = a + now[i + 1], big = i === hi && !zooming;
            return <path key={x.node.id} data-s={i} className={`slice${inside(x.node) ? " act" : ""}${big ? " hot" : ""}`} style={{ fill: x.color }} onClick={click(() => press(x.node))}
              d={arc(hole - (big ? 5 : 0), edge + (big ? (rings.length ? 3 : 9) : 0), a, b)} />;
          })}
          {labels.map((l, i) => {
            if (!l) return null;
            const mid = from[i] + now[i + 1] / 2, x = items[i], cls = i === hi ? " hot" : "";
            if (l.in) {
              const [cx, cy] = spot(l.r, mid + l.off);
              return <text key={x.node.id} className={`on${cls}`} style={{ fill: x.ink, fontSize: l.font }}>{l.lines.map((t, n) => <tspan key={n} x={cx} y={cy + (n - (l.lines.length - 1) / 2) * l.font * 1.2} className={l.pct && n === l.lines.length - 1 ? "pc" : undefined}>{t}</tspan>)}</text>;
            }
            const [sx, sy] = spot(edge + 1, mid), line = `M${sx} ${sy}L${l.x} ${l.y + 4}V${l.y - (l.lines.length - 1) * font * 1.2 - font * 0.8}`;
            return (
              <g key={x.node.id} className={`flag${cls}`} data-s={i} onClick={click(() => press(x.node))}>
                <path d={line} className="halo" /><path d={line} />
                <text style={{ fontSize: font }} textAnchor={l.x < 0 ? "end" : "start"}>{l.lines.map((t, n) => <tspan key={n} x={l.x + (l.x < 0 ? -5 : 5)} y={l.y - (l.lines.length - 1 - n) * font * 1.2}>{t}</tspan>)}</text>
              </g>
            );
          })}
        </svg>
        <div className="hub" style={{ width: hole * 1.72, height: hole * 1.72, bottom: R + 12 - hole * 0.86 }}>
          {hub && <b>{hub}</b>}
          <strong style={{ fontSize: Math.min(36, hole * 0.33) }}>{money(tip ? tip.amount : gross)}</strong>
          <span>{on?.band ? `Back to ${levels[upTo(on.band)].name}` : on?.node ? <>{pct((on.node.amount / gross) * 100)}<i> of {groups.length ? "these" : noun}</i></> : `${count} items`}</span>
        </div>
      </div>
      <p className="readout"><span className="mouse">Point at a slice to enlarge it.{items.some((x) => inside(x.node)) && " Click to open it."}</span><span className="finger">Tap a slice to enlarge it.{items.some((x) => inside(x.node)) && " Tap it again to open it."}</span>{bands.length > 0 && " The outer circle takes you back."}</p>
      <div className="list">
        {groups.length > 0 && <button className="full" onClick={() => climb(levels.length - 1)}>Back to {levels[levels.length - 2].name}</button>}
        <div className="head" aria-hidden="true"><i /><span>Largest first</span><span>Amount</span><span>vs. year before</span><i /></div>
        <ul>{(groups.length ? view.children! : items.map((x) => x.node)).map(row)}</ul>
        {neg.length > 0 && <><h3>Subtracted from the total</h3><ul>{neg.map(row)}</ul></>}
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
