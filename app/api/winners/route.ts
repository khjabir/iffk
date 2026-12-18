import { db, json } from "@/lib/server/db";
import type { Winners } from "@/lib/winners";

export const dynamic = "force-dynamic";

/** The winners entered so far, for Home. Cached at the edge for a minute, so everyone sees a new entry within about one. */
export async function GET(req: Request) {
  // one cached answer for everyone: no query strings to make each one a fresh trip to the database
  if (new URL(req.url).search) return json({ error: "bad request" }, { status: 400, cache: "public, s-maxage=3600" });
  const q = await db().catch(() => null);
  let doc: Winners = { items: [], at: null };
  if (q) {
    const [row] = await q(`SELECT value FROM settings WHERE key = 'winners'`).catch(() => []);
    try { if (row) doc = JSON.parse(String(row.value)); } catch {}
  }
  return json(doc, { cache: "public, s-maxage=60, stale-while-revalidate=300" });
}
