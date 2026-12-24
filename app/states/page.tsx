import type { Metadata } from "next";
import StatesMap from "@/components/StatesMap";

export const metadata: Metadata = { title: "States" };
export default function Page() {
  return <StatesMap />;
}
