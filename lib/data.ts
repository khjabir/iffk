import raw from "@/data/index.json";
import type { IndexFilm, Schedule } from "./types";

const data = raw as unknown as { meta: { edition: string; sections: { name: string; count: number; group: string }[]; festivals?: string[]; festLogos?: string[] }; films: IndexFilm[]; schedule: Schedule };

export const FILMS: IndexFilm[] = data.films;
export const META = data.meta;
export const SCHEDULE: Schedule = data.schedule;
/** Every festival any film played, most films first (FILMS[].fz points into this). */
export const FEST_NAMES: string[] = data.meta.festivals ?? [];
/** Festival name -> logo slug (for FestLogo), where there is one. */
export const FEST_LOGO: Record<string, string> = Object.fromEntries(FEST_NAMES.map((n, i) => [n, data.meta.festLogos?.[i] ?? ""]).filter(([, l]) => l));
export const BY_SLUG: Record<string, IndexFilm> = Object.fromEntries(FILMS.map((f) => [f.s, f]));

/** Films with at least one screening in the published schedule. */
export const SCHEDULED_SLUGS = new Set(SCHEDULE.published ? SCHEDULE.screenings.map((x) => x.slug).filter((slug) => BY_SLUG[slug]) : []);
/**
 * Whether a film belongs in suggestions (Picked for you, home shelves, "You might also like").
 * Films with no screenings stay in the full list, categories and search, but aren't suggested.
 * Before the schedule is out, every film counts.
 */
export const isScheduled = (slug: string) => !SCHEDULE.published || SCHEDULED_SLUGS.has(slug);
export const onlyScheduled = <T extends { s: string }>(films: T[]) => films.filter((f) => isScheduled(f.s));

export type FacetKey =
  | "section" | "group" | "country" | "region" | "language" | "genre" | "decade" | "era"
  | "runtime" | "director" | "circuit" | "festival" | "streaming" | "guidance" | "rating" | "honours";

type FacetDef = {
  key: FacetKey;
  label: string;
  hint: string;
  values: (f: IndexFilm) => string[];
  order?: string[];
  sort?: "count" | "alpha" | "order" | "desc";
};

const RUNTIME_ORDER = ["Under 60 min", "60–90 min", "90–120 min", "2–2.5 hours", "Over 2.5 hours", "Unknown"];
const ERA_ORDER = ["New (2025–26)", "Recent (2015–24)", "Modern (1990–2014)", "Classic (before 1990)", "Unknown"];
const GUIDE_ORDER = ["All ages", "7+", "Parental guidance", "13+", "16+", "17+", "18+", "Not rated"];
const RATING_ORDER = ["8 and above", "7 to 8", "6 to 7", "Below 6", "Not enough ratings yet"];
const GROUP_ORDER = ["Competition", "Indian & Malayalam", "World Panorama", "Genre Strands", "Masters & Awards", "Retrospectives & Classics", "Homages"];

export const ratingBand = (f: IndexFilm) =>
  f.sc == null ? "Not enough ratings yet" : f.sc >= 8 ? "8 and above" : f.sc >= 7 ? "7 to 8" : f.sc >= 6 ? "6 to 7" : "Below 6";

export const FACETS: FacetDef[] = [
  { key: "section", label: "Sections", hint: "Every programme strand at IFFK", values: (f) => [f.sec], sort: "count" },
  { key: "group", label: "Section groups", hint: "Competition, panorama, retrospectives…", values: (f) => [f.grp], order: GROUP_ORDER, sort: "order" },
  { key: "country", label: "Countries", hint: "Including co-productions", values: (f) => f.c, sort: "count" },
  { key: "region", label: "Regions", hint: "South Asia, Middle East, Latin America…", values: (f) => f.reg, sort: "count" },
  { key: "language", label: "Languages", hint: "Spoken languages", values: (f) => f.l, sort: "count" },
  { key: "genre", label: "Genres", hint: "From Letterboxd, MUBI and JustWatch", values: (f) => (f.g.length ? f.g : ["Not classified"]), sort: "count" },
  { key: "era", label: "New or classic", hint: "Premieres versus restorations and retrospectives", values: (f) => [f.era], order: ERA_ORDER, sort: "order" },
  { key: "decade", label: "Decades", hint: "Year of release", values: (f) => [f.dec ?? "Unknown"], sort: "desc" },
  { key: "runtime", label: "Running time", hint: "Fit films around your day", values: (f) => [f.rb], order: RUNTIME_ORDER, sort: "order" },
  { key: "director", label: "Directors", hint: "Filmmakers in the programme", values: (f) => f.d, sort: "count" },
  { key: "circuit", label: "Festival circuit", hint: "Where else these films played", values: (f) => f.circ, sort: "count" },
  { key: "festival", label: "All festivals", hint: "Every festival these films played or won awards at", values: (f) => (f.fz ?? []).map((i) => FEST_NAMES[i]).filter(Boolean), sort: "count" },
  { key: "honours", label: "Awards", hint: "Prize winners and festival favourites", values: (f) => [f.win ? "Won awards elsewhere" : null, f.fest >= 10 ? "Played 10+ festivals" : null, f.sec === "International Competition" ? "In competition at IFFK" : null].filter(Boolean) as string[], sort: "count" },
  { key: "rating", label: "Ratings", hint: "Average of IMDb, Letterboxd and MUBI", values: (f) => [ratingBand(f)], order: RATING_ORDER, sort: "order" },
  { key: "streaming", label: "Streaming in India", hint: "Watch it later if you miss the screening", values: (f) => [...f.ott, ...(f.rent ? ["Rent or buy"] : []), ...(!f.ott.length && !f.rent ? ["Not streaming"] : [])], sort: "count" },
  { key: "guidance", label: "Age guidance", hint: "Certificates and content ratings", values: (f) => [f.pg], order: GUIDE_ORDER, sort: "order" },
];

