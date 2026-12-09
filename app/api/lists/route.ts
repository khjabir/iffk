import { db, json } from "@/lib/server/db";
import { sessionAccount } from "@/lib/server/auth";
import { extrasPaused, overQuota } from "@/lib/server/guard";
import { ipHash } from "@/lib/server/db";
import { cleanDoc, emptyDoc, mergeDocs, type SyncDoc } from "@/lib/listsync";

export const dynamic = "force-dynamic";

/**
 * Lists synced to a Google account, so they appear on every phone and computer the person signs in on.
 * POST { doc } merges this device's copy into the account's copy (newer change wins, film by film)
 * and returns the merged copy for the device to keep. GET returns the account's copy.
 * Only for signed-in people; nothing here is public or used for festival-wide numbers.
 */
async function stored(q: NonNullable<Awaited<ReturnType<typeof db>>>, sub: string): Promise<SyncDoc> {
  const [r] = await q(`SELECT data FROM lists WHERE sub = $1`, [sub]);
  const d = r?.data ? (typeof r.data === "string" ? JSON.parse(r.data) : r.data) : null;
  return cleanDoc(d) ?? emptyDoc();
}

export async function GET(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false });
  const a = await sessionAccount(q, req);
  if (!a) return json({ error: "Sign in with Google to sync your lists.", code: "signin" }, { status: 401 });
  return json({ ok: true, doc: await stored(q, a.sub) });
}

export async function POST(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { status: 503 });
  const a = await sessionAccount(q, req);
  if (!a) return json({ error: "Sign in with Google to sync your lists.", code: "signin" }, { status: 401 });
  const text = await req.text();
  if (text.length > 600_000) return json({ error: "Your list is too large to sync." }, { status: 413 });
  let body: { doc?: unknown };
  try { body = JSON.parse(text); } catch { return json({ error: "bad request" }, { status: 400 }); }
  const incoming = cleanDoc(body.doc);
  if (!incoming) return json({ error: "bad request" }, { status: 400 });
  if ((await overQuota(q, `lists:${a.sub}`, 1, 3000)) || (await overQuota(q, `lists:ip:${await ipHash(req)}`, 1, 20000)))
    return json({ error: "Too many syncs today. Your lists are still saved on this device.", code: "quota" }, { status: 429 });
  const current = await stored(q, a.sub);
  const merged = mergeDocs(current, incoming);
  // storage nearly full: keep syncing people who already have a copy, but don't start new copies
  if (await extrasPaused(q) && !Object.keys(current.list).length && !current.taste) return json({ ok: true, doc: merged, paused: true });
  await q(`INSERT INTO lists (sub, data, updated) VALUES ($1, $2::jsonb, now()) ON CONFLICT (sub) DO UPDATE SET data = EXCLUDED.data, updated = now()`, [a.sub, JSON.stringify(merged)]);
  return json({ ok: true, doc: merged });
}

/** Deletes the account's synced copy. The lists on each device stay where they are. */
export async function DELETE(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { status: 503 });
  const a = await sessionAccount(q, req);
  if (!a) return json({ error: "Sign in with Google first.", code: "signin" }, { status: 401 });
  await q(`DELETE FROM lists WHERE sub = $1`, [a.sub]);
  return json({ ok: true });
}
