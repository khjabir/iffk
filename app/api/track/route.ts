import { db, json, saveTags } from "@/lib/server/db";
import { cleanTagList } from "@/lib/tags";
import { BY_SLUG } from "@/lib/server/films";

export const dynamic = "force-dynamic";

const TYPES = new Set(["view", "trailer", "pick", "rate", "search", "filter", "sort", "share", "offline", "install", "taste", "page", "tags"]);
const PICKS = new Set(["must", "maybe", "seen", "skip", "none"]);

/**
 * Batched, anonymous usage events: { d: deviceId, s: standalone, e: [[type, slug, val, num], ...] }.
 * The app sends at most one batch every ~15 seconds (and when it goes to the background), so a whole
 * festival stays far inside the free function and database limits.
 */
export async function POST(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false });
  let body: { d?: string; s?: boolean; e?: unknown[] };
  try { body = JSON.parse(await req.text()); } catch { return json({ error: "bad json" }, { status: 400 }); }
  const device = typeof body.d === "string" ? body.d.slice(0, 64) : "";
  if (!/^[\w-]{8,64}$/.test(device) || !Array.isArray(body.e)) return json({ error: "bad request" }, { status: 400 });

  const rows: [string, string | null, string | null, number | null][] = [];
  for (const raw of body.e.slice(0, 80)) {
    if (!Array.isArray(raw)) continue;
    const [type, slug, val, num] = raw as [unknown, unknown, unknown, unknown];
    if (typeof type !== "string" || !TYPES.has(type)) continue;
    const s = typeof slug === "string" && BY_SLUG[slug] ? slug : null;
    if (["view", "trailer", "pick", "rate", "tags"].includes(type) && !s) continue;
    let v = typeof val === "string" ? val.slice(0, type === "taste" ? 6000 : 200) : null;
    if (type === "tags") v = cleanTagList(v ?? "").join(","); // only suggested hashtags, never free text
    const n = typeof num === "number" && Number.isFinite(num) ? num : null;
    rows.push([type, s, v, n]);
  }
  await q(`INSERT INTO devices (id, standalone) VALUES ($1, $2)
           ON CONFLICT (id) DO UPDATE SET last_seen = now(), standalone = devices.standalone OR EXCLUDED.standalone`, [device, !!body.s]);
  if (!rows.length) return new Response(null, { status: 204 });

  const params: unknown[] = [];
  const values = rows.map((r, i) => {
    params.push(device, r[0], r[1], r[0] === "taste" ? null : r[2], r[3]);
    const b = i * 5;
    return `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5})`;
  });
  await q(`INSERT INTO events (device, type, slug, val, num) VALUES ${values.join(",")}`, params);

  // keep current state per device and film, for counts that don't double count changes of mind
  for (const [type, slug, val, num] of rows) {
    if (type === "pick" && slug && val && PICKS.has(val)) {
      if (val === "none") await q(`DELETE FROM picks WHERE device = $1 AND slug = $2`, [device, slug]);
      else await q(`INSERT INTO picks (device, slug, pick) VALUES ($1, $2, $3)
                    ON CONFLICT (device, slug) DO UPDATE SET pick = EXCLUDED.pick, updated = now()`, [device, slug, val]);
    } else if (type === "rate" && slug) {
      const stars = num && num >= 1 && num <= 5 ? Math.round(num) : null;
      await q(`INSERT INTO picks (device, slug, pick, stars) VALUES ($1, $2, 'seen', $3)
               ON CONFLICT (device, slug) DO UPDATE SET pick = 'seen', stars = EXCLUDED.stars, updated = now()`, [device, slug, stars]);
    } else if (type === "tags" && slug) {
      await saveTags(q, device, slug, val ? val.split(",") : [], num && num >= 1 && num <= 5 ? Math.round(num) : null);
    } else if (type === "taste" && val) {
      try {
        JSON.parse(val);
        await q(`INSERT INTO tastes (device, data) VALUES ($1, $2::jsonb)
                 ON CONFLICT (device) DO UPDATE SET data = EXCLUDED.data, updated = now()`, [device, val]);
      } catch {}
    }
  }
  return new Response(null, { status: 204 });
}
