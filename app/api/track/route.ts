import { db, ipHash, json, platformOf, saveTags } from "@/lib/server/db";
import { validStars } from "@/lib/stars";
import { eventsPaused, overQuota } from "@/lib/server/guard";
import { cleanTagList } from "@/lib/tags";
import { BY_SLUG } from "@/lib/server/films";

export const dynamic = "force-dynamic";

const TYPES = new Set(["view", "trailer", "pick", "rate", "search", "filter", "sort", "share", "offline", "install", "taste", "page", "tags", "plan", "arrive", "missed", "reserve", "optout", "optin", "trust", "untrust", "rshare", "shareopen", "net", "recap", "homecard", "invite", "watched", "note", "export"]);
const PICKS = new Set(["must", "maybe", "seen", "skip", "none"]);

/** Daily limits. A real phone sends a few hundred events on a busy festival day; a whole venue shares one network. */
const PER_PHONE = 1500;
const PER_NETWORK = 40000;
const NEW_PHONES_PER_NETWORK = 1500;

/**
 * Batched usage events (see the privacy policy at /privacy/): { d: deviceId, s: standalone, e: [[type, slug, val, num], ...] }.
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
    if (["view", "trailer", "pick", "rate", "tags", "plan", "missed", "reserve", "watched"].includes(type) && !s) continue;
    let v = typeof val === "string" ? val.slice(0, type === "taste" ? 6000 : 200) : null;
    if (type === "tags") v = cleanTagList(v ?? "").join(","); // only suggested hashtags, never free text
    const n = typeof num === "number" && Number.isFinite(num) ? num : null;
    rows.push([type, s, v, n]);
  }
  // flood protection: over-quota batches and anything once storage runs low are dropped quietly
  // (the app doesn't retry them), so a script can't fill the database and stop reviews from saving
  const ip = await ipHash(req);
  if (await eventsPaused(q)) return new Response(null, { status: 204 });
  if ((await overQuota(q, `ev:d:${device}`, rows.length, PER_PHONE)) || (await overQuota(q, `ev:ip:${ip}`, rows.length, PER_NETWORK)))
    return new Response(null, { status: 204 });
  const { platform, browser } = platformOf(req.headers.get("user-agent") ?? "");
  // where they came from: the first "arrive" event's source (utm_source, the referring site, or direct)
  const arrive = rows.find((r) => r[0] === "arrive")?.[2];
  const source = arrive ? arrive.split("|")[0].slice(0, 60) || null : null;
  const [dev] = await q(`INSERT INTO devices (id, standalone, platform, browser, source) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (id) DO UPDATE SET last_seen = now(), standalone = devices.standalone OR EXCLUDED.standalone,
             platform = EXCLUDED.platform, browser = EXCLUDED.browser, source = coalesce(devices.source, EXCLUDED.source)
           RETURNING (xmax = 0) AS created`, [device, !!body.s, platform, browser, source]);
  if (dev?.created && (await overQuota(q, `newdev:ip:${ip}`, 1, NEW_PHONES_PER_NETWORK))) {
    await q(`DELETE FROM devices WHERE id = $1`, [device]);
    return new Response(null, { status: 204 });
  }
  if (!rows.length) return new Response(null, { status: 204 });
  if (Math.random() < 0.01) await q(`DELETE FROM quotas WHERE day < current_date - 7`); // old counters aren't needed

  const params: unknown[] = [];
  const values = rows.map((r, i) => {
    params.push(device, r[0], r[1], r[0] === "taste" ? null : r[2], r[3]);
    const b = i * 5;
    return `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5})`;
  });
  await q(`INSERT INTO events (device, type, slug, val, num) VALUES ${values.join(",")}`, params);

  // "Share usage data" switched off or on in Profile: remembered on the device, for the insights page
  const choice = rows.findLast((r) => r[0] === "optout" || r[0] === "optin")?.[0];
  if (choice) await q(`UPDATE devices SET sharing_off = ${choice === "optout" ? "now()" : "NULL"} WHERE id = $1`, [device]);

  // keep current state per device and film, for counts that don't double count changes of mind
  for (const [type, slug, val, num] of rows) {
    if (type === "pick" && slug && val && PICKS.has(val)) {
      if (val === "none") await q(`DELETE FROM picks WHERE device = $1 AND slug = $2`, [device, slug]);
      else await q(`INSERT INTO picks (device, slug, pick) VALUES ($1, $2, $3)
                    ON CONFLICT (device, slug) DO UPDATE SET pick = EXCLUDED.pick, updated = now()`, [device, slug, val]);
    } else if (type === "rate" && slug) {
      const stars = validStars(num);
      await q(`INSERT INTO picks (device, slug, pick, stars) VALUES ($1, $2, 'seen', $3)
               ON CONFLICT (device, slug) DO UPDATE SET pick = 'seen', stars = EXCLUDED.stars, updated = now()`, [device, slug, stars]);
    } else if (type === "tags" && slug) {
      await saveTags(q, device, slug, val ? val.split(",") : [], validStars(num));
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
