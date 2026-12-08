"use client";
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
        <p>Films ranked by the reviews festival-goers post in this app. A film needs {top?.minReviews ?? 5} or more reviews to be ranked, and films with only a few reviews are weighed towards the overall average so a handful of perfect scores can’t top the list.</p>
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
          <h2>No film has {top.minReviews} reviews yet</h2>
          <p>Seen something at the festival? Rate it and share a review on its page, and the list starts filling up.</p>
          <Link href="/films/" className="btn primary press">Browse the programme</Link>
        </div>
      )}
      {top && top.films.length > 0 && (
        <ol className="rows ranked">
          {top.films.map((t, i) => (
            <li key={t.f.s}>
              <span className="rank" aria-label={`Rank ${i + 1}`}>{i + 1}</span>
              <div className="rankrow">
                <Row f={t.f} />
                <p className="rankmeta"><span className="stars">{"★".repeat(Math.round(t.avg))}<i>{"★".repeat(5 - Math.round(t.avg))}</i></span> {t.avg.toFixed(1)} from {t.n} reviews</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}
