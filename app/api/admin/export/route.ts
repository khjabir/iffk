import { checkAdmin } from "@/lib/server/admin";
import { db, json } from "@/lib/server/db";

export const dynamic = "force-dynamic";

const TABLES: Record<string, string> = {
  events: `SELECT ts, device, type, slug, val, num FROM events ORDER BY ts LIMIT 500000`,
  picks: `SELECT device, slug, pick, stars, updated FROM picks ORDER BY updated`,
  reviews: `SELECT id, ts, updated, device, author, slug, name, stars, body, status, reports FROM reviews ORDER BY ts`,
  tastes: `SELECT device, data::text AS data, updated FROM tastes ORDER BY updated`,
  devices: `SELECT id, first_seen, last_seen, standalone FROM devices ORDER BY first_seen`,
  reviewers: `SELECT device, name, renamed, created, updated FROM reviewers ORDER BY created`,
  tags: `SELECT device, slug, tags, stars, updated FROM film_tags ORDER BY updated`,
  accounts: `SELECT sub, email, name, created, last_login FROM accounts ORDER BY created`,
};

const cell = (v: unknown) => {
  if (v == null) return "";
  const s = v instanceof Date ? v.toISOString() : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV export of any table, for analysis in a spreadsheet or for next year. */
export async function GET(req: Request) {
  if (!(await checkAdmin(req))) return json({ error: "unauthorised" }, { status: 401 });
  const what = new URL(req.url).searchParams.get("what") || "";
  if (!TABLES[what]) return json({ error: "unknown table" }, { status: 400 });
  const rows = await (await db())!(TABLES[what]);
  const cols = rows.length ? Object.keys(rows[0]) : [];
  const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n");
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="iffk-${what}-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" } });
}
