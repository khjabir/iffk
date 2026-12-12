import { author } from "@/lib/server/auth";
import { db, json } from "@/lib/server/db";

export const dynamic = "force-dynamic";

/**
 * Like or unlike a review: { d: device, id: review id, like: true | false } → { likes }.
 * One like per Google account (when signed in) or per phone otherwise; you can't like your own review.
 * A single query each way: the like row and the review's count change together.
 */
export async function POST(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  const id = String(b.id ?? "");
  if (!/^\d{1,18}$/.test(id) || typeof b.like !== "boolean") return json({ error: "bad request" }, { status: 400 });
  const who = await author(q, req, typeof b.d === "string" ? b.d.slice(0, 64) : "", true);
  if ("error" in who) return json({ error: who.error }, { status: who.status });
  const [r] = b.like
    ? await q(`WITH ins AS (
        INSERT INTO review_likes (review, liker) SELECT $1::bigint, $2
        WHERE EXISTS (SELECT 1 FROM reviews WHERE id = $1::bigint AND status = 'visible' AND deleted_at IS NULL AND author <> $2 AND device <> $3)
        ON CONFLICT DO NOTHING RETURNING 1)
      UPDATE reviews SET likes = likes + (SELECT count(*) FROM ins) WHERE id = $1::bigint RETURNING likes, author = $2 OR device = $3 AS own`, [id, who.who, String(b.d ?? "")])
    : await q(`WITH del AS (DELETE FROM review_likes WHERE review = $1::bigint AND liker = $2 RETURNING 1)
      UPDATE reviews SET likes = greatest(0, likes - (SELECT count(*) FROM del)) WHERE id = $1::bigint RETURNING likes, false AS own`, [id, who.who]);
  if (!r) return json({ error: "Review not found." }, { status: 404 });
  if (r.own) return json({ error: "That’s your own review." }, { status: 400 });
  return json({ ok: true, likes: Number(r.likes) });
}
