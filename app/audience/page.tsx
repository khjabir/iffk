"use client";
import { Stars } from "@/components/rate";
import Link from "next/link";
import { Row, TopBar } from "@/components/ui";
import { useAudienceTop } from "@/lib/audience";

export default function AudienceFavourites() {
  const top = useAudienceTop();
  return (
    <main>
      <TopBar title="IFFK audience favourites" />
      <div className="largetitle">
        <h1>IFFK audience favourites</h1>
        <p>The films festival-goers rate highest in this app.</p>
        <details className="howcalc">
          <summary>How ratings are calculated</summary>
          <p>Films are ranked by the star ratings festival-goers give in this app: public reviews, and the private ratings people add when they mark a film as seen. Each person counts once per film. Ratings from people signed in with Google (verified) count fully, anonymous ones count half.</p>
          <p>The ranking weighs how many people rated a film as well as how highly, so a film loved by 30 people ranks above one with a handful of perfect scores. A film needs {top?.minReviews ?? 5} or more ratings to be listed.</p>
        </details>
      </div>
      {top === undefined && <p className="note" style={{ padding: "16px var(--pad)" }}>Loading…</p>}
      {top === null && (
        <div className="empty">
          <h2>Not available right now</h2>
          <p>Audience rankings need a connection. Try again when you’re online.</p>
        </div>
      )}
      {top && !top.films.length && (
        <div className="empty">
          <h2>No film has {top.minReviews} ratings yet</h2>
          <p>Seen something at the festival? Mark it as seen and rate it, and the list starts filling up.</p>
          <Link prefetch={false} href="/films/" className="btn primary press">Browse the programme</Link>
        </div>
      )}
      {top && top.films.length > 0 && (
        <ol className="rows ranked">
          {top.films.map((t, i) => (
            <li key={t.f.s}>
              <span className="rank" aria-label={`Rank ${i + 1}`}>{i + 1}</span>
              <div className="rankrow">
                <Row f={t.f} />
                <p className="rankmeta"><Stars value={t.avg} /> {t.avg.toFixed(1)}/5 from {t.n} {t.n === 1 ? "rating" : "ratings"}{t.verified ? `, ${t.verified} verified` : ""}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}
