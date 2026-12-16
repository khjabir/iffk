"use client";
import { Shelf } from "./ui";
import { useAudienceTop } from "@/lib/audience";
import { isScheduled } from "@/lib/data";

/** Home page shelf: shown once enough films have enough festival-goer reviews. */
export function AudienceShelf() {
  const top = useAudienceTop();
  if (!top || top.films.length < top.minFilms) return null;
  const films = top.films.filter((t) => isScheduled(t.f.s)); // the full ranking on /audience/ keeps every film
  // the rating itself is on each poster now; the line under it says how many rated
  const sub = new Map(films.map((t) => [t.f.s, `${t.n} ratings${t.verified ? `, ${t.verified} verified` : ""}`]));
  return <Shelf title="Highly rated by IFFK audience" sub={`Ranked by rating and by how many people rated, with verified ratings counting more. Films need ${top.minReviews} or more ratings.`}
    href="/audience/" top10 films={films.map((t) => t.f)} total={top.films.length} tileSub={(f) => sub.get(f.s) ?? ""} />;
}
