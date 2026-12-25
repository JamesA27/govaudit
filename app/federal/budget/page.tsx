import type { Metadata } from "next";
import Budget from "@/components/Budget";
import data from "@/public/data/treasury.json";
import evidence from "@/public/data/evidence.json";
import benefits from "@/public/data/benefits.json";
import type { Benefits, Period } from "@/lib/types";

export const metadata: Metadata = { title: "Federal budget" };
export default function Page() {
  const periods = (data.periods as Period[]).map(({ revenue, ...p }) => ({ ...p, revenue: { amount: revenue.amount, prior: revenue.prior } }));
  return <Budget periods={periods} evidence={evidence.index as Record<string, string>} evidenceUpdated={evidence.updated} benefits={benefits as unknown as Benefits} />;
}
