import { db, getReviewer, json, validDevice } from "@/lib/server/db";

export const dynamic = "force-dynamic";

const clean = (s: unknown) => (typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, 40) : "");

/** Your reviewer name: { name, canRename } (name is null until your first review or until you set one). */
export async function GET(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false });
  const d = new URL(req.url).searchParams.get("d");
  if (!validDevice(d)) return json({ error: "bad request" }, { status: 400 });
  const r = await getReviewer(q, d);
  return json({ name: r?.name ?? null, canRename: !r || r.renamed < 1 });
}

/**
 * Set your reviewer name, or change it. The first name is free; after that it can be changed once,
 * and the new name replaces the old one on all your past reviews.
 */
export async function POST(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  const name = clean(b.name);
  if (!validDevice(b.d)) return json({ error: "bad request" }, { status: 400 });
  if (name.length < 2) return json({ error: "Use at least 2 characters." }, { status: 400 });
  if (/https?:\/\/|www\./i.test(name)) return json({ error: "Links aren’t allowed in names." }, { status: 400 });
  const cur = await getReviewer(q, b.d);
  if (!cur) {
    await q(`INSERT INTO reviewers (device, name) VALUES ($1, $2) ON CONFLICT (device) DO NOTHING`, [b.d, name]);
    return json({ ok: true, name, canRename: true });
  }
  if (cur.name === name) return json({ ok: true, name, canRename: cur.renamed < 1 });
  if (cur.renamed >= 1) return json({ error: "You’ve already changed your name once, so it can’t be changed again." }, { status: 409 });
  await q(`UPDATE reviewers SET name = $2, renamed = renamed + 1, updated = now() WHERE device = $1`, [b.d, name]);
  await q(`UPDATE reviews SET name = $2 WHERE device = $1`, [b.d, name]);
  return json({ ok: true, name, canRename: false });
}
