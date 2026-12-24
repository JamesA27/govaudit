import type { Metadata } from "next";
import Bills from "@/components/Bills";

export const metadata: Metadata = { title: "Federal bills" };
export default function Page() {
  return <Bills />;
}
