"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function Nav() {
  const at = usePathname();
  const cur = (p: string) => (at.startsWith(p) || (p === "/federal/budget" && at === "/") ? "page" : undefined);
  return (
    <header className="nav">
      <Link href="/" className="brand">govaudit</Link>
      <nav aria-label="Government level" className="level">
        <Link href="/federal/budget/" aria-current="true">Federal</Link>
        <span className="soon">States <small>soon</small></span>
      </nav>
      <nav aria-label="Section" className="tabs">
        <Link href="/federal/taxes/" aria-current={cur("/federal/taxes")}>Taxes</Link>
        <Link href="/federal/budget/" aria-current={cur("/federal/budget")}>Budget</Link>
        <Link href="/federal/bills/" aria-current={cur("/federal/bills")}>Bills</Link>
      </nav>
    </header>
  );
}
