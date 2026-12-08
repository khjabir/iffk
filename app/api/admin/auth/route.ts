import { claimOrCheck } from "@/lib/server/admin";
import { db, json } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!(await db().catch(() => null))) return json({ ok: false, reason: "The database isn’t connected yet. See the setup steps below." });
  const b = await req.json().catch(() => ({}));
  const key = typeof b.key === "string" ? b.key : "";
  await new Promise((r) => setTimeout(r, 400)); // slow down guessing
  return json(await claimOrCheck(key));
}

export async function GET() {
  const q = await db().catch(() => null);
  if (!q) return json({ db: false, claimed: false, env: !!process.env.ADMIN_KEY });
  const [row] = await q(`SELECT 1 AS x FROM settings WHERE key = 'admin_hash'`);
  return json({ db: true, claimed: !!row || !!process.env.ADMIN_KEY, env: !!process.env.ADMIN_KEY });
}
