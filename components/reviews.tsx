"use client";
import { useCallback, useEffect, useState } from "react";
import { actions, useStore, type MyReview } from "@/lib/store";
import { backendEnabled, deviceId } from "@/lib/track";
import { Sheet, toast } from "./ui";
import { StarPicker } from "./rate";

type Review = { id: string; name: string; stars: number; body: string; ts: string; updated?: string };
type Data = { enabled: boolean; audience?: { count: number; avg: number | null; dist: number[]; shortlisted: number; seen: number }; reviews?: Review[] };

const when = (iso: string) => {
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days < 1) return "today";
  if (days < 2) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
};

/** "IFFK audience" block on the film page: ratings from festival-goers using the app, plus their reviews. */
export function AudienceReviews({ slug, title }: { slug: string; title: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [writing, setWriting] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [reported, setReported] = useState<Set<string>>(new Set());
  const mine = useStore((s) => s.me?.reviews?.[slug]);
  const myStars = useStore((s) => s.list[slug]?.stars);

  const load = useCallback(async () => {
    if (!(await backendEnabled())) return setData({ enabled: false });
    try { setData(await (await fetch(`/api/reviews/?slug=${encodeURIComponent(slug)}`)).json()); } catch { setData(null); }
  }, [slug]);
  useEffect(() => { load(); }, [load]);

  if (!data?.enabled) return null;
  const a = data.audience!;
  // the list is cached for ~30s at the edge, so merge in your own latest review straight away
  let reviews = (data.reviews ?? []).filter((r) => !(mine?.id && r.id === mine.id));
  if (mine) reviews = [{ id: mine.id ?? "mine", name: mine.name, stars: mine.stars, body: mine.body, ts: new Date(mine.ts).toISOString() }, ...reviews];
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
      ) : <p style={{ color: "var(--kasavu-dim)" }}>No festival-goers have rated it in the app yet.</p>}
      {a.shortlisted > 0 && <p className="note" style={{ marginTop: 8 }}>{a.shortlisted} {a.shortlisted === 1 ? "person has" : "people have"} it on their shortlist.</p>}

      <div style={{ margin: "14px 0 4px" }}>
        <button className="btn quiet press" onClick={() => setWriting(true)}>{mine ? "Edit your review" : "Write a review"}</button>
      </div>

      {shown.map((r) => (
        <article key={r.id} className="areview">
          <header>
            <b>{r.name}{mine && r.id === (mine.id ?? "mine") && <span className="you">You</span>}</b>
            <span className="stars" aria-label={`${r.stars} out of 5`}>{"★".repeat(r.stars)}<i>{"★".repeat(5 - r.stars)}</i></span>
          </header>
          <p>{r.body}</p>
          <footer>
            <small>{when(r.ts)}{r.updated && r.updated !== r.ts ? " (edited)" : ""}</small>
            {!(mine && r.id === (mine.id ?? "mine")) && (reported.has(r.id) ? <small>Reported</small> : <button className="linkbtn press" style={{ fontWeight: 500, color: "var(--kasavu-faint)" }} onClick={() => report(r.id)}>Report</button>)}
          </footer>
        </article>
      ))}
      {reviews.length > shown.length && <button className="linkbtn press" onClick={() => setShowAll(true)}>All {reviews.length} reviews</button>}
      {!reviews.length && <p className="note">No reviews yet. Seen it? Be the first.</p>}

      <WriteReview open={writing} onClose={() => setWriting(false)} slug={slug} title={title} initialStars={mine?.stars ?? myStars} onDone={load} />
    </section>
  );
}

function WriteReview({ open, onClose, slug, title, initialStars, onDone }: { open: boolean; onClose: () => void; slug: string; title: string; initialStars?: number; onDone: () => void }) {
  const savedName = useStore((s) => s.me?.name ?? "");
  const mine = useStore((s) => s.me?.reviews?.[slug]);
  const [name, setName] = useState(savedName);
  const [stars, setStars] = useState(initialStars ?? 0);
  const [body, setBody] = useState(mine?.body ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setName(savedName); setStars(mine?.stars ?? initialStars ?? 0); setBody(mine?.body ?? ""); setErr(null); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    setErr(null);
    if (name.trim().length < 2) return setErr("Add your name (at least 2 characters).");
    if (!stars) return setErr("Pick a star rating.");
    if (body.trim().length < 10) return setErr("Write at least a sentence.");
    setBusy(true);
    try {
      const r = await fetch("/api/reviews/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ d: deviceId(), slug, name: name.trim(), stars, body: body.trim() }) });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || "Couldn’t post the review. Check your connection and try again.");
      const mr: MyReview = { id: d.review.id, name: d.review.name, stars: d.review.stars, body: d.review.body, ts: Date.now() };
      actions.saveMyReview(slug, mr);
      actions.setStars(slug, stars);
      toast(mine ? "Review updated" : "Review posted");
      onClose();
      onDone();
    } catch (e) {
      setErr((e as Error).message || "Couldn’t post the review. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    await fetch("/api/reviews/", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ d: deviceId(), slug }) }).catch(() => {});
    actions.removeMyReview(slug);
    setBusy(false);
    toast("Review deleted");
    onClose();
    onDone();
  };

  return (
    <Sheet open={open} onClose={onClose} title={mine ? "Edit your review" : "Write a review"}>
      <div style={{ padding: "0 var(--pad)" }} className="reviewform">
        <p style={{ color: "var(--kasavu-dim)", marginBottom: 12 }}>{title}</p>
        <StarPicker value={stars} onChange={setStars} size={34} />
        <label>Your name <small>shown with your review</small>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="nickname" placeholder="e.g. Anjali from Kochi" />
        </label>
        <label>Your review
          <textarea className="notes" value={body} onChange={(e) => setBody(e.target.value)} maxLength={1500} rows={5} placeholder="What worked, what didn’t, who should see it…" />
          <small style={{ textAlign: "right" }}>{body.length}/1500</small>
        </label>
        {err && <p className="formerr" role="alert">{err}</p>}
        <button className="btn primary block press" disabled={busy} onClick={submit}>{busy ? "Posting…" : mine ? "Update review" : "Post review"}</button>
        {mine && <button className="btn quiet block press" style={{ marginTop: 8 }} disabled={busy} onClick={remove}>Delete my review</button>}
        <p className="note" style={{ marginTop: 10 }}>Reviews are public on this film’s page. Links aren’t allowed, and reviews reported by several people are hidden until checked.</p>
      </div>
    </Sheet>
  );
}
