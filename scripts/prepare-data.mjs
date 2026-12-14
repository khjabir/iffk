// Builds data/index.json: the slim film list the client needs for browsing, filtering and search.
// Full film records stay in data/films.json and are rendered into static film pages at build time.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const { meta, films } = JSON.parse(readFileSync(new URL("../data/films.json", import.meta.url)));

// extra ways to watch: free official YouTube uploads and disc editions (data/watch-extra.json)
const wxPath = new URL("../data/watch-extra.json", import.meta.url);
const watchExtra = existsSync(wxPath) ? JSON.parse(readFileSync(wxPath)).films ?? {} : {};

// opening / closing films and other highlights (data/highlights.json)
const hlPath = new URL("../data/highlights.json", import.meta.url);
const highlights = existsSync(hlPath) ? JSON.parse(readFileSync(hlPath)) : {};
// hand-picked posters (data/posters.json) replace the automatic ones
const pPath = new URL("../data/posters.json", import.meta.url);
const posters = existsSync(pPath) ? JSON.parse(readFileSync(pPath)) : {};
for (const f of films) if (posters[f.slug]) Object.assign(f, posters[f.slug]);

const eventOf = (slug) => (highlights.opening ?? []).includes(slug) ? "opening" : (highlights.closing ?? []).includes(slug) ? "closing" : undefined;

// other titles a film is listed under (IFFK notices sometimes use a different English title): searchable
const akaPath = new URL("../data/aka.json", import.meta.url);
const aka = existsSync(akaPath) ? JSON.parse(readFileSync(akaPath)) : {};

// every festival a film played or won at, for the Festivals filter: names listed once (most films first), films keep indexes
const festCount = new Map();
for (const f of films) for (const ev of new Set((f.festivals ?? []).map((z) => z.event).filter(Boolean))) festCount.set(ev, (festCount.get(ev) ?? 0) + 1);
meta.festivals = [...festCount.keys()].sort((a, b) => festCount.get(b) - festCount.get(a) || a.localeCompare(b));
const festIdx = new Map(meta.festivals.map((n, i) => [n, i]));
// festival name -> logo, only for festivals we have a logo for (data/logos.json)
const festLogos = JSON.parse(readFileSync(new URL("../data/logos.json", import.meta.url))).fests ?? {};
const logoOf = new Map();
for (const f of films) for (const z of f.festivals ?? []) if (z.event && z.slug && z.slug in festLogos && !logoOf.has(z.event)) logoOf.set(z.event, z.slug);
meta.festLogos = meta.festivals.map((n) => logoOf.get(n) ?? ""); // same order as meta.festivals

const index = films.map((f) => ({
  s: f.slug,
  id: f.iffkId,
  t: f.title,
  o: f.originalTitle,
  y: f.year,
  sec: f.section,
  grp: f.sectionGroup,
  c: f.countries,
  reg: f.regions,
  l: f.languages,
  d: f.directors.map((d) => d.name),
  g: f.genres,
  rt: f.runtime,
  rb: f.runtimeBucket,
  dec: f.decade,
  era: f.era,
  p: f.poster,
  pc: f.posterColor,
  p2: f.posterLarge ?? null,
  sc: f.score,
  imdb: f.ratings.imdb?.value ?? null,
  lb: f.ratings.letterboxd?.value ?? null,
  circ: f.circuits,
  win: f.wins.length,
  fest: f.festivalCount,
  fz: [...new Set((f.festivals ?? []).map((z) => festIdx.get(z.event)).filter((i) => i !== undefined))],
  ott: [...new Set([...f.ott.IN.filter((o) => o.type !== "Buy" && o.type !== "Rent").map((o) => o.provider), ...(watchExtra[f.slug]?.free?.length ? ["YouTube"] : [])])],
  rent: f.ott.IN.some((o) => o.type === "Rent" || o.type === "Buy"),
  pg: f.certification.guidance,
  tr: !!f.trailer,
  ev: eventOf(f.slug),
  wp: (highlights.worldPremiere ?? []).includes(f.slug) || undefined,
  k: aka[f.slug]?.length ? aka[f.slug] : undefined,
}));

// provider name -> JustWatch icon, for streaming chips and filters
meta.providerIcons = {};
for (const f of films) for (const o of f.ott.IN) if (o.icon && !meta.providerIcons[o.provider]) meta.providerIcons[o.provider] = o.icon;
meta.providerIcons.YouTube ??= "/logos/site/youtube.com.webp";

let schedule = { published: false, screenings: [] };
const schedPath = new URL("../data/schedule.json", import.meta.url);
if (existsSync(schedPath)) schedule = JSON.parse(readFileSync(schedPath));

writeFileSync(new URL("../data/index.json", import.meta.url), JSON.stringify({ meta, films: index, schedule }));
// search-only text (cast, synopsis, crew) is fetched lazily by the Search tab, keeping every other page light
const extra = Object.fromEntries(films.map((f) => [f.slug, [f.cast.slice(0, 10).join(" "), f.synopsis ?? "", f.writers.join(" "), f.genres.join(" ")].join(" | ")]));
writeFileSync(new URL("../public/search-extra.json", import.meta.url), JSON.stringify(extra));
// taste matching needs cast, production houses and content warnings; loaded only once a taste profile exists
const taste = Object.fromEntries(films.map((f) => [f.slug, { a: f.cast.slice(0, 8), s: f.studios ?? [], w: f.certification.warnings }]));
writeFileSync(new URL("../public/taste.json", import.meta.url), JSON.stringify(taste));
console.log(`index.json: ${index.length} films, schedule ${schedule.published ? "published" : "not published"}`);
