import type { Metadata } from "next";
import Taxes from "@/components/Taxes";
import data from "@/public/data/treasury.json";
import wealth from "@/public/data/wealth.json";
import type { Period } from "@/lib/types";

export const metadata: Metadata = { title: "Federal taxes" };
export default function Page() {
  const periods = (data.periods as Period[]).map(({ asOf, fiscalYear, label, revenue, purpose }) => ({ asOf, fiscalYear, label, revenue, spent: { amount: purpose.amount, prior: purpose.prior } }));
  return <Taxes periods={periods} wealth={wealth} />;
}
