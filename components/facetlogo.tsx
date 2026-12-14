import { FEST_LOGO, META } from "@/lib/data";
import { FestLogo } from "./logos";

const m = META as unknown as { circuitSlugs?: Record<string, string>; providerIcons?: Record<string, string> };

/** Logo for a facet value where one exists: festival marks for the circuit facet, service icons for streaming. */
export function FacetLogo({ facet, value, size = 22 }: { facet: string; value: string; size?: number }) {
  if (facet === "circuit") return <FestLogo slug={m.circuitSlugs?.[value]} height={size} title={value} />;
  if (facet === "festival") return <FestLogo slug={FEST_LOGO[value]} height={size} title={value} />;
  if (facet === "streaming") {
    const icon = m.providerIcons?.[value];
    // eslint-disable-next-line @next/next/no-img-element
    return icon ? <img src={icon} alt="" className="slogo" style={{ width: size, height: size, borderRadius: 6 }} loading="lazy" /> : null;
  }
  return null;
}

export function ProviderIcon({ name, size = 14 }: { name: string; size?: number }) {
  const icon = m.providerIcons?.[name];
  // eslint-disable-next-line @next/next/no-img-element
  return icon ? <img src={icon} alt="" className="slogo" style={{ width: size, height: size, borderRadius: 3 }} loading="lazy" /> : null;
}
