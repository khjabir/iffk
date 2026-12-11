import { db, json } from "@/lib/server/db";
import { BY_SLUG } from "@/lib/server/films";

export const dynamic = "force-dynamic";

/**
 * What delegates are doing with each film, for "Trending among delegates" and the delegate rating badges:
 * - sl: people with the film on their list right now (Must see or Maybe), one per phone or computer;
 * - d: people who added it to their list in the last 24 hours;
 * - rn, r: how many rated it after seeing it, and their average (stars, quarter steps).
 * Counts only, nothing about who. Cached at the CDN for 5 minutes, so the database sees ~one query a few minutes.
 */
export async function GET(req: Request) {
  // no parameters: an extra one would make every request a cache miss that reaches the database
  if (new URL(req.url).search) return json({ error: "bad request" }, { status: 400, cache: "public, s-maxage=3600" });
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { cache: "public, s-maxage=300" });
  const [now, today] = await Promise.all([
    q(`SELECT slug, count(*) FILTER (WHERE pick IN ('must','maybe'))::int AS sl, count(stars)::int AS rn, avg(stars)::float AS r
       FROM picks GROUP BY slug`),
    q(`SELECT slug, count(DISTINCT device)::int AS d FROM events
       WHERE type = 'pick' AND val IN ('must','maybe') AND ts > now() - interval '24 hours' AND slug IS NOT NULL GROUP BY slug`),
  ]);
  const d = new Map(today.map((r) => [String(r.slug), Number(r.d)]));
  const films: [string, number, number, number, number | null][] = [];
  for (const r of now) {
    const slug = String(r.slug);
    if (!BY_SLUG[slug]) continue;
    const sl = Number(r.sl), rn = Number(r.rn);
    if (!sl && !rn && !d.get(slug)) continue;
    films.push([slug, sl, Math.min(d.get(slug) ?? 0, sl), rn, rn ? Math.round(Number(r.r) * 100) / 100 : null]);
  }
  return json({ enabled: true, at: new Date().toISOString(), films }, { cache: "public, s-maxage=300, stale-while-revalidate=1800" });
}
