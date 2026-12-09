import { FACETS, FACET, type FacetKey } from "@/lib/data";
import FacetView from "./view";

export const dynamicParams = false;

export function generateStaticParams() {
  return FACETS.map((f) => ({ facet: f.key }));
}

export async function generateMetadata({ params }: { params: Promise<{ facet: string }> }) {
  const { facet } = await params;
  const label = FACET[facet as FacetKey]?.label ?? "Browse";
  return {
    title: { absolute: `${label}: IFFK 2026 films` },
    description: `${label}: browse every film at the 31st International Film Festival of Kerala, Thiruvananthapuram.`,
    alternates: { canonical: `/browse/${facet}/` },
  };
}

export default async function Page({ params }: { params: Promise<{ facet: string }> }) {
  const { facet } = await params;
  return <FacetView facet={facet as FacetKey} />;
}
