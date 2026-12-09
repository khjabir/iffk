// Site-wide details used for search engines and link previews.
// Set NEXT_PUBLIC_SITE_URL in Vercel to the public address (for example a custom domain).
// Without it, Vercel's production address is used.
const fromVercel = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : null;
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || fromVercel || "http://localhost:3000").replace(/\/+$/, "");

export const SITE_NAME = "IFFK 2026 Planner";
export const FESTIVAL = "31st International Film Festival of Kerala";
export const FESTIVAL_DATES = "11–18 December 2026";
export const FESTIVAL_CITY = "Thiruvananthapuram";

export const SITE_TITLE = "IFFK 2026 Planner: films, schedule and reviews for the 31st IFFK";
export const SITE_DESCRIPTION =
  "Plan IFFK 2026, the 31st International Film Festival of Kerala in Thiruvananthapuram, 11–18 December 2026. Browse every film in the programme with synopses, trailers, cast and crew, ratings, festival history and delegate reviews, and build your own shortlist.";

export const KEYWORDS = [
  "IFFK 2026", "IFFK", "31st IFFK", "IFFK 31", "International Film Festival of Kerala", "International Film Festival of Kerala 2026",
  "31st International Film Festival of Kerala", "IFFK schedule", "IFFK 2026 schedule", "IFFK 2026 films", "IFFK film list",
  "IFFK 2026 movies", "IFFK reviews", "IFFK delegate", "IFFK Thiruvananthapuram", "Trivandrum film festival", "Kerala film festival",
  "Kerala State Chalachitra Academy", "Malayalam Cinema Today", "IFFK International Competition", "World Cinema IFFK", "ചലച്ചിത്രമേള", "ഐഎഫ്എഫ്കെ",
];

export const abs = (path: string) => (/^https?:/.test(path) ? path : `${SITE_URL}${path.startsWith("/") ? "" : "/"}${path}`);
