import type { Metadata } from "next";
import { EVENT_LABEL, sectionCode } from "@/lib/sections";
import { abs } from "@/lib/site";
import Link from "next/link";
import { Fragment } from "react";
import { notFound } from "next/navigation";
import full from "@/data/films.json";
import posters from "@/data/posters.json";
import releases from "@/data/releases.json";
import handbook from "@/data/handbook.json";
import watchExtra from "@/data/watch-extra.json";
import directorsData from "@/data/directors.json";
import { FilmScreenings } from "@/components/screenings";
import { FILMS, filmsHref, fmtRuntime, onlyScheduled } from "@/lib/data";
import type { Film } from "@/lib/types";
import { Poster, Tile } from "@/components/ui";
import { I } from "@/components/icons";
import { FilmTopBar, Ticket, NotInterested, Synopsis } from "./client";
import { MatchPanel } from "@/components/match";
import { AudienceReviews } from "@/components/reviews";
import { DelegateHero } from "@/components/delegate";
import { SiteLogo, FestLogo, LINK_DOMAIN, hasFest, domainOf } from "@/components/logos";

const POSTERS = posters as unknown as Record<string, Partial<Film>>;
const ALL = (full as unknown as { films: Film[] }).films.map((f) => (POSTERS[f.slug] ? { ...f, ...POSTERS[f.slug] } : f));
type Release = { date: string; note?: string; source?: string };
const RELEASES = releases as unknown as Record<string, Release>;
type FreeLink = { url: string; by: string; note?: string };
type Disc = { format: string; label: string; where: string; url: string; logo?: string };
const WATCH_EXTRA = (watchExtra as unknown as { films: Record<string, { free?: FreeLink[]; discs?: Disc[] }> }).films;
const HANDBOOK = handbook as unknown as Record<string, { en?: string; ml?: string; page?: number }>;
// two synopses count as the same when their opening words match (the handbook copy is often the website text, lightly edited)
const opening = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").slice(0, 12).join(" ");
const sameSynopsis = (a?: string | null, b?: string | null) => !!a && !!b && opening(a) === opening(b);
const BUILT = new Date().toISOString().slice(0, 10);
const fmtRelease = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, day || 1));
  return dt.toLocaleDateString("en-GB", { timeZone: "UTC", ...(day ? { day: "numeric" } : {}), month: "long", year: "numeric" });
};
const MAP = new Map(ALL.map((f) => [f.slug, f]));

export const dynamicParams = false;

/** Director profiles (data/directors.json): a short bio, IMDb and Wikipedia links, and the films they directed. */
type DirFilm = { title: string; year?: number; imdb?: string; short?: boolean };
type DirInfo = { bio?: string; imdb?: string | null; wikipedia?: string | null; wikidata?: string; films?: DirFilm[] };
const DIRS: Record<string, DirInfo> = Object.fromEntries(
  Object.entries((directorsData as { directors: Record<string, DirInfo> }).directors).map(([k, v]) => [k, { ...v, ...((directorsData as { overrides?: Record<string, DirInfo> }).overrides?.[k] ?? {}) }]),
);
for (const [k, v] of Object.entries((directorsData as { overrides?: Record<string, DirInfo> }).overrides ?? {})) DIRS[k] ??= v;
const normTitle = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");

/** The director's other films for this page: features first (shorts only when there are no features), newest first. */
function otherFilms(info: DirInfo | undefined, f: Film) {
  const tt = f.links.imdb?.match(/tt\d+/)?.[0];
  const same = new Set([normTitle(f.title), normTitle(f.originalTitle ?? "")].filter(Boolean));
  const all = (info?.films ?? []).filter((x) => x.imdb ? x.imdb !== tt : !(same.has(normTitle(x.title)) && (!x.year || Math.abs(x.year - (f.year ?? x.year)) <= 1)));
  const features = all.filter((x) => !x.short);
  const list = features.length ? features : all;
  return { shown: list.slice(0, 6), more: list.length - 6 };
}
/** A film from the director's list that is also in this year's programme gets a link to its page here. */
function inProgramme(x: DirFilm) {
  const n = normTitle(x.title);
  return FILMS.find((p) => normTitle(p.t) === n && (!x.year || !p.y || Math.abs(p.y - x.year) <= 1));
}

