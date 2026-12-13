import { author } from "@/lib/server/auth";
import { db, json } from "@/lib/server/db";

export const dynamic = "force-dynamic";

/**
 * Likes on your own reviews, for the heart next to the profile icon: { reviews: [[id, slug, likes, lastLikedMs]] }.
 * Who you are: the signed-in Google account, or this phone for reviews posted without signing in.
 * One indexed query (reviews by author, newest like per review from review_likes' primary key). The app only
 * asks when you have public reviews, and at most every 5 minutes (the app keeps the answer), so it isn't cached here.
 * Likes stay anonymous: no liker is ever returned.
 */
export async function GET(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false });
  const who = await author(q, req, new URL(req.url).searchParams.get("d"), true);
  if ("error" in who) return json({ error: who.error }, { status: who.status });
  const rows = await q(`SELECT r.id::text AS id, r.slug, r.likes, (SELECT max(l.ts) FROM review_likes l WHERE l.review = r.id) AS last
    FROM reviews r WHERE r.author = $1 AND r.deleted_at IS NULL AND r.status = 'visible' ORDER BY r.ts DESC LIMIT 300`, [who.who]);
  return json({
    enabled: true,
    signedIn: who.verified,
    reviews: rows.map((r) => [r.id, r.slug, Number(r.likes) || 0, r.last ? new Date(r.last as string | Date).getTime() || 0 : 0]),
  });
}
