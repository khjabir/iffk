/**
 * Suggested hashtags for reviews, grouped by the star rating they fit.
 * Shared by the app (suggestion chips) and the server (only these tags are counted in analytics),
 * so typing any other #word still works in a review but isn't counted.
 */
export const TAGS_BY_STARS: Record<number, string[]> = {
  5: ["Masterpiece", "MustWatch", "Moving", "Haunting", "StunningVisuals", "PowerfulActing", "StayedWithMe"],
  4: ["WorthIt", "GreatActing", "Beautiful", "Thoughtful", "StrongScript", "GreatMusic", "Recommend"],
  3: ["Mixed", "SlowBurn", "GoodIdeas", "UnevenPacing", "OneTimeWatch", "NiceVisuals", "Divisive"],
  2: ["TooSlow", "Overlong", "Disappointing", "WeakScript", "Confusing", "NotForMe"],
  1: ["Skip", "Boring", "Overrated", "WalkedOut", "Pretentious", "WasteOfTime"],
};

export type Tone = "positive" | "mixed" | "negative";
const toneOf = (stars: number): Tone => (stars >= 4 ? "positive" : stars === 3 ? "mixed" : "negative");

export const TAG_INFO: Record<string, { tag: string; tone: Tone }> = Object.fromEntries(
  Object.entries(TAGS_BY_STARS).flatMap(([s, tags]) => tags.map((t) => [t.toLowerCase(), { tag: t, tone: toneOf(Number(s)) }])),
);

/** Known tags in a piece of text, in their canonical spelling, without duplicates. */
export function extractTags(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/#([A-Za-z]+)/g)) {
    const info = TAG_INFO[m[1].toLowerCase()];
    if (info && !out.includes(info.tag)) out.push(info.tag);
  }
  return out.slice(0, 12);
}

/** Only known tags from a comma-separated list (for data arriving at the server). */
export const cleanTagList = (val: string) => extractTags(val.split(",").map((t) => `#${t.trim()}`).join(" "));
