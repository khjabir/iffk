import { db, ipHash, json, validDevice } from "@/lib/server/db";
import { validStars } from "@/lib/stars";
import { BY_SLUG } from "@/lib/server/films";
import { extrasPaused, overQuota } from "@/lib/server/guard";

export const dynamic = "force-dynamic";

const PICKS = new Set(["must", "maybe", "seen", "skip"]);

/**
 * One-time catch-up for lists saved on a phone before the backend existed:
 * { d, picks: [[slug, pick, stars | null, addedMs]], taste?: string }.
 * It only fills in what the server doesn't know yet (never overwrites newer data) and writes no usage events,
 * so daily charts and "added today" counts aren't distorted; it updates current-state numbers such as
 * "on shortlists now", audience ratings in insights, and taste profiles.
 */
export async function POST(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false });
  let b: { d?: unknown; picks?: unknown; taste?: unknown };
  try { b = JSON.parse(await req.text()); } catch { return json({ error: "bad json" }, { status: 400 }); }
  if (!validDevice(b.d) || !Array.isArray(b.picks)) return json({ error: "bad request" }, { status: 400 });
  const device = b.d;
  const ip = await ipHash(req);
  if (await extrasPaused(q)) return json({ ok: true, added: 0, paused: true });
  if ((await overQuota(q, `sync:ip:${ip}`, 1, 300)) || (await overQuota(q, `sync:d:${device}`, 1, 3))) return json({ error: "Too many syncs today." }, { status: 429 });

  const rows: [string, string, number | null, Date][] = [];
  const seen = new Set<string>();
  for (const raw of b.picks.slice(0, 600)) {
    if (!Array.isArray(raw)) continue;
    const [slug, pick, stars, added] = raw as unknown[];
    if (typeof slug !== "string" || !BY_SLUG[slug] || seen.has(slug) || typeof pick !== "string" || !PICKS.has(pick)) continue;
    seen.add(slug);
    const st = validStars(stars);
    const t = typeof added === "number" && added > Date.parse("2026-01-01") && added <= Date.now() ? new Date(added) : new Date();
    rows.push([slug, pick, pick === "seen" ? st : null, t]);
  }
  const first = rows.length ? new Date(Math.min(...rows.map((r) => r[3].getTime()))) : new Date();
  // remember when this phone really started using the app, so new-vs-returning stays correct
  await q(`INSERT INTO devices (id, first_seen) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET first_seen = LEAST(devices.first_seen, EXCLUDED.first_seen)`, [device, first]);

  let added = 0;
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    const params: unknown[] = [];
    const values = chunk.map((r, k) => { params.push(device, ...r); const o = k * 5; return `($${o + 1}, $${o + 2}, $${o + 3}, $${o + 4}, $${o + 5})`; });
    const res = await q(`INSERT INTO picks (device, slug, pick, stars, updated) VALUES ${values.join(",")} ON CONFLICT (device, slug) DO NOTHING RETURNING 1`, params);
    added += res.length;
  }
  if (typeof b.taste === "string" && b.taste.length < 6000) {
    try { JSON.parse(b.taste); await q(`INSERT INTO tastes (device, data) VALUES ($1, $2::jsonb) ON CONFLICT (device) DO NOTHING`, [device, b.taste]); } catch {}
  }
  return json({ ok: true, added });
}
