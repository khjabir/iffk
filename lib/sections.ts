/**
 * Short codes for IFFK sections, shown as small tags on posters, lists and film pages.
 * Edit the list to change a code; sections not listed get no tag.
 * Matching is by exact name, or by the start of the name for families of sections (e.g. every "Homage: …").
 */
const EXACT: Record<string, string> = {
  "International Competition": "IC",
  "World Cinema": "WC",
  "Malayalam Cinema Today": "MCT",
  "Indian Cinema Now": "ICN",
  "Festival Winners": "FW",
  "Critics Discovery": "CD",
  "Kaleidoscope": "KAL",
  "Arabian Tales": "ARB",
  "American Independent Cinema": "AIC",
  "Restored Classics": "RC",
  "Special Screening": "SPL", "Jury Films": "JF",
};
const PREFIX: [string, string][] = [
  ["She Cinema", "SHE"],
  ["Africa", "AFR"],
  ["ASEAN", "ASEAN"],
  ["Retrospective: Pedro Almod", "PA"],
  ["Birth Centenary Retrospective: An Era Called Prem Nazir", "PN"],
  ["Contemporary Filmmakers in Focus", "CFF"],
  ["IFFK+", "NXT"],
  ["Kinetic Reveries", "ANI"],
  ["Latin America", "LAT"],
  ["Lifetime Achievement Award", "LTA"],
  ["Russian Classics", "RUS"],
  ["The Makhmalbafs", "MKF"],
  ["Country Focus", "CF"],
  ["Spirit of Cinema Award", "SOC"],
  ["The Year of Andrzej Wajda", "AW"],
  ["Aribam Shyam Sharma", "AS"],
  ["Films From North East", "NE"],
  ["Horror Flicks", "HOR"],
  ["The Gaze of Becoming", "CS"],
  ["The Unfading Image of Her", "MK"],
  ["Centenary Screening", "CEN"],
  ["Homage", "HOM"],
];

export function sectionCode(section: string | null | undefined): string | null {
  if (!section) return null;
  return EXACT[section] ?? PREFIX.find(([p]) => section.startsWith(p))?.[1] ?? null;
}

/** Festival highlights such as the opening and closing films (set in data/highlights.json). */
export const EVENT_LABEL: Record<string, string> = { opening: "Opening film", closing: "Closing film" };
