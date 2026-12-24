import type { Metadata } from "next";
import StateTaxes from "@/components/StateTaxes";
import { params } from "@/lib/places";
import { loadState } from "@/lib/loadState";

type P = { params: Promise<{ state: string }> };
export const dynamicParams = false;
export const generateStaticParams = params;
export const generateMetadata = async ({ params }: P): Promise<Metadata> => ({ title: `${(await loadState((await params).state)).name} taxes` });
export default async function Page({ params }: P) {
  return <StateTaxes state={await loadState((await params).state)} />;
}
