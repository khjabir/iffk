import { db, json, RID_SQL } from "@/lib/server/db";
import { BY_SLUG } from "@/lib/server/films";
import { RID } from "@/lib/listsync";

export const dynamic = "force-dynamic";

/**
 * A verified reviewer's public page: their name and visible reviews, by public reviewer id. Nothing private:
 * no email, account or device. Only ?id= is accepted, and the answer is cached at Vercel's edge for 5 minutes,
 * so the database sees at most one query per reviewer every few minutes however many people open the page.
 */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const id = params.get("id") || "";
  if (!RID.test(id) || [...params.keys()].some((k) => k !== "id")) return json({ error: "bad request" }, { status: 400, cache: "public, s-maxage=3600" });
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { cache: "public, s-maxage=60" });
  const rows = await q(`SELECT r.slug, r.stars, r.body, r.ts, r.edits, r.likes, coalesce(p.name, r.name) AS name
    FROM reviews r LEFT JOIN reviewers p ON p.device = r.author
    WHERE r.status = 'visible' AND r.author LIKE 'g:%' AND ${RID_SQL("r.author")} = $1 ORDER BY r.ts DESC LIMIT 300`, [id]);
  if (!rows.length) return json({ error: "not found" }, { status: 404, cache: "public, s-maxage=120" });
  const [ph] = await q(`SELECT v FROM avatars WHERE author LIKE 'g:%' AND ${RID_SQL("author")} = $1`, [id]);
  const reviews = rows.filter((r) => BY_SLUG[String(r.slug)]).map((r) => ({ slug: r.slug, stars: Number(r.stars), body: r.body, ts: r.ts, edited: Number(r.edits) > 0, likes: Number(r.likes) || 0 }));
  return json({ enabled: true, id, name: rows[0].name, ...(ph ? { av: ph.v } : {}), reviews }, { cache: "public, s-maxage=300, stale-while-revalidate=1800" });
}