export const FACET: Record<FacetKey, FacetDef> = Object.fromEntries(FACETS.map((f) => [f.key, f])) as Record<FacetKey, FacetDef>;

export function facetCounts(key: FacetKey, films: IndexFilm[] = FILMS) {
  const def = FACET[key];
  const counts = new Map<string, number>();
  for (const f of films) for (const v of new Set(def.values(f))) counts.set(v, (counts.get(v) ?? 0) + 1);
  const arr = [...counts.entries()].map(([value, count]) => ({ value, count }));
  if (def.sort === "order" && def.order) arr.sort((a, b) => def.order!.indexOf(a.value) - def.order!.indexOf(b.value));
  else if (def.sort === "alpha") arr.sort((a, b) => a.value.localeCompare(b.value));
  else if (def.sort === "desc") arr.sort((a, b) => b.value.localeCompare(a.value));
  else arr.sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  return arr;
}

export type Filters = Partial<Record<FacetKey, string[]>>;

export function applyFilters(films: IndexFilm[], filters: Filters) {
  return films.filter((f) =>
    Object.entries(filters).every(([k, vals]) => {
      if (!vals || !vals.length) return true;
      const have = FACET[k as FacetKey].values(f);
      return vals.some((v) => have.includes(v));
    }),
  );
}

export type SortKey = "match" | "programme" | "title" | "rating" | "year-new" | "year-old" | "runtime-short" | "runtime-long" | "festivals";
export const SORTS: { key: SortKey; label: string }[] = [
  { key: "match", label: "Best match for you" },
  { key: "programme", label: "Programme order" },
  { key: "rating", label: "Highest rated" },
  { key: "festivals", label: "Most festival selections" },
  { key: "title", label: "Title A–Z" },
  { key: "year-new", label: "Newest first" },
  { key: "year-old", label: "Oldest first" },
  { key: "runtime-short", label: "Shortest first" },
  { key: "runtime-long", label: "Longest first" },
];

export function sortFilms(films: IndexFilm[], key: SortKey) {
  const a = [...films];
  const nz = (x: number | null, d: number) => (x == null ? d : x);
  switch (key) {
    case "title": return a.sort((x, y) => x.t.localeCompare(y.t));
    case "rating": return a.sort((x, y) => nz(y.sc, -1) - nz(x.sc, -1));
    case "year-new": return a.sort((x, y) => nz(y.y, 0) - nz(x.y, 0));
    case "year-old": return a.sort((x, y) => nz(x.y, 9999) - nz(y.y, 9999));
    case "runtime-short": return a.sort((x, y) => nz(x.rt, 999) - nz(y.rt, 999));
    case "runtime-long": return a.sort((x, y) => nz(y.rt, 0) - nz(x.rt, 0));
    case "festivals": return a.sort((x, y) => y.fest - x.fest);
    default: return a;
  }
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const HAY = new Map(FILMS.map((f) => [f.s, fold([f.t, f.o, ...(f.k ?? []), f.d.join(" "), f.c.join(" "), f.l.join(" "), f.sec, f.g.join(" "), f.y].filter(Boolean).join(" | "))]));
let extraLoaded: Promise<void> | null = null;
/** Adds cast, synopsis and writers to the search haystack. Fetched once, then served from the service worker cache. */
export function loadSearchExtra() {
  extraLoaded ??= fetch("/search-extra.json").then((r) => r.json()).then((x: Record<string, string>) => {
    for (const [slug, text] of Object.entries(x)) if (HAY.has(slug)) HAY.set(slug, HAY.get(slug) + " | " + fold(text));
  }).catch(() => { extraLoaded = null; });
  return extraLoaded;
}

export function search(q: string, limit = 60) {
  const terms = fold(q).trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const scored: { f: IndexFilm; score: number }[] = [];
  for (const f of FILMS) {
    const hay = HAY.get(f.s)!;
    if (!terms.every((t) => hay.includes(t))) continue;
    const title = fold(`${f.t} ${f.o ?? ""}`);
    let score = 0;
    for (const t of terms) {
      if (title.startsWith(t)) score += 6;
      else if (title.includes(t)) score += 4;
      else if (fold(f.d.join(" ")).includes(t)) score += 3;
      else score += 1;
    }
    scored.push({ f, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.f);
}

export const filmsHref = (filters: Filters, sort?: SortKey) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) for (const x of v ?? []) p.append(k, x);
  if (sort && sort !== "programme") p.set("sort", sort);
  return `/films/?${p.toString()}`;
};

// original title, only when it says something the English title doesn't
const plain = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
export const origTitle = (f: { t: string; o?: string | null }) => (f.o && plain(f.o) !== plain(f.t) ? f.o : null);

export const fmtRuntime =(m: number | null) => (m ? (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60 ? `${m % 60}m` : ""}`.trim() : `${m}m`) : null);
