import "server-only";

/**
 * Tiny database layer.
 * - On Vercel: Neon Postgres via the Marketplace integration, which injects DATABASE_URL automatically.
 * - Locally: set LOCAL_DB=1 to use an embedded Postgres (PGlite) stored in ./.localdb, for testing.
 * - Neither: every backend feature reports "not enabled" and the app works as a static guide.
 * Tables are created on first use; there is no migration step to run.
 */
type Row = Record<string, unknown>;
type Q = (text: string, params?: unknown[]) => Promise<Row[]>;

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
  `CREATE TABLE IF NOT EXISTS reviews (id bigserial PRIMARY KEY, ts timestamptz NOT NULL DEFAULT now(), updated timestamptz NOT NULL DEFAULT now(), device text NOT NULL, slug text NOT NULL, name text NOT NULL, stars smallint NOT NULL, body text NOT NULL, status text NOT NULL DEFAULT 'visible', reports int NOT NULL DEFAULT 0, ip_hash text, UNIQUE (device, slug))`,
  `CREATE INDEX IF NOT EXISTS reviews_slug ON reviews (slug, status)`,
  `CREATE TABLE IF NOT EXISTS review_reports (review_id bigint NOT NULL, device text NOT NULL, ts timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (review_id, device))`,
  `CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value text NOT NULL)`,
  // one reviewer name per device; renamed counts how many times it was changed (allowed once)
  `CREATE TABLE IF NOT EXISTS reviewers (device text PRIMARY KEY, name text NOT NULL, renamed smallint NOT NULL DEFAULT 0, created timestamptz NOT NULL DEFAULT now(), updated timestamptz NOT NULL DEFAULT now())`,
  // current hashtags per person per film (from private notes via usage stats, and from public reviews)
  `CREATE TABLE IF NOT EXISTS film_tags (device text NOT NULL, slug text NOT NULL, tags text NOT NULL, stars smallint, updated timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (device, slug))`,
  `CREATE INDEX IF NOT EXISTS film_tags_slug ON film_tags (slug)`,
];

export async function db(): Promise<Q | null> {
  if (!dbEnabled()) return null;
  qPromise ??= connect();
  const q = await qPromise;
  if (!q) return null;
  schemaReady ??= (async () => { for (const s of SCHEMA) await q(s); })().catch((e) => { schemaReady = null; throw e; });
  await schemaReady;
  return q;
}

export async function sha256(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Salted hash of the caller's IP, only for rate limiting; the raw IP is never stored. */
export async function ipHash(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
  return (await sha256(`${ip}|${URL.slice(-24)}|iffk`)).slice(0, 24);
}

export const json = (data: unknown, init: ResponseInit & { cache?: string } = {}) =>
  new Response(JSON.stringify(data), {
    status: init.status ?? 200,
    headers: { "content-type": "application/json", "cache-control": init.cache ?? "no-store" },
  });

export const disabled = () => json({ enabled: false }, { status: 200 });

export const validDevice = (d: unknown): d is string => typeof d === "string" && /^[\w-]{8,64}$/.test(d);

/** The device's reviewer row. Devices that posted reviews before reviewer names existed get one from their latest review. */
export async function getReviewer(q: Q, device: string): Promise<{ name: string; renamed: number } | null> {
  let [r] = await q(`SELECT name, renamed FROM reviewers WHERE device = $1`, [device]);
  if (!r) {
    await q(`INSERT INTO reviewers (device, name) SELECT device, name FROM reviews WHERE device = $1 ORDER BY updated DESC LIMIT 1 ON CONFLICT (device) DO NOTHING`, [device]);
    [r] = await q(`SELECT name, renamed FROM reviewers WHERE device = $1`, [device]);
  }
  return r ? { name: String(r.name), renamed: Number(r.renamed) } : null;
}

/** Remember which known hashtags a person used for a film (an empty list clears them). */
export async function saveTags(q: Q, device: string, slug: string, tags: string[], stars: number | null) {
  if (!tags.length) await q(`DELETE FROM film_tags WHERE device = $1 AND slug = $2`, [device, slug]);
  else await q(`INSERT INTO film_tags (device, slug, tags, stars) VALUES ($1, $2, $3, $4)
                ON CONFLICT (device, slug) DO UPDATE SET tags = EXCLUDED.tags, stars = EXCLUDED.stars, updated = now()`, [device, slug, tags.join(","), stars]);
}
