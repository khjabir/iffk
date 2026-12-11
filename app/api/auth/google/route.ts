import { db, getReviewer, json, validDevice, canRename, renamesLeft } from "@/lib/server/db";
import { clearSessionCookie, googleClientId, newSession, readCookie, sessionAccount, setSessionCookie, verifyGoogle } from "@/lib/server/auth";
import { ipHash, sha256 } from "@/lib/server/db";
import { BANNED_MESSAGE, banned, overQuota } from "@/lib/server/guard";

/** How many different Google accounts may sign in on one phone (a shared family phone is fine; an account farm isn't). */
const ACCOUNTS_PER_PHONE = 3;
/** Sign-ins a day: per account (a Google token can be replayed for an hour) and per network (a venue shares one). */
const SIGNINS_PER_ACCOUNT_DAY = 20;
const SIGNINS_PER_NETWORK_DAY = 300;
/** Sessions kept per account: older ones (other browsers, long ago) are signed out. */
const SESSIONS_PER_ACCOUNT = 10;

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

  const net = await ipHash(req);
  if ((await overQuota(q, `signin:ip:${net}`, 1, SIGNINS_PER_NETWORK_DAY)) || (await overQuota(q, `signin:g:${g.sub}`, 1, SIGNINS_PER_ACCOUNT_DAY)))
    return json({ error: "Too many sign-ins today. Try again tomorrow.", code: "quota" }, { status: 429 });
  const device0 = validDevice(b.d) ? b.d : null;
  if (await banned(q, { author: `g:${g.sub}`, device: device0, ip: await ipHash(req) })) return json({ error: BANNED_MESSAGE, code: "banned" }, { status: 403 });
  if (device0) {
    const [c] = await q(`SELECT count(*)::int AS n, coalesce(bool_or(sub = $2), false) AS known FROM device_accounts WHERE device = $1`, [device0, g.sub]);
    if (!c.known && Number(c.n) >= ACCOUNTS_PER_PHONE)
      return json({ error: `${ACCOUNTS_PER_PHONE} Google accounts have already signed in on this phone. Use one of those accounts.`, code: "accounts" }, { status: 403 });
  }
  if (device0) await q(`INSERT INTO device_accounts (device, sub) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [device0, g.sub]);
  await q(`INSERT INTO accounts (sub, email, name) VALUES ($1, $2, $3)
           ON CONFLICT (sub) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name, last_login = now(), signed_out = NULL`, [g.sub, g.email, g.name]);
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
  await q(`DELETE FROM sessions WHERE sub = $1 AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE sub = $1 ORDER BY created DESC LIMIT ${SESSIONS_PER_ACCOUNT})`, [g.sub]);
  const reviewer = await getReviewer(q, who);
  return json({ ok: true, email: g.email, googleName: g.name, reviewer: { name: reviewer?.name ?? null, canRename: canRename(reviewer, true), renamesLeft: renamesLeft(reviewer, true) } },
    { headers: { "set-cookie": setSessionCookie(token) } });
}

/** Sign out on this phone. */
export async function DELETE(req: Request) {
  const q = await db().catch(() => null);
  const token = readCookie(req);
  if (q && token) {
    const [s] = await q(`DELETE FROM sessions WHERE token_hash = $1 RETURNING sub`, [await sha256(token)]);
    // signed out on their last phone or computer: noted for the insights page (signing in again clears it)
    if (s?.sub) await q(`UPDATE accounts SET signed_out = now() WHERE sub = $1 AND NOT EXISTS (SELECT 1 FROM sessions WHERE sub = $1)`, [s.sub]);
  }
  return json({ ok: true }, { headers: { "set-cookie": clearSessionCookie() } });
}
