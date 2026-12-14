import { author } from "@/lib/server/auth";
import { db, json, RID_SQL } from "@/lib/server/db";
import { banned, overQuota } from "@/lib/server/guard";

export const dynamic = "force-dynamic";

/**
 * Profile photos for signed-in reviewers.
 * - The phone crops and compresses the photo to a 192 px square (WebP, or JPEG where WebP can't be made), so each is
 *   a few KB: a thousand reviewers is ~10 MB of the database.
 * - GET ?id=<reviewer id>&v=<version> serves it. The version changes with every new photo, so the reply is cached at
 *   the CDN and in browsers for a year: the database sees each photo about once.
 */
const MAX_BYTES = 48 * 1024;
const RID = /^[0-9a-f]{12}$/;
const VER = /^[0-9a-f]{8}$/;

const kind = (b: Buffer) =>
  b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP" ? "image/webp"
  : b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? "image/jpeg"
  : null;

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const id = p.get("id") ?? "", v = p.get("v") ?? "";
  if (!RID.test(id) || !VER.test(v) || [...p.keys()].some((k) => k !== "id" && k !== "v")) return json({ error: "bad request" }, { status: 400, cache: "public, s-maxage=3600" });
  const q = await db().catch(() => null);
  if (!q) return json({ error: "unavailable" }, { status: 503 });
  const [r] = await q(`SELECT img FROM avatars WHERE v = $2 AND ${RID_SQL("author")} = $1`, [id, v]);
  if (!r) return json({ error: "not found" }, { status: 404, cache: "public, s-maxage=300" });
  const img = Buffer.from(r.img as Uint8Array);
  return new Response(new Uint8Array(img), { headers: { "content-type": kind(img) ?? "application/octet-stream", "cache-control": "public, max-age=31536000, immutable" } });
}

/** Upload your photo: { d, img: base64 }. Signed-in reviewers only; at most 10 changes a day. */
export async function POST(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  const w = await author(q, req, b.d);
  if ("error" in w) return json({ error: w.error, code: w.code }, { status: w.status });
  if (!w.verified) return json({ error: "Sign in with Google to add a photo." }, { status: 401 });
  if (await banned(q, { author: w.who })) return json({ error: "You can’t add a photo." }, { status: 403 });
  let img: Buffer;
  try { img = Buffer.from(String(b.img ?? ""), "base64"); } catch { return json({ error: "Couldn’t read the photo." }, { status: 400 }); }
  if (!img.length || img.length > MAX_BYTES || !kind(img)) return json({ error: "That photo couldn’t be used. Try another one." }, { status: 400 });
  if (await overQuota(q, `avatar:${w.who}`, 1, 10)) return json({ error: "You’ve changed your photo a lot today. Try again tomorrow." }, { status: 429 });
  const v = (await crypto.subtle.digest("SHA-256", new Uint8Array(img))).slice(0, 4);
  const ver = [...new Uint8Array(v)].map((x) => x.toString(16).padStart(2, "0")).join("");
  await q(`INSERT INTO avatars (author, img, v) VALUES ($1, $2, $3) ON CONFLICT (author) DO UPDATE SET img = EXCLUDED.img, v = EXCLUDED.v, updated = now()`, [w.who, img, ver]);
  const [r] = await q(`SELECT ${RID_SQL("$1::text")} AS rid`, [w.who]);
  return json({ ok: true, rid: r.rid, v: ver });
}

/** Remove your photo. */
export async function DELETE(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  const w = await author(q, req, b.d);
  if ("error" in w) return json({ error: w.error, code: w.code }, { status: w.status });
  await q(`DELETE FROM avatars WHERE author = $1`, [w.who]);
  return json({ ok: true });
}
