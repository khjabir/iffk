import "server-only";
import { db, ipHash, sha256 } from "./db";
import { overQuota, quotaUsed, sameString } from "./guard";

/**
 * Admin access.
 * - Set ADMIN_KEY in Vercel's environment variables (Production and Preview). This is required on Vercel.
 * - A passcode saved earlier from the admin page keeps working.
 * - Only on a local machine can the first passcode entered on /admin be saved (for testing).
 * Wrong passcodes are counted per network: after 10 in 15 minutes, that network is locked out for the rest of the window.
 */
const MAX_FAILS = 10;
const bucket = () => Math.floor(Date.now() / (15 * 60 * 1000));
const failKey = async (req: Request) => `adminfail:${await ipHash(req)}:${bucket()}`;
export const canClaim = () => !process.env.VERCEL && !process.env.ADMIN_KEY;

export async function lockedOut(req: Request) {
  const q = await db();
  return !!q && (await quotaUsed(q, await failKey(req))) >= MAX_FAILS;
}
async function failed(req: Request) {
  const q = await db();
  if (q) await overQuota(q, await failKey(req), 1, MAX_FAILS);
}

async function matches(key: string) {
  if (!key) return false;
  if (process.env.ADMIN_KEY) return sameString(key, process.env.ADMIN_KEY);
  const q = await db();
  if (!q) return false;
  const [row] = await q(`SELECT value FROM settings WHERE key = 'admin_hash'`);
  return !!row && sameString(String(row.value), await sha256(`iffk-admin|${key}`));
}

export async function checkAdmin(req: Request): Promise<boolean> {
  const key = req.headers.get("x-admin-key") || "";
  if (!key) return false;
  const [locked, ok] = await Promise.all([lockedOut(req), matches(key)]); // both lookups at once
  if (locked) return false;
  if (ok) return true;
  await failed(req);
  return false;
}

export async function claimOrCheck(req: Request, key: string): Promise<{ ok: boolean; claimed?: boolean; reason?: string }> {
  if (await lockedOut(req)) return { ok: false, reason: "Too many wrong passcodes from this network. Try again in 15 minutes." };
  const q = await db();
  if (!q) return { ok: false, reason: "Connect a database first." };
  if (!process.env.ADMIN_KEY) {
    const [row] = await q(`SELECT value FROM settings WHERE key = 'admin_hash'`);
    if (!row) {
      if (!canClaim()) return { ok: false, reason: "Set ADMIN_KEY in Vercel (Settings → Environment Variables, Production and Preview), then redeploy." };
      if (key.length < 8) return { ok: false, reason: "Choose a passcode of at least 8 characters." };
      await q(`INSERT INTO settings (key, value) VALUES ('admin_hash', $1) ON CONFLICT (key) DO NOTHING`, [await sha256(`iffk-admin|${key}`)]);
      return (await matches(key)) ? { ok: true, claimed: true } : { ok: false, reason: "Wrong passcode." };
    }
  }
  if (await matches(key)) return { ok: true };
  await failed(req);
  return { ok: false, reason: "Wrong passcode." };
}
