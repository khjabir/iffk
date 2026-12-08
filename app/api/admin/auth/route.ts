import { canClaim, claimOrCheck } from "@/lib/server/admin";
import { db, dbVarNames, json } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!(await db().catch(() => null))) return json({ ok: false, reason: "The database isn’t connected yet. See the setup steps below." });
  const b = await req.json().catch(() => ({}));
  const key = typeof b.key === "string" ? b.key : "";
  await new Promise((r) => setTimeout(r, 400)); // slow down guessing
  return json(await claimOrCheck(req, key));
}

export async function GET() {
  let error: string | null = null;
  const q = await db().catch((e) => { error = String((e as Error)?.message ?? e).slice(0, 200); return null; });
  if (!q) return json({ db: false, claimed: false, env: !!process.env.ADMIN_KEY, vercelEnv: process.env.VERCEL_ENV ?? "local", vars: dbVarNames(), error });
  const [row] = await q(`SELECT 1 AS x FROM settings WHERE key = 'admin_hash'`);
  return json({ db: true, claimed: !!row || !!process.env.ADMIN_KEY, env: !!process.env.ADMIN_KEY, canClaim: canClaim() });
}
