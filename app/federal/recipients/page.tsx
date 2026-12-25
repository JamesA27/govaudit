import type { Metadata } from "next";
import Recipients from "@/components/Recipients";
import data from "@/public/data/treasury.json";
import evidence from "@/public/data/evidence.json";
import type { Node, Period } from "@/lib/types";

export const metadata: Metadata = { title: "Who gets federal money" };
export default function Page() {
  // Where each traced budget line sits on the budget page, so a profile can link back to it.
  const links: Record<string, [string, string]> = {}, wanted = evidence.index as Record<string, string>;
  const walk = (n: Node, ids: string[], names: string[]) => {
    if (wanted[n.path]) links[n.path] = [names.slice(-2).join(": "), `/federal/budget/?by=agency&at=${ids.join("/")}`];
    n.children?.forEach((k) => walk(k, [...ids, k.id!], [...names, k.name]));
  };
  walk((data.periods as Period[])[0].agency, [], []);
  return <Recipients links={links} />;
}
