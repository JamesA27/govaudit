"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { DEEP } from "@/lib/places";

export default function Nav() {
  const at = usePathname();
  const inStates = at.startsWith("/states"), code = at.match(/^\/states\/(\w\w)\//)?.[1];
  const base = code ? `/states/${code}` : "/federal";
  const cur = (p: string) => (at.startsWith(`${base}/${p}`) || (p === "budget" && at === "/") ? "page" : undefined);
  const bills = !code || DEEP.includes(code);
  return (
    <header className="nav">
      <Link href="/" className="brand">govaudit</Link>
      <nav aria-label="Government level" className="level">
        <Link href="/federal/budget/" aria-current={inStates ? undefined : "true"}>Federal</Link>
        <Link href="/states/" aria-current={inStates ? "true" : undefined}>States</Link>
      </nav>
      {(!inStates || code) && (
        <nav aria-label="Section" className="tabs">
          <Link href={`${base}/taxes/`} aria-current={cur("taxes")}>Taxes</Link>
          <Link href={`${base}/budget/`} aria-current={cur("budget")}>Budget</Link>
          {!inStates && <Link href="/federal/recipients/" aria-current={cur("recipients")}>Recipients</Link>}
          {bills ? <Link href={`${base}/bills/`} aria-current={cur("bills")}>Bills</Link> : <span className="soon">Bills <small>soon</small></span>}
        </nav>
      )}
    </header>
  );
}
