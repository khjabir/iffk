"use client";
import { Shelf } from "./ui";
import { audienceSub, useAudienceTop } from "@/lib/audience";
import { isScheduled } from "@/lib/data";

/** Home page shelf: shown once enough films have enough festival-goer reviews. */
export function AudienceShelf() {
  const top = useAudienceTop();
  if (!top || top.films.length < top.minFilms) return null;
  const films = top.films.filter((t) => isScheduled(t.f.s)); // the full ranking on /audience/ keeps every film
  const sub = new Map(films.map((t) => [t.f.s, audienceSub(t)]));
  return <Shelf title="IFFK audience favourites" sub={`Rated highest by festival-goers in their reviews. Films need ${top.minReviews} or more reviews to be ranked.`}
    href="/audience/" films={films.map((t) => t.f)} total={top.films.length} tileSub={(f) => sub.get(f.s) ?? ""} />;
}