export function generateStaticParams() {
  return ALL.map((f) => ({ slug: f.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const f = MAP.get((await params).slug);
  if (!f) return {};
  const dirs = f.directors.map((d) => d.name);
  const by = dirs.length ? ` by ${dirs.slice(0, 2).join(" and ")}` : "";
  const syn = HANDBOOK[f.slug]?.en ?? f.synopsis;
  const lead = `${f.title}${f.year ? ` (${f.year})` : ""}${by}, in ${f.section} at IFFK 2026, the 31st International Film Festival of Kerala.`;
  const full = syn ? `${lead} ${syn}` : lead;
  const description = full.length > 300 ? full.slice(0, 300).replace(/\s+\S*$/, "…") : full;
  const title = `${f.title}${f.year ? ` (${f.year})` : ""}${by}`;
  const img = f.posterLarge ?? f.poster;
  return {
    title,
    description,
    keywords: [f.title, f.originalTitle, ...dirs, `${f.title} IFFK`, `${f.title} IFFK 2026`, `${f.title} review`, `${f.title} trailer`, f.section, "IFFK 2026", "31st IFFK", ...f.countries, ...f.languages].filter((k): k is string => !!k),
    alternates: { canonical: `/film/${f.slug}/` },
    openGraph: { type: "video.movie", title: `${title} · IFFK 2026`, description, url: `/film/${f.slug}/`, images: img ? [img] : [] },
    twitter: { card: img ? "summary_large_image" : "summary", title: `${title} · IFFK 2026`, description, images: img ? [img] : [] },
  };
}

// schema.org Movie data, so search engines understand the page is about this film
function movieLd(f: Film) {
  const img = f.posterLarge ?? f.poster;
  const sameAs = ["imdb", "letterboxd", "wikipedia", "mubi", "tmdb", "wikidata"].map((k) => f.links[k]).filter(Boolean);
  return {
    "@context": "https://schema.org",
    "@type": "Movie",
    name: f.title,
    ...(f.originalTitle && f.originalTitle !== f.title ? { alternateName: f.originalTitle } : {}),
    url: abs(`/film/${f.slug}/`),
    ...(img ? { image: abs(img) } : {}),
    ...((HANDBOOK[f.slug]?.en ?? f.synopsis) ? { description: HANDBOOK[f.slug]?.en ?? f.synopsis } : {}),
    ...(f.year ? { dateCreated: String(f.year) } : {}),
    ...(f.directors.length ? { director: f.directors.map((d) => ({ "@type": "Person", name: d.name })) } : {}),
    ...(f.cast.length ? { actor: f.cast.slice(0, 8).map((name) => ({ "@type": "Person", name })) } : {}),
    ...(f.countries.length ? { countryOfOrigin: f.countries.map((name) => ({ "@type": "Country", name })) } : {}),
    ...(f.languages.length ? { inLanguage: f.languages } : {}),
    ...(f.genres.length ? { genre: f.genres } : {}),
    ...(f.runtime ? { duration: `PT${f.runtime}M` } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  };
}

const RATING_LABEL: Record<string, string> = {
  imdb: "IMDb", letterboxd: "Letterboxd", mubi: "MUBI users", mubiCritics: "Critics on MUBI", rottenTomatoes: "Rotten Tomatoes", tmdb: "TMDB",
};
const RATING_LINK: Record<string, string> = { imdb: "imdbReviews", letterboxd: "letterboxdReviews", mubi: "mubi", mubiCritics: "mubi", rottenTomatoes: "rottenTomatoes", tmdb: "tmdb" };
const LINKS: [string, string][] = [
  ["imdb", "IMDb"], ["letterboxd", "Letterboxd"], ["mubi", "MUBI"], ["wikipedia", "Wikipedia"], ["rottenTomatoes", "Rotten Tomatoes"],
  ["metacritic", "Metacritic"], ["tmdb", "TMDB"], ["justwatch", "JustWatch"], ["imdbAwards", "All awards (IMDb)"], ["mubiAwards", "Festivals (MUBI)"],
  ["imdbParentsGuide", "Parents guide"], ["reviewSearch", "Find reviews"], ["youtubeTrailerSearch", "More trailers"], ["letterboxdSearch", "Search Letterboxd"],
  ["iffk", "Official IFFK page"], ["wikidata", "Wikidata"],
];
const STATUS: Record<string, string> = { won: "Won", second_place: "Second place", third_place: "Third place", special_mention: "Special mention", honorable_mention: "Honourable mention", nominated: "Nominated", screening: "Official selection" };

const fmtCount = (n?: number | null) => (n == null ? "" : n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : `${n}`);
const initials = (n: string) => n.split(/\s+/).map((x) => x[0]).slice(0, 2).join("");

export default async function FilmPage({ params }: { params: Promise<{ slug: string }> }) {
  const f = MAP.get((await params).slug);
  if (!f) notFound();
  const idx = FILMS.find((x) => x.s === f.slug)!;

  // suggestions below the film: only films that have screenings (all films stay in lists, categories and search)
  const pool = onlyScheduled(FILMS);
  const sameDirector = pool.filter((x) => x.s !== f.slug && x.d.some((d) => f.directors.some((fd) => fd.name === d)));
  const sameSection = pool.filter((x) => x.s !== f.slug && x.sec === f.section && !sameDirector.includes(x));
  const similar = pool.filter((x) => x.s !== f.slug && x.sec !== f.section && !sameDirector.includes(x))
    .map((x) => ({ x, s: x.g.filter((g) => g !== "Drama" && f.genres.includes(g)).length * 2 + x.reg.filter((r) => f.regions.includes(r)).length + (x.era === f.era ? 1 : 0) + (x.l.some((l) => f.languages.includes(l)) ? 2 : 0) }))
    .filter((o) => o.s >= 3).sort((a, b) => b.s - a.s || (b.x.sc ?? 0) - (a.x.sc ?? 0)).slice(0, 12).map((o) => o.x);

  const wins = f.festivals.filter((z) => ["won", "second_place", "third_place", "special_mention", "honorable_mention"].includes(z.status));
  const slugByEvent = new Map(f.festivals.map((z) => [z.event, z.slug]));
  const groupByEvent = (zs: typeof f.festivals) => {
    const m = new Map<string, { event: string; year: number | null; won: boolean; items: string[] }>();
    for (const z of zs) {
      const k = `${z.event}|${z.year}`;
      const g = m.get(k) ?? { event: z.event, year: z.year, won: false, items: [] };
      const isWin = z.status !== "nominated";
      g.won ||= isWin;
      g.items.push(`${STATUS[z.status] ?? z.status}${z.award ? `: ${z.award}` : ""}`);
      m.set(k, g);
    }
    return [...m.values()];
  };
  const noms = f.festivals.filter((z) => z.status === "nominated");
  const screenings = f.festivals.filter((z) => z.status === "screening");
  const extraWins = wins.length ? [] : f.wins; // Wikidata fallback
  const ottIN = f.ott.IN;
  const rel = RELEASES[f.slug];
  const hb = HANDBOOK[f.slug];
  const wx = WATCH_EXTRA[f.slug] ?? {};
  const free = wx.free ?? [];
  const discs = wx.discs ?? [];
  const relSoon = rel ? rel.date.length === 10 && rel.date > BUILT : false;
  const ottElse = [...f.ott.US.map((o) => ({ ...o, where: "US" })), ...f.ott.GB.map((o) => ({ ...o, where: "UK" }))];
  const credits: [string, string[]][] = [
    ...(f.writers.length ? [["Writer", f.writers] as [string, string[]]] : []),
    ...(f.producers.length ? [["Producer", f.producers] as [string, string[]]] : []),
    ...f.crew.slice(0, 10).map((c) => [c.role, c.names] as [string, string[]]),
  ];
  const ratingKeys = Object.keys(f.ratings);
  const RANK: Record<string, number> = { won: 0, second_place: 1, third_place: 1, special_mention: 2, honorable_mention: 2, nominated: 3, screening: 4 };
  const BIG = ["cannes", "berlinale", "venice", "toronto", "sundance", "locarno", "san-sebastian", "busan", "rotterdam", "karlovy-vary", "new-york", "london", "oscars"];
  const heroFests = [...new Map([...f.festivals]
    .filter((z) => z.type === "festival" || BIG.includes(z.slug ?? ""))
    .filter((z) => hasFest(z.slug))
    .sort((a, b) => (BIG.includes(a.slug!) ? 0 : 1) - (BIG.includes(b.slug!) ? 0 : 1) || (RANK[a.status] ?? 5) - (RANK[b.status] ?? 5))
    .map((z) => [z.slug, z])).values()].slice(0, 4);
  const cert = f.certification;

  return (
    <main className="film">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(movieLd(f)).replace(/</g, "\\u003c") }} />
      <FilmTopBar title={f.title} slug={f.slug} />
      <div className="hero">
        <div className="backdrop" style={f.backdropColor ? { background: f.backdropColor } : undefined}>
          {f.backdrop && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={f.backdrop} srcSet={f.backdropLarge ? `${f.backdrop} 828w, ${f.backdropLarge} 1440w` : undefined} sizes="(min-width: 600px) 600px, 100vw" alt="" width={828} height={466} fetchPriority="high" decoding="async" referrerPolicy="no-referrer" />
          )}
        </div>
        <div className="head">
          <Poster f={{ p: f.poster, p2: f.posterLarge, t: f.title, s: f.slug, pc: f.posterColor }} width={112} priority hero />
          <div style={{ paddingBottom: 4 }}>
            {idx.ev && <span className="evbadge">{EVENT_LABEL[idx.ev]} of IFFK 2026</span>}
            {idx.wp && <span className="evbadge wp">World premiere at IFFK 2026</span>}
            <Link prefetch={false} href={filmsHref({ section: [f.section] })} className="sec">{sectionCode(f.section) && <span className="seccode inline" aria-hidden>{sectionCode(f.section)}</span>}{f.section}</Link>
            <DelegateHero slug={f.slug} />
            {idx.sc != null && <p style={{ marginTop: 6, fontSize: 14, color: "var(--kasavu-dim)" }}><span style={{ color: "var(--ochre)", fontWeight: 700 }}>★ {idx.sc.toFixed(1)}/10</span> online audiences</p>}
            {heroFests.length > 0 ? (
              <div className="festrow" aria-label={`Played ${heroFests.map((z) => z.event).join(", ")}`}>
                {heroFests.map((z) => <Link prefetch={false} key={z.slug} href={filmsHref({ festival: [z.event] })} className="press" aria-label={`Films from ${z.event}`}><FestLogo slug={z.slug} height={24} title={z.event} /></Link>)}
              </div>
            ) : f.circuits.length > 0 && <p className="catlinks" style={{ marginTop: 4, fontSize: 14, color: "var(--kasavu-dim)" }}>Played {f.circuits.slice(0, 3).map((c, i) => <span key={c}>{i ? ", " : ""}<Link prefetch={false} href={filmsHref({ circuit: [c] })}>{c}</Link></span>)}</p>}
          </div>
        </div>
      </div>

      <h1 className="film-title">{f.title}</h1>
      {f.originalTitle && <p className="film-orig">{f.originalTitle}</p>}
      {idx.k?.length ? <p className="film-aka">IFFK also lists it as {idx.k.join(", ")}</p> : null}
      <div className="film-meta catlinks">
        {f.year && <span>{f.decade ? <Link prefetch={false} href={filmsHref({ decade: [f.decade] })}>{f.year}</Link> : f.year}</span>}
        {f.runtime && <span>{f.runtimeBucket ? <Link prefetch={false} href={filmsHref({ runtime: [f.runtimeBucket] })}>{fmtRuntime(f.runtime)}</Link> : fmtRuntime(f.runtime)}</span>}
        {f.countries.length > 0 && <span>{f.countries.map((c, i) => <span key={c}>{i ? ", " : ""}<Link prefetch={false} href={filmsHref({ country: [c] })}>{c}</Link></span>)}</span>}
        {f.languages.length > 0 && <span>{f.languages.map((l, i) => <span key={l}>{i ? ", " : ""}<Link prefetch={false} href={filmsHref({ language: [l] })}>{l}</Link></span>)}</span>}
        {cert.guidance !== "Not rated" && <Link prefetch={false} className="pg" href={filmsHref({ guidance: [cert.guidance] })}>{cert.guidance}</Link>}
      </div>

      <Ticket slug={f.slug} title={f.title} trailer={f.trailer} />
      <NotInterested slug={f.slug} />
      <FilmScreenings slug={f.slug} />
      <MatchPanel slug={f.slug} />

      {(f.synopsis || hb) && (
        <Synopsis en={hb?.en ?? null} ml={hb?.ml ?? null} page={hb?.page} other={hb?.en && sameSynopsis(hb.en, f.synopsis) ? null : f.synopsis} otherSource={f.synopsisSource === "IFFK" ? "the IFFK website" : f.synopsisSource} />
      )}

      {f.genres.length > 0 && (
        <section className="block">
          <div className="tags">
            {f.genres.map((g) => <Link prefetch={false} key={g} className="tag press" href={filmsHref({ genre: [g] })}>{g}</Link>)}
          </div>
        </section>
      )}

      {ratingKeys.length > 0 && (
        <section className="block">
          <h2>Ratings</h2>
          <div className="ratings">
            {ratingKeys.map((k) => {
              const r = f.ratings[k];
              const href = f.links[RATING_LINK[k]];
              const body = (
                <>
                  <b>{k === "rottenTomatoes" ? `${r.value}%` : r.value}{k !== "rottenTomatoes" && <small> / {r.outOf}</small>}</b>
                  <span className="withlogo"><SiteLogo domain={LINK_DOMAIN[k]} size={16} />{RATING_LABEL[k] ?? k}</span>
                  <em>{k === "rottenTomatoes" ? (r.certifiedFresh ? "Certified fresh" : "Tomatometer") : r.count ? `${fmtCount(r.count)} ${k === "mubiCritics" ? "reviews" : "ratings"}` : ""}</em>
                </>
              );
              return href ? <a key={k} className="rating press" href={href} target="_blank" rel="noopener">{body}</a> : <div key={k} className="rating">{body}</div>;
            })}
          </div>
        </section>
      )}

      <AudienceReviews slug={f.slug} title={f.title} />

      {f.directors.length > 0 && (
        <section className="block">
          <h2>{f.directors.length > 1 ? "Directors" : "Director"}</h2>
          {f.directors.map((d) => {
            const info = DIRS[d.name];
            const { shown, more } = otherFilms(info, f);
            const bio = info?.bio ?? d.bio;
            return (
              <div key={d.name} className="director">
                <div className="ph">
                  {d.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={d.photo} alt="" width={160} height={160} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
                  ) : initials(d.name)}
                </div>
                <div>
                  <Link prefetch={false} href={filmsHref({ director: [d.name] })}><b>{d.name}</b></Link>
                  {bio && <p>{bio}</p>}
                  {shown.length > 0 && (
                    <div className="dirfilms">
                      <small>Other films</small>
                      <ul>
                        {shown.map((x) => {
                          const here = inProgramme(x);
                          const label = <>{x.title}{x.year ? <span className="yr"> {x.year}</span> : null}{x.short ? <span className="yr"> short</span> : null}</>;
                          return (
                            <li key={x.title + x.year}>
                              {here ? <Link prefetch={false} href={`/film/${here.s}/`}>{label}</Link>
                                : x.imdb ? <a href={`https://www.imdb.com/title/${x.imdb}/`} target="_blank" rel="noopener">{label}</a>
                                : <span>{label}</span>}
                            </li>
                          );
                        })}
                        {more > 0 && <li className="more">and {more} more</li>}
                      </ul>
                    </div>
                  )}
                  <div className="dirlinks">
                    {info?.imdb
                      ? <a className="press withlogo" href={info.imdb} target="_blank" rel="noopener"><SiteLogo domain="imdb.com" size={14} />IMDb profile</a>
                      : <a className="press withlogo" href={`https://www.imdb.com/find/?q=${encodeURIComponent(d.name)}&s=nm`} target="_blank" rel="noopener"><SiteLogo domain="imdb.com" size={14} />Find on IMDb</a>}
                    {info?.wikipedia && <a className="press withlogo" href={info.wikipedia} target="_blank" rel="noopener"><SiteLogo domain="wikipedia.org" size={14} />Wikipedia</a>}
                  </div>
                </div>
              </div>
            );
          })}
          {f.directors.some((d) => DIRS[d.name]) && <p className="note dirsrc">Director facts from <a href="https://www.wikidata.org/" target="_blank" rel="noopener">Wikidata</a>.</p>}
        </section>
      )}

      {(f.cast.length > 0 || credits.length > 0) && (
        <section className="block">
          <h2>Cast and crew</h2>
          <dl className="credits">
            {f.cast.length > 0 && <><dt>Cast</dt><dd>{f.cast.join(", ")}</dd></>}
            {credits.map(([role, names], i) => <Fragment key={role + i}><dt>{role}</dt><dd>{names.join(", ")}</dd></Fragment>)}
          </dl>
        </section>
      )}

      {(wins.length > 0 || noms.length > 0 || screenings.length > 0 || extraWins.length > 0) && (
        <section className="block">
          <h2>Festivals and awards</h2>
          <p style={{ color: "var(--kasavu-dim)", marginTop: -4, marginBottom: 6, fontSize: 14.5 }}>
            {[wins.length + extraWins.length ? `${wins.length + extraWins.length} award${wins.length + extraWins.length > 1 ? "s" : ""}` : null, noms.length ? `${noms.length} nomination${noms.length > 1 ? "s" : ""}` : null, screenings.length ? `${screenings.length} other festival${screenings.length > 1 ? "s" : ""}` : null].filter(Boolean).join(", ")}
          </p>
          <ul className="timeline">
            {groupByEvent([...wins, ...noms]).slice(0, 10).map((g, i) => (
              <li key={i} className={g.won ? "won" : ""}>
                <span className="yr">{g.year ?? ""}</span>
                <div><Link prefetch={false} href={filmsHref({ festival: [g.event] })} className="withlogo festlink">{hasFest(slugByEvent.get(g.event)) ? <FestLogo slug={slugByEvent.get(g.event)} height={20} /> : <span className="fslot" />}<span>{g.event}</span></Link>{g.items.slice(0, 5).map((t, j) => <small key={j}>{t}</small>)}{g.items.length > 5 && <small>and {g.items.length - 5} more</small>}</div>
              </li>
            ))}
            {extraWins.map((z, i) => (
              <li key={"w" + i} className="won"><span className="yr" /><div><b>{z.award}</b><small>Won</small></div></li>
            ))}
          </ul>
          {screenings.length > 0 && (
            <details style={{ marginTop: 8 }}>
              <summary className="linkbtn" style={{ cursor: "pointer", padding: "6px 0" }}>Official selections ({screenings.length})</summary>
              <ul className="timeline">
                {screenings.map((z, i) => <li key={i}><span className="yr">{z.year ?? ""}</span><div><Link prefetch={false} href={filmsHref({ festival: [z.event] })} className="withlogo festlink">{hasFest(z.slug) ? <FestLogo slug={z.slug} height={20} /> : <span className="fslot" />}<span>{z.event}</span></Link></div></li>)}
              </ul>
            </details>
          )}
          {groupByEvent([...wins, ...noms]).length > 10 && f.links.mubiAwards && <a className="linkbtn" href={f.links.mubiAwards} target="_blank" rel="noopener">See all on MUBI</a>}
        </section>
      )}

      {f.reviews.length > 0 && (
        <section className="block">
          <h2>Critics</h2>
          {f.reviews.map((r) => (
            <a key={r.url} className="review press" href={r.url} target="_blank" rel="noopener">
              <div><b className="withlogo"><SiteLogo url={r.url} size={22} fallback={r.publication ?? domainOf(r.url)} />{r.publication ?? domainOf(r.url)}</b><small>{[r.critic, r.date?.slice(0, 4)].filter(Boolean).join(", ")}</small></div>
              <span className="stars">{r.rating ? "★".repeat(Math.round(r.rating)) : "Read"}</span>
            </a>
          ))}
          <p className="src">Review links collected by MUBI. Opens the full review on the publisher’s site.</p>
        </section>
      )}

      <section className="block">
        <h2>Where to watch</h2>
        {rel && (
          <div className={`ott cinema${relSoon ? " soon" : ""}`}>
            <span className="cinemaicon" aria-hidden><I.cinema /></span>
            <div>
              <b>{relSoon ? `In cinemas from ${fmtRelease(rel.date)}` : `Released in cinemas ${rel.date.length === 10 ? "on " : "in "}${fmtRelease(rel.date)}`}</b>
              <small>Theatrical release in India</small>
              {rel.note && <small className="relnote">{rel.note}</small>}
            </div>
          </div>
        )}
        {ottIN.length ? ottIN.map((o) => (
          <a key={o.provider + o.type} className="ott press" href={o.url} target="_blank" rel="noopener">
            {o.icon ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={o.icon} alt="" loading="lazy" />
            ) : <span className="ottlogo"><SiteLogo url={o.url} size={40} /></span>}
            <div><b>{o.provider}</b><small>{o.type} in India</small></div>
            <I.ext />
          </a>
        )) : !free.length && <p style={{ color: "var(--kasavu-dim)", marginTop: rel ? 10 : 0 }}>{relSoon ? "Not streaming in India yet." : rel ? "Not streaming in India right now. IFFK may be your best chance to see it on a big screen." : "Not streaming in India yet. IFFK may be your only chance to see it on a big screen."}</p>}
        {free.map((o) => (
          <a key={o.url} className="ott press" href={o.url} target="_blank" rel="noopener">
            <span className="ottlogo"><SiteLogo url={o.url} size={40} /></span>
            <div><b>YouTube</b><small>Free full film, uploaded by {o.by}{o.note ? `. ${o.note}` : ""}</small></div>
            <I.ext />
          </a>
        ))}
        {ottElse.length > 0 && (
          <details style={{ marginTop: 8 }}>
            <summary className="linkbtn" style={{ cursor: "pointer", padding: "6px 0" }}>Streaming in the US and UK</summary>
            {ottElse.map((o) => <a key={o.where + o.provider + o.type} className="ott press" href={o.url} target="_blank" rel="noopener"><span className="ottlogo"><SiteLogo url={o.url} size={40} /></span><div><b>{o.provider}</b><small>{o.type}, {o.where}</small></div><I.ext /></a>)}
          </details>
        )}
        {discs.length > 0 && (
          <>
            <h3 className="wsub">On Blu-ray and DVD</h3>
            {discs.map((d) => (
              <a key={d.url} className="ott press" href={d.url} target="_blank" rel="noopener">
                <span className="ottlogo"><SiteLogo domain={d.logo ?? domainOf(d.url)} size={40} fallback={d.label} /></span>
                <div><b>{d.format}, {d.label}</b><small>{d.where}</small></div>
                <I.ext />
              </a>
            ))}
            {discs.some((d) => /Region A/.test(d.where)) && <p className="note" style={{ marginTop: 6 }}>Region A Blu-rays need a multi-region player in India, where players are Region C. 4K discs and DVDs marked region-free play anywhere.</p>}
          </>
        )}
        {f.links.justwatch && <p className="src"><a href={f.links.justwatch} target="_blank" rel="noopener">Availability from JustWatch</a></p>}
        {(free.length > 0 || discs.length > 0) && <p className="src">YouTube and disc links checked by the IFFK 2026 Planner, 9 Dec 2026</p>}
      </section>

      <section className="block">
        <h2>Age guidance</h2>
        <p style={{ fontSize: 16 }}>{cert.guidance === "Not rated" ? "No certificate or content rating found." : <><b>{cert.guidance}</b>{cert.source ? `, from ${cert.source}` : ""}</>}</p>
        {[cert.india && `India: ${cert.india}`, cert.mpa && `US: ${cert.mpa}`, cert.mubi && cert.mubi !== "not_rated" && `MUBI: ${cert.mubi.replace("_", " ")}`].filter(Boolean).length > 1 && (
          <p className="warn">{[cert.india && `India: ${cert.india}`, cert.mpa && `US: ${cert.mpa}`, cert.mubi && cert.mubi !== "not_rated" && `MUBI: ${cert.mubi.replace("_", " ")}`].filter(Boolean).join(", ")}</p>
        )}
        {cert.warnings.length > 0 && <p className="warn">Content warnings: {cert.warnings.join(", ")}.</p>}
        {f.links.imdbParentsGuide && <p className="src"><a href={f.links.imdbParentsGuide} target="_blank" rel="noopener" style={{ color: "var(--ochre)" }}>Read the IMDb parents guide</a></p>}
      </section>

      {f.stills.length > 0 && (
        <section className="block" style={{ paddingLeft: 0, paddingRight: 0 }}>
          <h2 style={{ padding: "0 var(--pad)" }}>Stills</h2>
          <div className="stills">
            {f.stills.map((s, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={s} src={s} srcSet={f.stillsLarge?.[i] ? `${s} 2x, ${f.stillsLarge[i]} 3x` : undefined} alt="" height={300} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
            ))}
          </div>
        </section>
      )}

      <section className="block">
        <h2>Elsewhere</h2>
        <div className="links">
          {LINKS.filter(([k]) => f.links[k]).map(([k, label]) => (
            <a key={k} href={f.links[k]} target="_blank" rel="noopener" className="press"><span className="withlogo"><SiteLogo domain={LINK_DOMAIN[k]} size={18} />{label}</span><I.ext /></a>
          ))}
        </div>
      </section>

      {sameDirector.length > 0 && <MiniShelf title={`More by ${f.directors[0]?.name}`} films={sameDirector} />}
      {sameSection.length > 0 && <MiniShelf title={`Also in ${f.section}`} films={sameSection} />}
      {similar.length > 0 && <MiniShelf title="You might also like" films={similar} />}

      <p className="note matched" style={{ padding: "22px var(--pad) 0" }}>
        {Object.values(f.matched).some(Boolean) ? (
          <>Details matched from{" "}
            {Object.entries(f.matched).filter(([, v]) => v).map(([k]) => {
              const n = { imdb: "IMDb", letterboxd: "Letterboxd", mubi: "MUBI", justwatch: "JustWatch" }[k]!;
              return <span key={k} className="withlogo"><SiteLogo domain={LINK_DOMAIN[n]} size={14} />{n}</span>;
            })}{" "}and the official <span className="withlogo"><SiteLogo domain="iffk.in" size={14} />IFFK</span> listing.</>
        ) : "Not listed on IMDb, Letterboxd, MUBI or JustWatch yet. Details are from the official IFFK listing."}
      </p>
    </main>
  );
}

function MiniShelf({ title, films }: { title: string; films: typeof FILMS }) {
  return (
    <section className="shelf">
      <div className="shelf-head"><h2>{title}</h2></div>
      <div className="rail">{films.slice(0, 14).map((x) => <Tile key={x.s} f={x} />)}</div>
    </section>
  );
}
