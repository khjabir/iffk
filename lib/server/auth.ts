import "server-only";
import { createLocalJWKSet, createRemoteJWKSet, jwtVerify, type JSONWebKeySet } from "jose";
import { sha256, validDevice, type Q } from "./db";

/**
 * Optional Google sign-in for reviewers. Turned on by setting GOOGLE_CLIENT_ID in Vercel.
 * When on, every public review belongs to a verified Google account instead of a device:
 * one account, one reviewer name, one review per film, whichever phone it is posted from.
 */
export const googleClientId = () => (process.env.GOOGLE_CLIENT_ID ?? "").trim();

let remote: ReturnType<typeof createRemoteJWKSet> | null = null;
function keys() {
  // local testing only: verify tokens signed with a test key instead of Google's
  if (process.env.LOCAL_DB === "1" && process.env.GOOGLE_TEST_JWKS) return createLocalJWKSet(JSON.parse(process.env.GOOGLE_TEST_JWKS) as JSONWebKeySet);
  return (remote ??= createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs")));
}

/** Checks the ID token from the Sign in with Google button: Google's signature, issued for this app, not expired, verified email. */
export async function verifyGoogle(credential: string) {
  const { payload } = await jwtVerify(credential, keys(), { issuer: ["https://accounts.google.com", "accounts.google.com"], audience: googleClientId() });
  if (typeof payload.sub !== "string" || !payload.sub) throw new Error("no account id");
  if (payload.email_verified === false) throw new Error("email not verified");
  return { sub: payload.sub, email: typeof payload.email === "string" ? payload.email : null, name: typeof payload.name === "string" ? payload.name : null };
}

export const COOKIE = "iffk_s";
const MAX_AGE = 180 * 24 * 3600;

export function readCookie(req: Request, name = COOKIE) {
  const m = (req.headers.get("cookie") ?? "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}
export const setSessionCookie = (token: string) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE}`;
export const clearSessionCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

export async function newSession(q: Q, sub: string, device: string | null) {
  const token = `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, "");
  await q(`INSERT INTO sessions (token_hash, sub, device) VALUES ($1, $2, $3)`, [await sha256(token), sub, device]);
  return token;
}

/** The signed-in Google account for this request, if any. */
export async function sessionAccount(q: Q, req: Request): Promise<{ sub: string; email: string | null; name: string | null } | null> {
  const token = readCookie(req);
  if (!token) return null;
  const [s] = await q(`SELECT s.sub, a.email, a.name, s.last_used < now() - interval '1 day' AS stale FROM sessions s JOIN accounts a ON a.sub = s.sub
    WHERE s.token_hash = $1 AND s.created > now() - interval '180 days'`, [await sha256(token)]);
  if (!s) return null;
  if (s.stale) await q(`UPDATE sessions SET last_used = now() WHERE token_hash = $1`, [await sha256(token)]);
  return { sub: String(s.sub), email: (s.email as string) ?? null, name: (s.name as string) ?? null };
}

/**
 * Who is writing: with Google sign-in on, the signed-in account ("g:<id>"); otherwise the device id.
 * `unverified`: the person chose to post without signing in, so the device id is used (the review shows as
 * Unverified). It's only ever passed for review posts and deletes, and only when the app asked for it, so an
 * expired sign-in still gets "please sign in" rather than quietly posting as unverified.
 * Returns an error to send back when the request isn't allowed to write reviews.
 */
export async function author(q: Q, req: Request, device: unknown, unverified = false): Promise<{ who: string; verified: boolean } | { error: string; code: string; status: number }> {
  if (googleClientId()) {
    const a = await sessionAccount(q, req);
    if (a) return { who: `g:${a.sub}`, verified: true };
    if (!unverified) return { error: "Sign in with Google to post reviews.", code: "signin", status: 401 };
  }
  if (!validDevice(device)) return { error: "Unknown device.", code: "device", status: 400 };
  return { who: device, verified: false };
}

const MOBILE_UA = /Android|iPhone|iPod|iPad|Mobile|Windows Phone|Opera Mini|IEMobile/i;
/**
 * Server half of the phone-only rule. Chromium browsers say outright whether they're mobile; Safari on iPad
 * presents itself as a Mac, so a Safari "Mac" is let through here and checked on the device instead.
 */
export function fromPhone(req: Request) {
  const ua = req.headers.get("user-agent") ?? "";
  const ch = req.headers.get("sec-ch-ua-mobile");
  if (ch) return ch === "?1";
  return MOBILE_UA.test(ua) || (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua));
}
