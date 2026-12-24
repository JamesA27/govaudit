import type { Metadata } from "next";
import Bills from "@/components/Bills";
import { DEEP } from "@/lib/places";

export const dynamicParams = false;
export const generateStaticParams = () => DEEP.map((state) => ({ state }));
export const metadata: Metadata = { title: "California bills" };
export default async function Page({ params }: { params: Promise<{ state: string }> }) {
  return <Bills state={(await params).state} />;
}
