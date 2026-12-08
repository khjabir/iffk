import logos from "@/data/logos.json";

const SITES = new Set((logos as { sites: string[] }).sites);
const FESTS = (logos as { fests: Record<string, number> }).fests;

export function domainOf(url: string) {
  try {
    let h = new URL(url).hostname.toLowerCase();
    for (const p of ["www.", "m.", "en."]) if (h.startsWith(p)) h = h.slice(p.length);
    return h;
  } catch {
    return "";
  }
}

export const LINK_DOMAIN: Record<string, string> = {
  imdb: "imdb.com", imdbAwards: "imdb.com", imdbParentsGuide: "imdb.com", imdbReviews: "imdb.com",
  letterboxd: "letterboxd.com", letterboxdReviews: "letterboxd.com", letterboxdSearch: "letterboxd.com",
  mubi: "mubi.com", mubiAwards: "mubi.com", mubiCritics: "mubi.com",
  wikipedia: "wikipedia.org", wikidata: "wikidata.org", rottenTomatoes: "rottentomatoes.com", metacritic: "metacritic.com",
  tmdb: "themoviedb.org", justwatch: "justwatch.com", youtubeTrailerSearch: "youtube.com", reviewSearch: "google.com",
  iffk: "iffk.in", "YouTube search": "youtube.com", MUBI: "mubi.com", Letterboxd: "letterboxd.com", JustWatch: "justwatch.com", IMDb: "imdb.com",
};

export const hasSite = (domain: string) => SITES.has(domain);
export const hasFest = (slug?: string) => !!slug && slug in FESTS;

/** Square site icon on a light tile so dark, transparent marks stay visible. */
export function SiteLogo({ domain, url, size = 18, title, fallback }: { domain?: string; url?: string; size?: number; title?: string; fallback?: string }) {
  const d = domain ?? (url ? domainOf(url) : "");
  if (!d || !SITES.has(d)) {
    if (!fallback) return null;
    const letters = fallback.replace(/^the\s+/i, "").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
    return <span className="slogo-fb" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">{letters}</span>;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="slogo" src={`/logos/site/${d}.webp`} width={size} height={size} alt="" title={title} loading="lazy" style={{ width: size, height: size }} />
  );
}

/** White festival mark (from MUBI), sized by height. */
export function FestLogo({ slug, height = 20, title }: { slug?: string; height?: number; title?: string }) {
  if (!slug || !(slug in FESTS)) return null;
  const ratio = FESTS[slug];
  const h = ratio > 3.2 ? Math.round(height * 0.8) : height; // keep wide wordmarks from dominating
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="flogo" src={`/logos/fest/${slug}.webp`} alt={title ?? ""} title={title} loading="lazy" style={{ height: h, width: Math.round(h * ratio) }} />
  );
}
