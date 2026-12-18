import { checkAdmin } from "@/lib/server/admin";
import { db, json } from "@/lib/server/db";
import { clean, type Winners } from "@/lib/winners";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await checkAdmin(req))) return json({ error: "unauthorised" }, { status: 401 });
  const q = await db();
  if (!q) return json({ items: [], at: null });
  const [row] = await q(`SELECT value FROM settings WHERE key = 'winners'`);
  let doc: Winners = { items: [], at: null };
  try { if (row) doc = JSON.parse(String(row.value)); } catch {}
  return json(doc);
}

/** { items: Winner[] }: the whole list, as it should show on Home. */
export async function POST(req: Request) {
  if (!(await checkAdmin(req))) return json({ error: "unauthorised" }, { status: 401 });
  const q = await db();
  if (!q) return json({ error: "No database." }, { status: 503 });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: "Couldn’t read that." }, { status: 400 }); }
  const doc: Winners = { items: clean(b.items), at: new Date().toISOString() };
  await q(`INSERT INTO settings (key, value) VALUES ('winners', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(doc)]);
  return json(doc);
}
