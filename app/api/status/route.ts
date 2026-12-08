import { db, dbEnabled, json } from "@/lib/server/db";
import { googleClientId } from "@/lib/server/auth";
import { gateActive } from "@/lib/server/guard";

export const dynamic = "force-dynamic";

/** Tells the app whether the backend (usage stats, audience reviews) is switched on, and the Google client ID if reviewers sign in with Google. */
export async function GET() {
  if (!dbEnabled()) return json({ enabled: false }, { cache: "public, s-maxage=60" });
  try {
    await db();
    return json({ enabled: true, google: googleClientId() || null, gate: gateActive() }, { cache: "public, s-maxage=60" });
  } catch {
    return json({ enabled: false, error: "Database not reachable" }, { cache: "public, s-maxage=15" });
  }
}
