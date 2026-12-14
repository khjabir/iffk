import { db, json } from "@/lib/server/db";
import { q4 } from "@/lib/stars";
import { BY_SLUG } from "@/lib/server/films";

export const dynamic = "force-dynamic";

/** The home page shows the list once this many films qualify. */
const MIN_FILMS = 5;
/** A film needs at least this many people's ratings to be ranked; the bar rises as more people review (see below). */
const BASE_MIN = 5;
/** How much one rating counts: signed in with Google (verified), or anonymous (an unverified review, or a private rating). */
const W_VERIFIED = 1;
const W_ANON = 0.5;
/**
 * Confidence: every film starts as if it already had this many (verified) ratings at the festival-wide average.
 * Strong enough that a handful of perfect scores can't beat a large group's very good ones
 * (5 x 5.0 scores below 32 x 4.4), weak enough that 10 or so perfect scores still rise to the top.
 */
const PRIOR = 15;

/**
 * IFFK audience favourites, from every star rating festival-goers give in the app, public or not.
 * - One vote per person per film: a Google account counts once across all its phones; otherwise one per phone.
 *   The vote is the stars of their public review if they posted one (hidden reviews don't count), else the private
 *   rating they gave when marking the film as seen.
 * - Verified votes (from people signed in with Google) count fully; anonymous ones count half: they're easier to fake.
 * - The score is a Bayesian average: (sum of weighted stars + PRIOR x overall average) / (sum of weights + PRIOR).
 *   It is the film's own average once lots of people have rated it, and close to the festival average when only a
 *   few have, so ranking rewards both how good and how many.
 * - A film needs BASE_MIN people (rising to a third of the median film's count, up to 15) to be listed at all.
 */
export async function GET(req: Request) {
  // no parameters: an extra one would make every request a cache miss that reaches the database
  if (new URL(req.url).search) return json({ error: "bad request" }, { status: 400, cache: "public, s-maxage=3600" });
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { cache: "public, s-maxage=300" });
  const rows = await q(`WITH acct AS (
      SELECT DISTINCT ON (device) device, sub FROM sessions WHERE device IS NOT NULL ORDER BY device, last_used DESC
    ), v AS (
      SELECT r.slug, CASE WHEN r.author LIKE 'g:%' THEN r.author WHEN a.sub IS NOT NULL THEN 'g:' || a.sub ELSE r.device END AS who,
             r.stars::float AS stars, (r.author LIKE 'g:%' OR a.sub IS NOT NULL) AS verified, 0 AS pri, r.updated AS t
        FROM reviews r LEFT JOIN acct a ON a.device = r.device WHERE r.status = 'visible'
      UNION ALL
      SELECT p.slug, CASE WHEN a.sub IS NOT NULL THEN 'g:' || a.sub ELSE p.device END, p.stars::float, a.sub IS NOT NULL, 1, p.updated
        FROM picks p LEFT JOIN acct a ON a.device = p.device WHERE p.stars IS NOT NULL
    )
    SELECT DISTINCT ON (slug, who) slug, stars, verified FROM v ORDER BY slug, who, pri, t DESC`);
  type Vote = { s: number; w: number; ok: boolean };
  const films = new Map<string, Vote[]>();
  for (const r of rows) {
    const slug = r.slug as string;
    if (!BY_SLUG[slug]) continue;
    const ok = r.verified === true;
    films.set(slug, [...(films.get(slug) ?? []), { s: q4(Number(r.stars)), w: ok ? W_VERIFIED : W_ANON, ok }]);
  }
  const counts = [...films.values()].map((v) => v.length).sort((a, b) => a - b);
  const median = counts.length ? counts[Math.floor(counts.length / 2)] : 0;
  const minReviews = Math.min(15, Math.max(BASE_MIN, Math.ceil(median / 3)));
  let sw = 0, sws = 0;
  for (const v of films.values()) for (const x of v) { sw += x.w; sws += x.w * x.s; }
  const mean = sw ? sws / sw : 3.5;
  const ranked = [...films].filter(([, v]) => v.length >= minReviews).map(([slug, v]) => {
    const w = v.reduce((a, x) => a + x.w, 0), ws = v.reduce((a, x) => a + x.w * x.s, 0);
    return {
      slug, n: v.length, verified: v.filter((x) => x.ok).length,
      avg: Math.round((ws / w) * 100) / 100, // what people see: the film's own (weighted) average
      score: Math.round(((ws + PRIOR * mean) / (w + PRIOR)) * 1000) / 1000, // what it's ranked by
    };
  }).sort((a, b) => b.score - a.score || b.n - a.n);
  return json({ enabled: true, minReviews, minFilms: MIN_FILMS, films: ranked }, { cache: "public, s-maxage=300, stale-while-revalidate=1800" });
}
