import { db, json } from "@/lib/server/db";
import { q4 } from "@/lib/stars";
import { BY_SLUG } from "@/lib/server/films";

export const dynamic = "force-dynamic";

/** The home page shows the list once this many films qualify. */
const MIN_FILMS = 5;
/** A film needs at least this many votes to be ranked; the bar rises as more people review (see below). */
const BASE_MIN = 5;

/**
 * IFFK audience favourites, from every star rating festival-goers give in the app, public or not:
 * - one vote per phone or computer per film: the stars of its public review if it posted one (hidden reviews
 *   don't count), otherwise the private rating it gave when marking the film as seen;
 * - built so a small group can't game it:
 * - the minimum number of votes rises with activity: 5, or a third of the median film's votes, up to 15;
 * - the score is a weighted average that pulls films with few votes towards the overall average,
 *   so 5 five-star votes don't outrank 40 votes averaging 4.8.
 */
export async function GET(req: Request) {
  // no parameters: an extra one would make every request a cache miss that reaches the database
  if (new URL(req.url).search) return json({ error: "bad request" }, { status: 400, cache: "public, s-maxage=3600" });
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { cache: "public, s-maxage=300" });
  const rows = await q(`SELECT DISTINCT ON (slug, device) slug, device, stars FROM (
      SELECT slug, device, avg(stars)::float AS stars, 0 AS pri FROM reviews WHERE status = 'visible' GROUP BY slug, device
      UNION ALL
      SELECT slug, device, stars::float, 1 FROM picks WHERE stars IS NOT NULL
    ) v ORDER BY slug, device, pri`);
  const films = new Map<string, number[]>();
  for (const r of rows) if (BY_SLUG[r.slug as string]) films.set(r.slug as string, [...(films.get(r.slug as string) ?? []), q4(Number(r.stars))]);
  const counts = [...films.values()].map((v) => v.length).sort((a, b) => a - b);
  const median = counts.length ? counts[Math.floor(counts.length / 2)] : 0;
  const minReviews = Math.min(15, Math.max(BASE_MIN, Math.ceil(median / 3)));
  const all = [...films.values()].flat();
  const mean = all.length ? all.reduce((a, b) => a + b, 0) / all.length : 3.5;
  const ranked = [...films].filter(([, v]) => v.length >= minReviews).map(([slug, v]) => {
    const total = v.reduce((a, b) => a + b, 0);
    return { slug, n: v.length, avg: Math.round((total / v.length) * 100) / 100, score: (total + minReviews * mean) / (v.length + minReviews) };
  }).sort((a, b) => b.score - a.score || b.n - a.n);
  return json({ enabled: true, minReviews, minFilms: MIN_FILMS, films: ranked }, { cache: "public, s-maxage=300, stale-while-revalidate=1800" });
}
