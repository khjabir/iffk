"use client";
import { useCallback, useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { backendEnabled, deviceId } from "@/lib/track";
import { toast } from "./ui";
import { TagText, YourTake } from "./take";

type Review = { id: string; name: string; stars: number; body: string; ts: string; updated?: string };
type Data = { enabled: boolean; audience?: { count: number; avg: number | null; dist: number[]; shortlisted: number; seen: number }; reviews?: Review[]; tags?: { tag: string; n: number; tone: string }[] };

const when = (iso: string) => {
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days < 1) return "today";
  if (days < 2) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
};

/**
 * "IFFK audience" block on the film page: ratings from festival-goers using the app, your own take, and others' reviews.
 * Without the backend (or offline) it is just "Your take": your rating and private thoughts.
 */
export function AudienceReviews({ slug, title }: { slug: string; title: string }) {
  const [data, setData] = useState<Data | null | undefined>(undefined);
  const [showAll, setShowAll] = useState(false);
  const [reported, setReported] = useState<Set<string>>(new Set());
  const mine = useStore((s) => s.me?.reviews?.[slug]);
  const myStars = useStore((s) => s.list[slug]?.stars);

  const load = useCallback(async () => {
    if (!(await backendEnabled())) return setData({ enabled: false });
    try { setData(await (await fetch(`/api/reviews/?slug=${encodeURIComponent(slug)}`)).json()); } catch { setData({ enabled: false }); }
  }, [slug]);
  useEffect(() => { load(); }, [load]);

  if (data === undefined) return null;
  if (!data?.enabled) {
    return (
      <section className="block" aria-labelledby="take-h">
        <h2 id="take-h">Your take</h2>
        <YourTake slug={slug} title={title} />
      </section>
    );
  }
  const a = data.audience!;
  // your own review is shown in the Your take card, so it isn't repeated in the list
  const reviews = (data.reviews ?? []).filter((r) => !(mine?.id && r.id === mine.id));
  const shown = showAll ? reviews : reviews.slice(0, 5);
  const max = Math.max(1, ...a.dist);

  const report = async (id: string) => {
    setReported(new Set([...reported, id]));
    await fetch("/api/reviews/report/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ d: deviceId(), id }) }).catch(() => {});
    toast("Thanks. We’ll take a look.");
  };

  return (
    <section className="block" aria-labelledby="aud-h">
      <h2 id="aud-h">IFFK audience</h2>
      {a.count > 0 ? (
        <div className="aud">
          <div className="aud-score">
            <b>{a.avg!.toFixed(1)}</b><span className="stars">{"★".repeat(Math.round(a.avg!))}<i>{"★".repeat(5 - Math.round(a.avg!))}</i></span>
            <small>{a.count} festival-goer{a.count === 1 ? "" : "s"} rated it</small>
          </div>
          <div className="aud-dist" role="img" aria-label={`Ratings: ${a.dist.map((n, i) => `${i + 1} star ${n}`).join(", ")}`}>
            {[5, 4, 3, 2, 1].map((s) => (
              <div key={s} className="aud-row"><span>{s}</span><div className="bar"><i style={{ width: `${(a.dist[s - 1] / max) * 100}%` }} /></div><em>{a.dist[s - 1]}</em></div>
            ))}
          </div>
        </div>
      ) : <p style={{ color: "var(--kasavu-dim)" }}>{myStars ? "No other festival-goers have rated it yet." : "No festival-goers have rated it in the app yet."}</p>}
      {!!data.tags?.length && (
        <div className="aud-tags">
          <span>Festival-goers say</span>
          <div className="htags">{data.tags.map((t) => <span key={t.tag} className={`htag ${t.tone}`}>#{t.tag}<em>{t.n}</em></span>)}</div>
        </div>
      )}
      {a.shortlisted > 0 && <p className="note" style={{ marginTop: 8 }}>{a.shortlisted} {a.shortlisted === 1 ? "person has" : "people have"} it on their shortlist.</p>}

      <YourTake slug={slug} title={title} />

      {shown.map((r) => (
        <article key={r.id} className="areview">
          <header>
            <b>{r.name}</b>
            <span className="stars" aria-label={`${r.stars} out of 5`}>{"★".repeat(r.stars)}<i>{"★".repeat(5 - r.stars)}</i></span>
          </header>
          <p><TagText text={r.body} /></p>
          <footer>
            <small>{when(r.ts)}{r.updated && r.updated !== r.ts ? " (edited)" : ""}</small>
            {reported.has(r.id) ? <small>Reported</small> : <button className="linkbtn press" style={{ fontWeight: 500, color: "var(--kasavu-faint)" }} onClick={() => report(r.id)}>Report</button>}
          </footer>
        </article>
      ))}
      {reviews.length > shown.length && <button className="linkbtn press" onClick={() => setShowAll(true)}>All {reviews.length} reviews</button>}
      {!reviews.length && !mine && <p className="note" style={{ marginTop: 10 }}>No reviews from festival-goers yet.</p>}
    </section>
  );
}
