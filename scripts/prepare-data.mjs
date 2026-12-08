// Builds data/index.json: the slim film list the client needs for browsing, filtering and search.
// Full film records stay in data/films.json and are rendered into static film pages at build time.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const { meta, films } = JSON.parse(readFileSync(new URL("../data/films.json", import.meta.url)));

const index = films.map((f) => ({
  s: f.slug,
  t: f.title,
  o: f.originalTitle,
  y: f.year,
  sec: f.section,
  grp: f.sectionGroup,
  c: f.countries,
  reg: f.regions,
  l: f.languages,
  d: f.directors.map((d) => d.name),
  cast: f.cast.slice(0, 6),
  g: f.genres,
  rt: f.runtime,
  rb: f.runtimeBucket,
  dec: f.decade,
  era: f.era,
  p: f.poster,
  sc: f.score,
  imdb: f.ratings.imdb?.value ?? null,
  lb: f.ratings.letterboxd?.value ?? null,
  circ: f.circuits,
  win: f.wins.length,
  fest: f.festivalCount,
  ott: [...new Set(f.ott.IN.filter((o) => o.type !== "Buy" && o.type !== "Rent").map((o) => o.provider))],
  rent: f.ott.IN.some((o) => o.type === "Rent" || o.type === "Buy"),
  pg: f.certification.guidance,
  tr: !!f.trailer,
  syn: f.synopsis ? f.synopsis.slice(0, 160) : null,
}));

// provider name -> JustWatch icon, for streaming chips and filters
meta.providerIcons = {};
for (const f of films) for (const o of f.ott.IN) if (o.icon && !meta.providerIcons[o.provider]) meta.providerIcons[o.provider] = o.icon;

let schedule = { published: false, screenings: [] };
const schedPath = new URL("../data/schedule.json", import.meta.url);
if (existsSync(schedPath)) schedule = JSON.parse(readFileSync(schedPath));

writeFileSync(new URL("../data/index.json", import.meta.url), JSON.stringify({ meta, films: index, schedule }));
console.log(`index.json: ${index.length} films, schedule ${schedule.published ? "published" : "not published"}`);
