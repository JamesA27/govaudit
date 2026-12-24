"use client";
import { useCallback, useEffect, useState } from "react";
import type { Node } from "./types";

/** Drill position and options live in the query string, so back works and every view can be shared. */
export function useQuery() {
  const [q, setQ] = useState<Record<string, string>>({});
  useEffect(() => {
    const read = () => setQ(Object.fromEntries(new URLSearchParams(location.search)));
    read();
    addEventListener("popstate", read);
    return () => removeEventListener("popstate", read);
  }, []);
  const set = useCallback((next: Record<string, string | undefined>, replace = false) => {
    const p = new URLSearchParams(location.search);
    for (const [k, v] of Object.entries(next)) v ? p.set(k, v) : p.delete(k);
    const s = p.toString().replaceAll("%2F", "/");
    history[replace ? "replaceState" : "pushState"](null, "", s ? `?${s}` : location.pathname);
    setQ(Object.fromEntries(p));
  }, []);
  return [q, set] as const;
}

/** Follow ids as far as they exist, so a stale link lands on the nearest parent. */
export function trailOf(root: Node, at = ""): Node[] {
  const out = [root];
  for (const id of at.split("/").filter(Boolean)) {
    const next = out[out.length - 1].children?.find((c) => c.id === id);
    if (!next) break;
    out.push(next);
  }
  return out;
}
export const idsOf = (trail: Node[]) => trail.slice(1).map((n) => n.id).join("/");
