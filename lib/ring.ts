import { pct } from "./format";
import type { Node } from "./types";

/** Geometry for the ring chart. Angles are in turns, clockwise from the top. */
export const TAU = 2 * Math.PI;
export type Slice = { node: Node; share: number };
type Label = { in: true; r: number; off: number; font: number; lines: string[]; pct: boolean } | { in: false; x: number; y: number; lines: string[] };

const f = (v: number) => +v.toFixed(2);
export const spot = (r: number, t: number): [number, number] => [f(r * Math.sin(t * TAU)), f(-r * Math.cos(t * TAU))];
export function arc(r0: number, r1: number, a: number, b: number) {
  if (b - a > 0.9995) return [r1, r0].map((r) => `M0 ${-r}A${r} ${r} 0 1 1 0 ${r}A${r} ${r} 0 1 1 0 ${-r}Z`).join(""); // a whole ring, filled even-odd
  const end = Math.max(a, b), big = end - a > 0.5 ? 1 : 0;
  return `M${spot(r1, a)}A${r1} ${r1} 0 ${big} 1 ${spot(r1, end)}L${spot(r0, end)}A${r0} ${r0} 0 ${big} 0 ${spot(r0, a)}Z`;
}

/** Words into lines of at most `max` characters. With `limit`, the last line is cut short. */
function wrap(text: string, max: number, limit = 9) {
  const out: string[] = [];
  for (const w of text.split(" ")) {
    const last = out[out.length - 1];
    if (last !== undefined && last.length + 1 + w.length <= max) out[out.length - 1] = `${last} ${w}`;
    else out.push(w);
  }
  const cut = (s: string) => (s.length > max ? `${s.slice(0, Math.max(1, max - 1))}…` : s);
  if (out.length > limit) return [...out.slice(0, limit - 1).map(cut), cut(`${out[limit - 1].slice(0, max - 1)}…`)];
  return limit < 9 ? out.map(cut) : out;
}

/** The first way of breaking up a name that fits inside its slice. */
function fit(name: string, share: number, mid: number, hole: number, edge: number, font: number, cut = false): Label | null {
  const char = font * 0.57, shifts = [0, 0.12, -0.12, 0.24, -0.24].map((s) => s * share), whole = share > 0.99;
  for (const withPct of [true, false]) {
    for (const max of cut ? [12, 10, 9, 8, 7, 6, 5] : [40, 26, 20, 16, 13, 10, 8]) {
      const lines = [...wrap(name, max, cut ? 2 : 9), ...(withPct ? [pct(share * 100, share < 0.1 ? 1 : 0)] : [])];
      if (lines.length > 4) continue;
      const w = Math.max(...lines.map((l) => l.length)) * char, h = lines.length * font * 1.2;
      for (const off of share > 0.1 ? shifts : [0]) for (const at of [0.52, 0.6, 0.45]) {
        const r = hole + (edge - hole) * at, [cx, cy] = spot(r, mid + off);
        const ok = [-1, 0, 1].every((i) => [-1, 0, 1].every((j) => {
          const x = cx + (i * w) / 2, y = cy + (j * h) / 2, d = Math.hypot(x, y);
          let turn = Math.abs(Math.atan2(x, -y) / TAU - mid) % 1;
          turn = Math.min(turn, 1 - turn);
          return d > hole + 4 && d < edge - 4 && (whole || turn < share / 2 - 3 / (d * TAU));
        }));
        if (ok) return { in: true, r, off, font, lines, pct: withPct };
      }
    }
  }
  return null;
}

/** Names go inside their slices where they fit. The ring is turned so the slices too thin for that sit at the top, under flags. */
export function layout(items: Slice[], { hole, edge, R, width, font }: { hole: number; edge: number; R: number; width: number; font: number }) {
  const mids = items.map((x, i) => items.slice(0, i).reduce((s, y) => s + y.share, 0) + x.share / 2);
  const place = (rot: number) => items.map((x, i) => fit(x.node.name, x.share, mids[i] + rot, hole, edge, font));
  let rot = 0, labels: (Label | null)[] = place(0);
  for (let pass = 0; pass < 3; pass++) { // turning the ring changes what fits, so settle it
    const thin = labels.flatMap((l, i) => (l || items[i].share > 0.12 ? [] : [i]));
    if (!thin.length) break;
    const a = mids[thin[0]] - items[thin[0]].share / 2, z = thin[thin.length - 1];
    rot = -(a + mids[z] + items[z].share / 2) / 2;
    if (rot < -0.5) rot += 1;
    labels = place(rot);
  }
  let top = -(R + 12);
  for (const side of [-1, 1]) {
    const flags = labels.flatMap((l, i) => {
      if (l || items[i].share > 0.12) return [];
      const t = mids[i] + rot, turn = t - Math.round(t);
      return (turn < 0 ? -1 : 1) === side && Math.abs(turn) < 0.27 ? [{ i, x: Math.abs(spot(edge, turn)[0]), y: spot(edge, turn)[1] }] : [];
    }).sort((a, b) => a.x - b.x);
    let least = 5;
    for (const g of flags) { g.x = Math.max(g.x, least); least = g.x + 9; }
    let most = width / 2 - 104, ceiling = Infinity;
    for (const g of flags.reverse()) { // from the side inward, each flag a step higher
      g.x = Math.min(g.x, most); most = g.x - 9;
      const max = Math.floor((width / 2 - g.x - 6) / (font * 0.57)), raw = items[g.i].share * 100, share = raw < 0.05 ? "<0.1%" : pct(raw);
      const all = wrap(`${items[g.i].node.name} ${share}`, max);
      const lines = all.length <= 3 && all.every((l) => l.length <= max) ? all : [...wrap(items[g.i].node.name, max, 2), share];
      const y = Math.min(ceiling, -Math.sqrt(Math.max(0, (R + 9) ** 2 - g.x ** 2)) - 9, g.y - 9);
      ceiling = y - lines.length * font * 1.2 - 3;
      top = Math.min(top, ceiling);
      labels[g.i] = { in: false, x: side * g.x, y, lines };
    }
  }
  // What is left sits too far down for a flag. Use smaller type, then a shortened name.
  labels = labels.map((l, i) => {
    const small = (cut: boolean) => fit(items[i].node.name, items[i].share, mids[i] + rot, hole, edge, 10, cut);
    return l ?? small(false) ?? small(true);
  });
  return { rot, labels, top };
}
