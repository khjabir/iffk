import { checkAdmin } from "@/lib/server/admin";
import { db, json } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await checkAdmin(req))) return json({ error: "unauthorised" }, { status: 401 });
  const q = (await db())!;
  const rows = await q(`SELECT id::text AS id, ts, updated, slug, name, left(md5(author), 6) AS who, md5(author) AS who_full, author LIKE 'g:%' AS verified, stars, body, status, reports FROM reviews
    ORDER BY (status = 'pending') DESC, (status <> 'visible' OR reports > 0) DESC, ts DESC LIMIT 1000`);
  return json({ reviews: rows });
}

/** { id, status: "visible" | "hidden" } or { id, delete: true } */
export async function POST(req: Request) {
  if (!(await checkAdmin(req))) return json({ error: "unauthorised" }, { status: 401 });
  const q = (await db())!;
  const b = await req.json().catch(() => ({}));
  const id = Number(b.id);
  if (!Number.isInteger(id)) return json({ error: "bad id" }, { status: 400 });
  if (b.delete) {
    await q(`DELETE FROM review_reports WHERE review_id = $1`, [id]);
    await q(`DELETE FROM reviews WHERE id = $1`, [id]);
  } else if (b.status === "visible" || b.status === "hidden") {
    await q(`UPDATE reviews SET status = $2, reports = CASE WHEN $2 = 'visible' THEN 0 ELSE reports END WHERE id = $1`, [id, b.status]);
    if (b.status === "visible") await q(`DELETE FROM review_reports WHERE review_id = $1`, [id]);
  }
  return json({ ok: true });
}
