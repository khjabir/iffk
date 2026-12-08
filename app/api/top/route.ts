import { db, json } from "@/lib/server/db";
import { BY_SLUG } from "@/lib/server/films";

export const dynamic = "force-dynamic";

/** A film needs this many public reviews to be ranked, and the home page shows the list once this many films qualify. */
const MIN_REVIEWS = 5;
const MIN_FILMS = 5;

/**
 * IFFK audience favourites: films ranked by their public reviews from festival-goers.
 * The score is a weighted average that pulls films with few reviews towards the overall average,
 * so 5 five-star reviews don't outrank 40 reviews averaging 4.8.
 */
export async function GET() {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { cache: "public, s-maxage=300" });
  const rows = await q(`SELECT slug, count(*)::int AS n, avg(stars)::float AS avg, sum(stars)::float AS total
    FROM reviews WHERE status = 'visible' GROUP BY slug`);
  const all = rows.filter((r) => BY_SLUG[r.slug as string]);
  const reviews = all.reduce((a, r) => a + Number(r.n), 0);
  const mean = reviews ? all.reduce((a, r) => a + Number(r.total), 0) / reviews : 3.5;
  const films = all.filter((r) => Number(r.n) >= MIN_REVIEWS)
    .map((r) => ({ slug: r.slug as string, n: Number(r.n), avg: Math.round(Number(r.avg) * 100) / 100, score: (Number(r.total) + MIN_REVIEWS * mean) / (Number(r.n) + MIN_REVIEWS) }))
    .sort((a, b) => b.score - a.score || b.n - a.n);
  return json({ enabled: true, minReviews: MIN_REVIEWS, minFilms: MIN_FILMS, films }, { cache: "public, s-maxage=300, stale-while-revalidate=1800" });
}
