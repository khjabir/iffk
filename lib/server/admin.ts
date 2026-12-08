import "server-only";
import { db, sha256 } from "./db";

/**
 * Admin access. Two options:
 * 1. Set ADMIN_KEY in Vercel's environment variables (recommended), or
 * 2. Without it, the first passcode entered on /admin (8+ characters) is saved as the admin passcode.
 *    Open /admin right after connecting the database so nobody else claims it first.
 */
export async function checkAdmin(req: Request): Promise<boolean> {
  const key = req.headers.get("x-admin-key") || "";
  if (!key) return false;
  if (process.env.ADMIN_KEY) return key === process.env.ADMIN_KEY;
  const q = await db();
  if (!q) return false;
  const [row] = await q(`SELECT value FROM settings WHERE key = 'admin_hash'`);
  return !!row && row.value === (await sha256(`iffk-admin|${key}`));
}

export async function claimOrCheck(key: string): Promise<{ ok: boolean; claimed?: boolean; reason?: string }> {
  if (process.env.ADMIN_KEY) return { ok: key === process.env.ADMIN_KEY, reason: "Wrong passcode." };
  const q = await db();
  if (!q) return { ok: false, reason: "Connect a database first." };
  const [row] = await q(`SELECT value FROM settings WHERE key = 'admin_hash'`);
  const h = await sha256(`iffk-admin|${key}`);
  if (!row) {
    if (key.length < 8) return { ok: false, reason: "Choose a passcode of at least 8 characters." };
    await q(`INSERT INTO settings (key, value) VALUES ('admin_hash', $1) ON CONFLICT (key) DO NOTHING`, [h]);
    const [again] = await q(`SELECT value FROM settings WHERE key = 'admin_hash'`);
    return again?.value === h ? { ok: true, claimed: true } : { ok: false, reason: "Wrong passcode." };
  }
  return row.value === h ? { ok: true } : { ok: false, reason: "Wrong passcode." };
}
