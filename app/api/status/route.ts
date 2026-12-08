import { db, dbEnabled, json } from "@/lib/server/db";

export const dynamic = "force-dynamic";

/** Tells the app whether the backend (usage stats, audience reviews) is switched on. */
export async function GET() {
  if (!dbEnabled()) return json({ enabled: false }, { cache: "public, s-maxage=60" });
  try {
    await db();
    return json({ enabled: true }, { cache: "public, s-maxage=60" });
  } catch {
    return json({ enabled: false, error: "Database not reachable" }, { cache: "public, s-maxage=15" });
  }
}
