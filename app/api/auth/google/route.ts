import { db, getReviewer, json, validDevice } from "@/lib/server/db";
import { clearSessionCookie, googleClientId, newSession, readCookie, sessionAccount, setSessionCookie, verifyGoogle } from "@/lib/server/auth";
import { sha256 } from "@/lib/server/db";

export const dynamic = "force-dynamic";

/** Who is signed in (if Google sign-in is turned on). */
export async function GET(req: Request) {
  const q = await db().catch(() => null);
  if (!q || !googleClientId()) return json({ google: false });
  const a = await sessionAccount(q, req);
  return json({ google: true, signedIn: !!a, email: a?.email ?? null, googleName: a?.name ?? null });
}

/**
 * Sign in with the ID token from the Google button: { credential, d }.
 * Reviews this phone posted before signing in move to the account, so nothing is lost or duplicated.
 */
export async function POST(req: Request) {
  const q = await db().catch(() => null);
  if (!q || !googleClientId()) return json({ error: "Google sign-in isn’t turned on." }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  let g;
  try { g = await verifyGoogle(String(b.credential ?? "")); }
  catch { return json({ error: "Couldn’t verify that Google sign-in. Try again." }, { status: 401 }); }

  await q(`INSERT INTO accounts (sub, email, name) VALUES ($1, $2, $3)
           ON CONFLICT (sub) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name, last_login = now()`, [g.sub, g.email, g.name]);
  const who = `g:${g.sub}`;
  const device = validDevice(b.d) ? b.d : null;
  if (device) {
    // carry this phone's reviewer name and reviews over to the account (the account's own reviews win on conflicts)
    await getReviewer(q, device);
    await q(`INSERT INTO reviewers (device, name, renamed) SELECT $1, name, renamed FROM reviewers WHERE device = $2 ON CONFLICT (device) DO NOTHING`, [who, device]);
    await q(`UPDATE reviews SET author = $1 WHERE author = $2 AND slug NOT IN (SELECT slug FROM reviews WHERE author = $1)`, [who, device]);
    const r = await getReviewer(q, who);
    if (r) await q(`UPDATE reviews SET name = $2 WHERE author = $1`, [who, r.name]);
  }
  const token = await newSession(q, g.sub, device);
  const reviewer = await getReviewer(q, who);
  return json({ ok: true, email: g.email, googleName: g.name, reviewer: { name: reviewer?.name ?? null, canRename: !reviewer || reviewer.renamed < 1 } },
    { headers: { "set-cookie": setSessionCookie(token) } });
}

/** Sign out on this phone. */
export async function DELETE(req: Request) {
  const q = await db().catch(() => null);
  const token = readCookie(req);
  if (q && token) await q(`DELETE FROM sessions WHERE token_hash = $1`, [await sha256(token)]);
  return json({ ok: true }, { headers: { "set-cookie": clearSessionCookie() } });
}
