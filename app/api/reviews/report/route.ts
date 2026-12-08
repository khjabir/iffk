import { db, json } from "@/lib/server/db";

export const dynamic = "force-dynamic";

/** Report a review. Three reports from different devices hide it until an admin looks at it. */
export async function POST(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  const device = typeof b.d === "string" ? b.d.slice(0, 64) : "";
  const id = Number(b.id);
  if (!/^[\w-]{8,64}$/.test(device) || !Number.isInteger(id)) return json({ error: "bad request" }, { status: 400 });
  await q(`INSERT INTO review_reports (review_id, device) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [id, device]);
  await q(`UPDATE reviews SET reports = (SELECT count(*) FROM review_reports WHERE review_id = $1),
           status = CASE WHEN status = 'visible' AND (SELECT count(*) FROM review_reports WHERE review_id = $1) >= 3 THEN 'hidden' ELSE status END
           WHERE id = $1`, [id]);
  return json({ ok: true });
}
