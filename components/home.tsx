"use client";
import Link from "next/link";
import { InstallButton } from "@/components/install";
import { SITE_URL } from "@/lib/site";

// schema.org description of the festival itself, so the home page matches searches for IFFK 2026 / 31st IFFK
const FESTIVAL_LD = {
  "@context": "https://schema.org",
  "@type": "Festival",
  name: "31st International Film Festival of Kerala (IFFK 2026)",
  alternateName: ["IFFK 2026", "31st IFFK"],
  startDate: "2026-12-11",
  endDate: "2026-12-18",
  eventStatus: "https://schema.org/EventScheduled",
  eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
  location: { "@type": "Place", name: "Thiruvananthapuram", address: { "@type": "PostalAddress", addressLocality: "Thiruvananthapuram", addressRegion: "Kerala", addressCountry: "IN" } },
  organizer: { "@type": "Organization", name: "Kerala State Chalachitra Academy", url: "https://iffk.in" },
  url: `${SITE_URL}/`,
  sameAs: ["https://iffk.in"],
  image: `${SITE_URL}/og.png`,
};
import { FILMS, META, SCHEDULE, SCHEDULED_SLUGS, filmsHref, facetCounts, fmtRuntime, onlyScheduled } from "@/lib/data";
import { Row, Shelf } from "@/components/ui";
import { useStore } from "@/lib/store";
import { FacetLogo } from "@/components/facetlogo";
import { useMatcher } from "@/components/match";
import { AudienceShelf } from "@/components/audienceshelf";
import { TrendingShelf } from "@/components/trending";
import { GemsShelf } from "@/components/gems";
import { HeaderActions } from "@/components/likes";
import { byDelegates, usePulse } from "@/lib/pulse";
import { FestivalNow } from "@/components/today";
import { NoteCard } from "@/components/devnote";
import { WinnersSection } from "@/components/winners";
import { ReplyCard } from "@/components/replycard";

/** Films with at least one screening in the published schedule (the programme announced more). */
const scheduled = SCHEDULED_SLUGS.size;
const SCREENINGS_N = SCHEDULE.published ? SCHEDULE.screenings.length : 0;

// Shelves suggest only films that have screenings; "See all" still opens the full list, so it counts every film.
const secAll = (name: string) => FILMS.filter((f) => f.sec === name);
const bySec = (name: string) => onlyScheduled(secAll(name));
// opening and closing films, opening first (data/highlights.json)
const highlights = FILMS.filter((f) => f.ev).sort((a, b) => (a.ev === "opening" ? -1 : 1) - (b.ev === "opening" ? -1 : 1));
const countries = facetCounts("country").length;
const sections = META.sections.filter((s) => s.count > 0).length;

