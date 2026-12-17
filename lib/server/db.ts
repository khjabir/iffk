import "server-only";

/**
 * Tiny database layer.
 * - On Vercel: Neon Postgres via the Marketplace integration, which injects DATABASE_URL automatically.
 * - Locally: set LOCAL_DB=1 to use an embedded Postgres (PGlite) stored in ./.localdb, for testing.
 * - Neither: every backend feature reports "not enabled" and the app works as a static guide.
 * Tables are created on first use; there is no migration step to run.
 */
type Row = Record<string, unknown>;
export type Q = (text: string, params?: unknown[]) => Promise<Row[]>;

let qPromise: Promise<Q | null> | null = null;
let schemaReady: Promise<void> | null = null;

/** Finds the connection string, including when Vercel was given a custom prefix (e.g. STORAGE_DATABASE_URL). */
function findUrl() {
  for (const k of ["DATABASE_URL", "POSTGRES_URL", "DATABASE_URL_UNPOOLED", "POSTGRES_URL_NON_POOLING"]) if (process.env[k]) return process.env[k]!;
  for (const [k, v] of Object.entries(process.env)) if (/(DATABASE_URL|POSTGRES_URL)$/.test(k) && /^postgres(ql)?:\/\//.test(v ?? "")) return v!;
  return "";
}
const URL = findUrl();

/** Names (never values) of database-looking variables this deployment can see, for the setup screen. */
export const dbVarNames = () => Object.keys(process.env).filter((k) => /(DATABASE_URL|POSTGRES_URL|PGHOST|NEON)/.test(k)).sort();

export const dbEnabled = () => !!URL || process.env.LOCAL_DB === "1";

async function connect(): Promise<Q | null> {
  if (URL) {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(URL);
    return async (text, params = []) => (await sql.query(text, params)) as Row[];
  }
  if (process.env.LOCAL_DB === "1") {
    const mod = "@electric-sql/pglite"; // dev-only dependency, never bundled for Vercel
    const { PGlite } = await import(/* webpackIgnore: true */ mod);
    const g = globalThis as unknown as { __pglite?: InstanceType<typeof PGlite> };
    g.__pglite ??= new PGlite("./.localdb");
    const db = g.__pglite;
    return async (text, params = []) => (await db.query(text, params)).rows as Row[];
  }
  return null;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS devices (id text PRIMARY KEY, first_seen timestamptz NOT NULL DEFAULT now(), last_seen timestamptz NOT NULL DEFAULT now(), standalone boolean DEFAULT false)`,
  `CREATE TABLE IF NOT EXISTS events (id bigserial PRIMARY KEY, ts timestamptz NOT NULL DEFAULT now(), device text NOT NULL, type text NOT NULL, slug text, val text, num real)`,
  `CREATE INDEX IF NOT EXISTS events_type_ts ON events (type, ts)`,
  `CREATE INDEX IF NOT EXISTS events_slug ON events (slug)`,
  `CREATE TABLE IF NOT EXISTS picks (device text NOT NULL, slug text NOT NULL, pick text, stars smallint, updated timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (device, slug))`,
  `CREATE INDEX IF NOT EXISTS picks_slug ON picks (slug)`,
  `CREATE TABLE IF NOT EXISTS tastes (device text PRIMARY KEY, data jsonb NOT NULL, updated timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS reviews (id bigserial PRIMARY KEY, ts timestamptz NOT NULL DEFAULT now(), updated timestamptz NOT NULL DEFAULT now(), device text NOT NULL, slug text NOT NULL, name text NOT NULL, stars smallint NOT NULL, body text NOT NULL, status text NOT NULL DEFAULT 'visible', reports int NOT NULL DEFAULT 0, ip_hash text, author text)`,
  // author = who wrote it: the Google account ("g:<id>") when sign-in is on, otherwise the device. One review per author per film.
  `ALTER TABLE reviews ADD COLUMN IF NOT EXISTS author text`,
  `UPDATE reviews SET author = device WHERE author IS NULL`,
  `ALTER TABLE reviews DROP CONSTRAINT IF EXISTS reviews_device_slug_key`,
  `CREATE UNIQUE INDEX IF NOT EXISTS reviews_author_slug ON reviews (author, slug)`,
  `CREATE INDEX IF NOT EXISTS reviews_slug ON reviews (slug, status)`,
  `CREATE TABLE IF NOT EXISTS review_reports (review_id bigint NOT NULL, device text NOT NULL, ts timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (review_id, device))`,
  `CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value text NOT NULL)`,
  // Google accounts that signed in, and their sessions (only the hash of the session token is stored)
  `CREATE TABLE IF NOT EXISTS accounts (sub text PRIMARY KEY, email text, name text, created timestamptz NOT NULL DEFAULT now(), last_login timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS sessions (token_hash text PRIMARY KEY, sub text NOT NULL, device text, created timestamptz NOT NULL DEFAULT now(), last_used timestamptz NOT NULL DEFAULT now())`,
  // one reviewer name per author (column "device" holds the author key: a device id, or "g:<id>" for a Google account); renamed counts how many times it was changed (see MAX_RENAMES)
  `CREATE TABLE IF NOT EXISTS reviewers (device text PRIMARY KEY, name text NOT NULL, renamed smallint NOT NULL DEFAULT 0, created timestamptz NOT NULL DEFAULT now(), updated timestamptz NOT NULL DEFAULT now())`,
  // current hashtags per person per film (from private notes via usage stats, and from public reviews)
  `CREATE TABLE IF NOT EXISTS film_tags (device text NOT NULL, slug text NOT NULL, tags text NOT NULL, stars smallint, updated timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (device, slug))`,
  `CREATE INDEX IF NOT EXISTS film_tags_slug ON film_tags (slug)`,
  // safety: reporter's network on reports, bans, daily quotas
  `ALTER TABLE review_reports ADD COLUMN IF NOT EXISTS ip_hash text`,
  `CREATE TABLE IF NOT EXISTS bans (kind text NOT NULL, value text NOT NULL, reason text, created timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (kind, value))`,
  `CREATE TABLE IF NOT EXISTS quotas (key text NOT NULL, day date NOT NULL DEFAULT current_date, n int NOT NULL DEFAULT 0, PRIMARY KEY (key, day))`,
  `CREATE INDEX IF NOT EXISTS reviews_device ON reviews (device)`,
  `CREATE INDEX IF NOT EXISTS sessions_device ON sessions (device)`,
  // every Google account that has signed in on each phone (kept after sign-out, so accounts can't be cycled)
  // one edit per review, earlier versions kept; deletes are soft (deleted_at set, row kept)
  `ALTER TABLE reviews ADD COLUMN IF NOT EXISTS edits smallint NOT NULL DEFAULT 0`,
  `ALTER TABLE reviews ADD COLUMN IF NOT EXISTS edited_at timestamptz`,
  `ALTER TABLE reviews ADD COLUMN IF NOT EXISTS deleted_at timestamptz`,
  `ALTER TABLE reviews ADD COLUMN IF NOT EXISTS deleted_by text`,
  `CREATE TABLE IF NOT EXISTS review_versions (id bigserial PRIMARY KEY, review_id bigint NOT NULL, version smallint NOT NULL, name text, stars smallint, body text, status text, written timestamptz, replaced timestamptz NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS review_versions_review ON review_versions (review_id)`,
  `CREATE TABLE IF NOT EXISTS device_accounts (device text NOT NULL, sub text NOT NULL, first timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (device, sub))`,
  // personal lists synced to a Google account (shortlists, ratings, notes, screenings, taste), one row per account
  `CREATE TABLE IF NOT EXISTS lists (sub text PRIMARY KEY, data jsonb NOT NULL, updated timestamptz NOT NULL DEFAULT now())`,
  // quarter-star ratings (0.25 to 5): whole-number columns become real numbers; existing ratings keep their values
  `ALTER TABLE picks ALTER COLUMN stars TYPE real`,
  `ALTER TABLE reviews ALTER COLUMN stars TYPE real`,
  `ALTER TABLE review_versions ALTER COLUMN stars TYPE real`,
  `ALTER TABLE film_tags ALTER COLUMN stars TYPE real`,
  // feedback from the profile page: ideas, problems and thank-yous; only the organisers see it (insights)
  `CREATE TABLE IF NOT EXISTS feedback (id bigserial PRIMARY KEY, ts timestamptz NOT NULL DEFAULT now(), kind text NOT NULL, body text NOT NULL DEFAULT '',
     contact text, device text, author text, ip_hash text, ua text, status text NOT NULL DEFAULT 'new')`,
  `CREATE INDEX IF NOT EXISTS feedback_ts ON feedback (ts DESC)`,
  // what kind of phone or computer, and where the person first came from (a link's utm_source, or the referring site)
  `ALTER TABLE devices ADD COLUMN IF NOT EXISTS platform text`,
  `ALTER TABLE devices ADD COLUMN IF NOT EXISTS browser text`,
  `ALTER TABLE devices ADD COLUMN IF NOT EXISTS source text`,
  `CREATE INDEX IF NOT EXISTS events_device ON events (device, ts)`,
  // when a person signed out everywhere, and when a device turned "Share usage data" off (null = on)
  `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS signed_out timestamptz`,
  `ALTER TABLE devices ADD COLUMN IF NOT EXISTS sharing_off timestamptz`,
  // a random secret for public reviewer ids (see RID_SQL), made once; ids can't be turned back into accounts
  `INSERT INTO settings (key, value) VALUES ('rid_salt', md5(random()::text || clock_timestamp()::text)) ON CONFLICT (key) DO NOTHING`,
  // likes on reviews: one per phone or account; the count is kept on the review so listing reviews stays one query
  `CREATE TABLE IF NOT EXISTS review_likes (review bigint NOT NULL, liker text NOT NULL, ts timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (review, liker))`,
  `ALTER TABLE reviews ADD COLUMN IF NOT EXISTS likes int NOT NULL DEFAULT 0`,
  // profile photos of signed-in reviewers: one small image each (a few KB, compressed on the phone), served through the CDN
  // the organisers' reply to a feedback message, shown to the sender in the app (under the heart); seen = when they opened it
  `ALTER TABLE feedback ADD COLUMN IF NOT EXISTS reply text`,
  `ALTER TABLE feedback ADD COLUMN IF NOT EXISTS reply_at timestamptz`,
  `ALTER TABLE feedback ADD COLUMN IF NOT EXISTS reply_seen timestamptz`,
  `CREATE INDEX IF NOT EXISTS feedback_device ON feedback (device) WHERE reply IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS feedback_author ON feedback (author) WHERE reply IS NOT NULL`,
  // the conversation after the first reply: more from the team, and the sender's answers (who = 'team' | 'user');
  // thread_at = when the sender last wrote, so their answer brings the message back to the top for the team
  `CREATE TABLE IF NOT EXISTS feedback_thread (id bigserial PRIMARY KEY, fid bigint NOT NULL, ts timestamptz NOT NULL DEFAULT now(), who text NOT NULL, body text NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS feedback_thread_fid ON feedback_thread (fid, ts)`,
  `ALTER TABLE feedback ADD COLUMN IF NOT EXISTS thread_at timestamptz`,
  `CREATE TABLE IF NOT EXISTS avatars (author text PRIMARY KEY, img bytea NOT NULL, v text NOT NULL, updated timestamptz NOT NULL DEFAULT now())`,
];

/** SQL for a verified reviewer's public id (12 hex characters) from reviews.author; null for unverified reviews. */
export const RID_SQL = (col = "author") =>
  `CASE WHEN ${col} LIKE 'g:%' THEN left(md5('rv|' || ${col} || (SELECT value FROM settings WHERE key = 'rid_salt')), 12) END`;
/** Bump when SCHEMA changes: setup then runs once on the next cold start instead of on every one. */
const SCHEMA_VERSION = "19";

export async function db(): Promise<Q | null> {
  if (!dbEnabled()) return null;
  qPromise ??= connect();
  const q = await qPromise;
  if (!q) return null;
  schemaReady ??= (async () => {
    // one cheap query on a cold start; the full setup only runs when the schema version changed
    const current = await q(`SELECT value FROM settings WHERE key = 'schema_version'`).then((r) => r[0]?.value, () => null);
    if (current === SCHEMA_VERSION) return;
    for (const s of SCHEMA) await q(s);
    await q(`INSERT INTO settings (key, value) VALUES ('schema_version', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [SCHEMA_VERSION]);
  })().catch((e) => { schemaReady = null; throw e; });
  await schemaReady;
  return q;
}

export async function sha256(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Salted hash of the caller's IP, only for rate limiting; the raw IP is never stored. */
export async function ipHash(req: Request) {
  // Vercel sets x-real-ip itself, so it can't be spoofed by the caller there
  const ip = req.headers.get("x-real-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local";
  return (await sha256(`${netOf(ip)}|${URL.slice(-24)}|iffk`)).slice(0, 24);
}

/**
 * The network a caller is on, for rate limits. IPv4: the address. IPv6: its /64 block, the part one home or phone
 * connection owns (a single connection can use billions of addresses inside it, so counting whole addresses
 * would let one person dodge every per-network limit).
 */
export function netOf(ip: string) {
  if (!ip.includes(":")) return ip;
  const [head, tail = ""] = ip.toLowerCase().split("%")[0].split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const full = ip.includes("::") ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  return full.slice(0, 4).map((x) => (x || "0").replace(/^0+(?=.)/, "")).join(":") + "::/64";
}

export const json = (data: unknown, init: ResponseInit & { cache?: string } = {}) =>
  new Response(JSON.stringify(data), {
    status: init.status ?? 200,
    headers: { "content-type": "application/json", "cache-control": init.cache ?? "no-store", ...(init.headers as Record<string, string> | undefined) },
  });

export const disabled = () => json({ enabled: false }, { status: 200 });

export const validDevice = (d: unknown): d is string => typeof d === "string" && /^[\w-]{8,64}$/.test(d);

/** The author's reviewer row. Authors who posted reviews before reviewer names existed get one from their latest review. */
export async function getReviewer(q: Q, who: string): Promise<{ name: string; renamed: number; updated: number } | null> {
  let [r] = await q(`SELECT name, renamed, updated FROM reviewers WHERE device = $1`, [who]);
  if (!r) {
    await q(`INSERT INTO reviewers (device, name) SELECT author, name FROM reviews WHERE author = $1 ORDER BY updated DESC LIMIT 1 ON CONFLICT (device) DO NOTHING`, [who]);
    [r] = await q(`SELECT name, renamed, updated FROM reviewers WHERE device = $1`, [who]);
  }
  return r ? { name: String(r.name), renamed: Number(r.renamed), updated: Date.parse(String(r.updated)) || 0 } : null;
}

/** Remember which known hashtags a person used for a film (an empty list clears them). */
export async function saveTags(q: Q, device: string, slug: string, tags: string[], stars: number | null) {
  if (!tags.length) await q(`DELETE FROM film_tags WHERE device = $1 AND slug = $2`, [device, slug]);
  else await q(`INSERT INTO film_tags (device, slug, tags, stars) VALUES ($1, $2, $3, $4)
                ON CONFLICT (device, slug) DO UPDATE SET tags = EXCLUDED.tags, stars = EXCLUDED.stars, updated = now()`, [device, slug, tags.join(","), stars]);
}

/**
 * Name changes allowed after the first name: twice for Google-signed-in people (one real account each),
 * once for people without an account, so nobody can keep hopping between names.
 */
export const MAX_RENAMES = { signedIn: 2, device: 1 };
export const renamesLeft = (r: { renamed: number } | null, verified: boolean) =>
  Math.max(0, (verified ? MAX_RENAMES.signedIn : MAX_RENAMES.device) - (r?.renamed ?? 0));
export function canRename(r: { renamed: number; updated: number } | null, verified: boolean) {
  return !r || renamesLeft(r, verified) > 0;
}

/** "Android" / "iPhone" / "Windows"… and "Chrome" / "Safari" / "Instagram"… from a user agent, for the insights page. */
export function platformOf(ua: string): { platform: string; browser: string } {
  const platform = /iPad/.test(ua) ? "iPad" : /iPhone|iPod/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows"
    : /Macintosh|Mac OS X/.test(ua) ? "Mac" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "Other";
  const browser = /Instagram/.test(ua) ? "Instagram" : /FBAN|FBAV|FB_IAB/.test(ua) ? "Facebook" : /WhatsApp/.test(ua) ? "WhatsApp" : /SamsungBrowser/.test(ua) ? "Samsung Internet"
    : /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Other";
  return { platform, browser };
}
