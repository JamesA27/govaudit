import type { Metadata } from "next";
import StateBudget from "@/components/StateBudget";
import { params } from "@/lib/places";
import { loadState } from "@/lib/loadState";

type P = { params: Promise<{ state: string }> };
export const dynamicParams = false;
export const generateStaticParams = params;
export const generateMetadata = async ({ params }: P): Promise<Metadata> => ({ title: `${(await loadState((await params).state)).name} budget` });
export default async function Page({ params }: P) {
  return <StateBudget state={await loadState((await params).state)} />;
}