export function HomePage() {
  const list = useStore((s) => s.list);
  const mine = FILMS.filter((f) => list[f.s] && (list[f.s].pick === "must" || list[f.s].pick === "maybe")).sort((a, b) => (list[a.s].pick === "must" ? -1 : 1) - (list[b.s].pick === "must" ? -1 : 1));
  const winnersAll = FILMS.filter((f) => f.win > 0 && f.era.startsWith("New")).sort((a, b) => b.win - a.win);
  const ratedAll = FILMS.filter((f) => f.sc != null && f.era.startsWith("New")).sort((a, b) => b.sc! - a.sc!);
  const classicsAll = FILMS.filter((f) => f.grp === "Retrospectives & Classics" || f.grp === "Masters & Awards");
  const streamingAll = FILMS.filter((f) => f.ott.length > 0);
  const shortAll = FILMS.filter((f) => f.rt && f.rt <= 90 && f.era.startsWith("New")).sort((a, b) => a.rt! - b.rt!);
  const [winners, rated, classics, streaming, short] = [winnersAll, ratedAll, classicsAll, streamingAll, shortAll].map(onlyScheduled);
  const sectionList = facetCounts("section");
  // section shelves show the delegates' favourites first (most shortlisted and best rated), once their numbers load
  const pulse = usePulse();
  const ranked = (films: typeof FILMS) => byDelegates(films, pulse);
  const { score, active } = useMatcher();
  const picked = active ? onlyScheduled(FILMS).filter((f) => !list[f.s]).map((f) => ({ f, m: score(f) })).filter((x) => x.m && x.m.pct >= 55).sort((a, b) => b.m!.pct - a.m!.pct).slice(0, 16) : [];
  const PRESTIGE = ["Cannes", "Berlin", "Venice", "TIFF", "Sundance", "Locarno", "San Sebastián", "Busan", "Rotterdam", "Karlovy Vary", "New York", "London"];
  const circuits = facetCounts("circuit").filter((c) => PRESTIGE.includes(c.value)).sort((a, b) => PRESTIGE.indexOf(a.value) - PRESTIGE.indexOf(b.value));

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(FESTIVAL_LD) }} />
      <header className="hero-home">
        <div className="hero-avatar"><HeaderActions /></div>
        <div className="festid">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/iffk-emblem.webp" alt="IFFK emblem" width={151} height={168} />
          <div>
            <p className="festname">31st International Film Festival of Keralam</p>
            <p className="when">11–18 December 2026, Thiruvananthapuram</p>
          </div>
        </div>
        <h1>Plan your IFFK 2026</h1>
        <p>Every film in the programme, with trailers, ratings and festival history.{SCHEDULE.published ? "" : " Schedule coming soon."}</p>
        <p className="indie">An independent planner, not the festival’s official app.</p>
        <InstallButton />
      </header>

      <div className="stats ui">
        {scheduled ? (
          <Link href="/schedule/" className="press" prefetch={false}><b>{scheduled}</b><span>scheduled<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m9 6 6 6-6 6" /></svg></span><small className="statsub">of {FILMS.length} films</small></Link>
        ) : (
          <Link href="/films/" className="press" prefetch={false}><b>{FILMS.length}</b><span>films<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m9 6 6 6-6 6" /></svg></span></Link>
        )}
        <Link href="/browse/country/" className="press" prefetch={false}><b>{countries}</b><span>countries<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m9 6 6 6-6 6" /></svg></span></Link>
        <Link href="/browse/section/" className="press" prefetch={false}><b>{sections}</b><span>sections<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m9 6 6 6-6 6" /></svg></span></Link>
      </div>
      <ReplyCard />
      <NoteCard />
      <FestivalNow />
      <WinnersSection />

      {scheduled > 0 && scheduled < FILMS.length && (
        <p className="note statnote">
          {SCREENINGS_N} screenings of {scheduled} films in the official schedule. All {FILMS.length} announced films stay listed here; {FILMS.length - scheduled} don’t have screenings yet.
        </p>
      )}


      {active ? (
        picked.length > 0 && <Shelf title="Picked for you" sub="Best matches for your taste that aren’t on your list yet." href={filmsHref({}, "match")}
          films={picked.map((x) => x.f)} tileSub={(f) => `${picked.find((x) => x.f.s === f.s)?.m?.pct}% match`} />
      ) : (
        <Link href="/taste/" className="tastecard press" prefetch={false}>
          <b><svg className="spark" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M11 2.5c.4 4.6 2.4 6.6 7 7-4.6.4-6.6 2.4-7 7-.4-4.6-2.4-6.6-7-7 4.6-.4 6.6-2.4 7-7Z" /><path d="M18.5 13.5c.2 2.3 1.2 3.3 3.5 3.5-2.3.2-3.3 1.2-3.5 3.5-.2-2.3-1.2-3.3-3.5-3.5 2.3-.2 3.3-1.2 3.5-3.5Z" /></svg>Find films you may love</b>
          <span>Tell us what you like and every film gets a match score.</span>
          <em>Set my taste<small>1 minute</small></em>
        </Link>
      )}


      <TrendingShelf />
      <AudienceShelf />
      <GemsShelf />

      <section className="shelf">
        <div className="shelf-head"><h2>From the festival circuit</h2><Link href="/browse/circuit/" className="press" prefetch={false}>All</Link></div>
        <div className="rail ui">
          {circuits.map((c) => (
            <Link key={c.value} href={filmsHref({ circuit: [c.value] })} className="circuit press" prefetch={false}>
              <span className="circuit-mark"><FacetLogo facet="circuit" value={c.value} size={30} /></span>
              <b>{c.value}</b>
              <small>{c.count} films</small>
            </Link>
          ))}
        </div>
      </section>

      {mine.length > 0 && <Shelf title="Your shortlist" href="/list/" films={mine} />}

      <Shelf title="International Competition" sub="The films competing for the Golden Crow Pheasant." href={filmsHref({ section: ["International Competition"] })} films={ranked(bySec("International Competition"))} total={secAll("International Competition").length}
        tileSub={(f) => [f.c[0], f.d[0]].filter(Boolean).join(", ")} />
      {highlights.length > 0 && (
        <section className="shelf">
          <div className="shelf-head"><h2>{highlights.length > 1 ? "Opening and closing films" : highlights[0].ev === "closing" ? "Closing film" : "Opening film"}</h2></div>
          <div className="spotlight">
            {highlights.map((f) => <Row key={f.s} f={f} />)}
          </div>
        </section>
      )}
      <Shelf title="Malayalam Cinema Today" href={filmsHref({ section: ["Malayalam Cinema Today"] })} films={ranked(bySec("Malayalam Cinema Today"))} total={secAll("Malayalam Cinema Today").length} tileSub={(f) => f.d[0] ?? ""} />
      <Shelf title="Indian Cinema Now" href={filmsHref({ section: ["Indian Cinema Now"] })} films={ranked(bySec("Indian Cinema Now"))} total={secAll("Indian Cinema Now").length} tileSub={(f) => f.l[0] ?? ""} />
      <Shelf title="Prize winners elsewhere" sub="New films that have already won at other festivals." href={filmsHref({ honours: ["Won awards elsewhere"], era: ["New (2025–26)"] }, "festivals")} films={winners} total={winnersAll.length}
        tileSub={(f) => `${f.win} award${f.win > 1 ? "s" : ""}`} />
      <Shelf title="Best reviewed new films" sub="Averaged from IMDb, Letterboxd and MUBI audiences." href={filmsHref({ era: ["New (2025–26)"] }, "rating")} top10 films={rated} total={ratedAll.length}
        tileSub={(f) => `★ ${f.sc!.toFixed(1)}/10  ${f.c[0] ?? ""}`} />
      <Shelf title="Festival Winners" href={filmsHref({ section: ["Festival Winners"] })} films={ranked(bySec("Festival Winners"))} total={secAll("Festival Winners").length} />
      <Shelf title="Masters and retrospectives" sub="Almodóvar, Wajda, Makhmalbaf, Sciamma, Prem Nazir and more." href={filmsHref({ group: ["Retrospectives & Classics", "Masters & Awards"] }, "year-old")} films={ranked(classics)} total={classicsAll.length}
        tileSub={(f) => [f.d[0], f.y].filter(Boolean).join(", ")} />
      <Shelf title="Short on time" sub="New films that run 90 minutes or less." href={filmsHref({ runtime: ["Under 60 min", "60–90 min"], era: ["New (2025–26)"] }, "runtime-short")} films={short} total={shortAll.length}
        tileSub={(f) => fmtRuntime(f.rt) ?? ""} />
      <Shelf title="Streaming in India" sub="Missed a screening? These can be watched online." href="/browse/streaming/" films={ranked(streaming)} total={streamingAll.length} tileSub={(f) => f.ott[0]} />

      <section className="shelf">
        <div className="shelf-head"><h2>All sections</h2></div>
        <div className="group">
          {sectionList.map((s) => (
            <Link key={s.value} href={filmsHref({ section: [s.value] })} className="cell press" prefetch={false}>
              <div className="main"><b>{s.value}</b></div>
              <span className="count">{s.count}</span>
              <svg viewBox="0 0 24 24" className="chev" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m9 6 6 6-6 6" /></svg>
            </Link>
          ))}
        </div>
      </section>
      <p className="note" style={{ padding: "18px var(--pad) 0" }}>
        Programme from iffk.in. Details matched from IMDb, Letterboxd, MUBI, JustWatch and Wikidata. Some new films are not listed on those sites yet.
      </p>
    </main>
  );
}
