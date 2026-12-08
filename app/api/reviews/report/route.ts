import { db, ipHash, json } from "@/lib/server/db";
import { author } from "@/lib/server/auth";
import { BANNED_MESSAGE, banned, overQuota } from "@/lib/server/guard";

export const dynamic = "force-dynamic";

const HIDE_AT_REPORTERS = 3;
const HIDE_AT_NETWORKS = 2;

/**
 * Report a review. Reporters are the same identities that can post (the Google account when sign-in is on),
 * each can report a limited number of reviews a day, and a review is only hidden automatically when
 * 3 different reporters on at least 2 different networks report it. You can always restore it on the admin page.
 */
export async function POST(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  const id = Number(b.id);
  if (!Number.isInteger(id)) return json({ error: "bad request" }, { status: 400 });
  const who = await author(q, req, b.d);
  if ("error" in who) return json({ error: who.code === "signin" ? "Sign in with Google to report reviews." : who.error, code: who.code }, { status: who.status });
  const ip = await ipHash(req);
  if (await banned(q, { author: who.who, device: typeof b.d === "string" ? b.d : null, ip })) return json({ error: BANNED_MESSAGE, code: "banned" }, { status: 403 });

  const [rv] = await q(`SELECT author FROM reviews WHERE id = $1`, [id]);
  if (!rv) return json({ ok: true });
  if (rv.author === who.who) return json({ error: "You can’t report your own review." }, { status: 400 });
  if ((await overQuota(q, `report:${who.who}`, 1, 20)) || (await overQuota(q, `report-ip:${ip}`, 1, 60)))
    return json({ error: "You’ve reported a lot of reviews today. Thanks, we’ll take it from here." }, { status: 429 });

  await q(`INSERT INTO review_reports (review_id, device, ip_hash) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [id, who.who, ip]);
  await q(`UPDATE reviews SET reports = r.n,
             status = CASE WHEN status = 'visible' AND r.n >= $2 AND r.nets >= $3 THEN 'hidden' ELSE status END
           FROM (SELECT count(*)::int AS n, count(DISTINCT ip_hash)::int AS nets FROM review_reports WHERE review_id = $1) r
           WHERE id = $1`, [id, HIDE_AT_REPORTERS, HIDE_AT_NETWORKS]);
  return json({ ok: true });
}
