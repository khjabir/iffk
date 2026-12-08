import { FACETS, FACET, type FacetKey } from "@/lib/data";
import FacetView from "./view";

export const dynamicParams = false;

export function generateStaticParams() {
  return FACETS.map((f) => ({ facet: f.key }));
}

export async function generateMetadata({ params }: { params: Promise<{ facet: string }> }) {
  const { facet } = await params;
  return { title: FACET[facet as FacetKey]?.label ?? "Browse" };
}

export default async function Page({ params }: { params: Promise<{ facet: string }> }) {
  const { facet } = await params;
  return <FacetView facet={facet as FacetKey} />;
}
