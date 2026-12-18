/**
 * IFFK 2026 award winners: entered on the insights page as the closing ceremony announces them, shown on Home.
 * Kept as one small document in the settings table; the public read is cached at the edge for a minute.
 */
export type Winner = {
  /** the award, e.g. "Suvarna Chakoram for Best Film" */
  c: string;
  /** the film in the programme, when there is one */
  s?: string;
  /** who won, as it should read: the director, the performer, or the film's title when it isn't in the programme */
  w?: string;
  /** a line to add, e.g. "Shared with …" */
  n?: string;
};
export type Winners = { items: Winner[]; at: string | null };

/** The 30th IFFK's (2025) award categories, most prestigious first: the starting list to fill in. */
export const CATEGORIES = [
  "Suvarna Chakoram for Best Film",
  "Rajata Chakoram for Best Director",
  "Rajata Chakoram for Best Debut Director",
  "Audience Poll Award",
  "FIPRESCI Award for Best International Film",
  "FIPRESCI Award for Best Malayalam Film of a Debut Director",
  "NETPAC Award for the Best Asian Film",
  "NETPAC Award for the Best Malayalam Film",
  "FFSI KR Mohanan Award for Best Debut Director from India",
  "Special Jury Mention for Performance",
  "Special Jury Mention for Technical Excellence",
];

/** A winner counts once it names a film or a person. */
export const filled = (x: Winner) => !!(x.s || x.w?.trim());

export function clean(raw: unknown): Winner[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).flatMap((x) => {
    if (!x || typeof x !== "object") return [];
    const o = x as Record<string, unknown>;
    const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
    const c = str(o.c, 120);
    if (!c) return [];
    const w: Winner = { c };
    const s = str(o.s, 120); if (/^[a-z0-9-]+$/.test(s)) w.s = s;
    const who = str(o.w, 160); if (who) w.w = who;
    const n = str(o.n, 200); if (n) w.n = n;
    return [w];
  });
}
