"use client";
import { Shelf } from "./ui";
import { audienceSub, useAudienceTop } from "@/lib/audience";

/** Home page shelf: shown once enough films have enough festival-goer reviews. */
export function AudienceShelf() {
  const top = useAudienceTop();
  if (!top || top.films.length < top.minFilms) return null;
  const sub = new Map(top.films.map((t) => [t.f.s, audienceSub(t)]));
  return <Shelf title="IFFK audience favourites" sub={`Rated highest by festival-goers in their reviews. Films need ${top.minReviews} or more reviews to be ranked.`}
    href="/audience/" films={top.films.map((t) => t.f)} tileSub={(f) => sub.get(f.s) ?? ""} />;
}
