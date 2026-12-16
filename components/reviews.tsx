"use client";
import { Stars } from "./rate";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { actions, useStore } from "@/lib/store";
import { backendEnabled, backendStatus, deviceId, track } from "@/lib/track";
import { toast } from "./ui";
import { TagText, YourTake } from "./take";
import { Avatar, photoSrc, when } from "./avatar";
export { Avatar } from "./avatar";
import { VerifiedTick } from "./verified";
import dynamic from "next/dynamic";
const ShareReviewSheet = dynamic(() => import("./sharereview").then((m) => m.ShareReviewSheet), { ssr: false });

type Review = { id: string; name: string; stars: number; body: string; ts: string; edited?: boolean; verified?: boolean; rid?: string; av?: string; likes?: number };

/** Reviews you liked on this phone (the server keeps one like per phone or account; this just remembers which). */
const LIKES_KEY = "iffk26.likes";
const readLikes = (): Record<string, 1> => { try { return JSON.parse(localStorage.getItem(LIKES_KEY) || "{}"); } catch { return {}; } };
/**
 * Like counts this phone just changed, kept for a few minutes: the reviews list is cached (at Vercel for up to
 * ~5 minutes, and by the browser), so a reload right after liking would otherwise show the old count.
 */
const COUNTS_KEY = "iffk26.likeCounts";
const COUNTS_MS = 6 * 60e3;
const readCounts = (): Record<string, number> => {
  try {
    const all = JSON.parse(sessionStorage.getItem(COUNTS_KEY) || "{}") as Record<string, [number, number]>;
    return Object.fromEntries(Object.entries(all).filter(([, [, at]]) => Date.now() - at < COUNTS_MS).map(([id, [n]]) => [id, n]));
  } catch { return {}; }
};
const saveCount = (id: string, n: number) => {
  try { const all = JSON.parse(sessionStorage.getItem(COUNTS_KEY) || "{}"); all[id] = [n, Date.now()]; sessionStorage.setItem(COUNTS_KEY, JSON.stringify(all)); } catch {}
};
const Heart = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round">
    <path d="M12 20.5s-7.5-4.4-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.8-7.5 10.2-7.5 10.2z" />
  </svg>
);
type Data = { enabled: boolean; audience?: { count: number; avg: number | null; dist: number[]; unverified?: number }; reviews?: Review[]; tags?: { tag: string; n: number; tone: string }[]; app?: { count: number; avg: number } | null };

/** A round avatar with the reviewer's first letter; its colour is fixed per reviewer, so the same person looks the same everywhere. */

/**
 * "IFFK audience" block on the film page: the score and spread from festival-goers' public reviews, your own take,
 * and others' reviews. Every number here comes from reviews, never from usage data.
 * Without the backend (or offline) it is just "Your take": your rating and private thoughts.
 */
export function AudienceReviews({ slug, title }: { slug: string; title: string }) {
  const [data, setData] = useState<Data | null | undefined>(undefined);
  const [showAll, setShowAll] = useState(false);
  const [reported, setReported] = useState<Set<string>>(new Set());
  const [liked, setLiked] = useState<Record<string, 1>>({});
  const [sharing, setSharing] = useState<Review | null>(null);
  // a shared link to one review (…/film/x/#review-123): that review comes first, and the page goes to it once loaded
  const [target, setTarget] = useState<string | null>(null);
  useEffect(() => { const m = location.hash.match(/^#review-(\w+)$/); if (m) { setTarget(m[1]); track("shareopen", slug, m[1]); } }, [slug]);
  const [likeN, setLikeN] = useState<Record<string, number>>({}); // counts just returned by the server
  useEffect(() => { setLiked(readLikes()); setLikeN(readCounts()); }, []);
  const like = async (r: Review) => {
    const on = !liked[r.id];
    const next = { ...liked }; if (on) next[r.id] = 1; else delete next[r.id];
    setLiked(next); try { localStorage.setItem(LIKES_KEY, JSON.stringify(next)); } catch {}
    const before = likeN[r.id] ?? r.likes ?? 0;
    setLikeN((m) => ({ ...m, [r.id]: Math.max(0, before + (on ? 1 : -1)) })); // shown at once; corrected by the reply
    const res = await fetch("/api/reviews/like/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ d: deviceId(), id: r.id, like: on }) }).catch(() => null);
    const d = res ? await res.json().catch(() => null) : null;
    if (res?.ok && d) { setLikeN((m) => ({ ...m, [r.id]: d.likes })); saveCount(r.id, d.likes); }
    else {
      setLiked(liked); try { localStorage.setItem(LIKES_KEY, JSON.stringify(liked)); } catch {}
      setLikeN((m) => ({ ...m, [r.id]: before }));
      toast(d?.error ?? "Couldn’t save your like. Try again when you’re online.");
    }
  };
  const mine = useStore((s) => s.me?.reviews?.[slug]);
  const myStars = useStore((s) => s.list[slug]?.stars);
  const account = useStore((s) => s.me?.account);
  const trust = useStore((s) => s.trust);

  const load = useCallback(async () => {
    if (!(await backendEnabled())) return setData({ enabled: false });
    try { setData(await (await fetch(`/api/reviews/?slug=${encodeURIComponent(slug)}`)).json()); } catch { setData({ enabled: false }); }
  }, [slug]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!target || !data) return;
    const t = setTimeout(() => {
      const el = document.getElementById(`review-${target}`);
      if (!el) return;
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      el.classList.add("flash");
      setTimeout(() => el.classList.remove("flash"), 2600);
    }, 150);
    return () => clearTimeout(t);
  }, [target, data]);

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
  // reviews from reviewers you trust come first (sorted here, on the phone: no extra work for the server)
  const isTrusted = (r: Review) => !!r.rid && !!trust?.[r.rid] && !trust[r.rid].off;
  const reviews = (data.reviews ?? []).filter((r) => !(mine?.id && r.id === mine.id)).sort((a, b) => Number(b.id === target) - Number(a.id === target) || Number(isTrusted(b)) - Number(isTrusted(a)) || (b.likes ?? 0) - (a.likes ?? 0));
  const shown = showAll ? reviews : reviews.slice(0, 5);
  const max = Math.max(1, ...a.dist);

  const report = async (id: string) => {
    const st = await backendStatus();
    if (st.google && !account) return toast("Sign in with Google in your Profile to report reviews.");
    const r = await fetch("/api/reviews/report/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ d: deviceId(), id }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (!r?.ok) {
      if (d?.code === "signin") actions.setAccount(null);
      return toast(d?.error || "Couldn’t send the report. Check your connection and try again.");
    }
    setReported(new Set([...reported, id]));
    toast("Thanks. We’ll take a look.");
  };

  return (
    <section className="block" aria-labelledby="aud-h" id="audience">
      <h2 id="aud-h">IFFK audience</h2>
      {a.count > 0 ? (
        <div className="aud">
          <div className="aud-score">
            <b>{a.avg!.toFixed(1)}<i className="outof">/5</i></b><Stars value={a.avg!} />
            <small>from {a.count} verified review{a.count === 1 ? "" : "s"}</small>
          </div>
          <div className="aud-dist" role="img" aria-label={`Ratings: ${a.dist.map((n, i) => `${i + 1} star ${n}`).join(", ")}`}>
            {[5, 4, 3, 2, 1].map((s) => (
              <div key={s} className="aud-row"><span>{s}</span><div className="bar"><i style={{ width: `${(a.dist[s - 1] / max) * 100}%` }} /></div><em>{a.dist[s - 1]}</em></div>
            ))}
          </div>
        </div>
      ) : <p style={{ color: "var(--kasavu-dim)" }}>{a.unverified ? `No verified reviews yet, so there’s no score. ${a.unverified} unverified review${a.unverified === 1 ? " is" : "s are"} listed below.` : myStars ? "No other festival-goers have reviewed it yet." : "No festival-goers have reviewed it in the app yet."}</p>}
      {data.app && (
        <p className="appscore" title="Stars people give when they mark the film as seen. Not verified, so they're kept apart from the score above.">
          <b>★ {data.app.avg.toFixed(1)}/5</b> from {data.app.count} private star ratings by app users <span>(not verified)</span>
        </p>
      )}
      {a.count > 0 && !!a.unverified && <p className="note" style={{ marginTop: 6 }}>{a.unverified} unverified review{a.unverified === 1 ? " isn’t" : "s aren’t"} counted in this score.</p>}
      {!!data.tags?.length && (
        <div className="aud-tags">
          <span>Festival-goers say</span>
          <div className="htags">{data.tags.map((t) => <span key={t.tag} className={`htag ${t.tone}`}>#{t.tag}<em>{t.n}</em></span>)}</div>
        </div>
      )}

      <YourTake slug={slug} title={title} />

      {shown.map((r) => (
        <article key={r.id} id={`review-${r.id}`} className="areview">
          <header>
            <Avatar name={r.name} seed={r.rid ?? r.name} src={photoSrc(r.rid, r.av)} />
            <span className="rvwho">
              {(() => {
                // the tick stays glued to the last word of the name, so it never sits alone on a line
                const words = r.name.trim().split(/\s+/), last = words.pop();
                const inner = <>{words.length ? words.join(" ") + " " : ""}<span className="nowrap">{last}{r.verified && <>{" "}<VerifiedTick /></>}</span></>;
                return r.rid ? <Link prefetch={false} href={`/reviewer/?id=${r.rid}`} className="rvname press">{inner}</Link> : <b>{inner}</b>;
              })()}
              {isTrusted(r) && <span className="trustedtag">Trusted</span>}
              {r.verified === false && <span className="unverified" title="Posted without Google sign-in. Not counted in the review score.">Unverified</span>}
            </span>
            <Stars value={r.stars} />
          </header>
          <p><TagText text={r.body} /></p>
          <footer>
            <small>{when(r.ts)}{r.edited ? ", edited" : ""}</small>
            <button className={`likebtn press${liked[r.id] ? " on" : ""}`} aria-pressed={!!liked[r.id]} aria-label={liked[r.id] ? "Unlike this review" : "Like this review"} onClick={() => like(r)}>
              <Heart on={!!liked[r.id]} /><span>{liked[r.id] ? "Liked" : "Like"}</span>{(likeN[r.id] ?? r.likes ?? 0) > 0 && <b>{likeN[r.id] ?? r.likes}</b>}
            </button>
            <button className="linkbtn press" style={{ fontWeight: 500 }} onClick={() => setSharing(r)}>Share</button>
            {reported.has(r.id) ? <small>Reported</small> : <button className="linkbtn press" style={{ fontWeight: 500, color: "var(--kasavu-faint)" }} onClick={() => report(r.id)}>Report</button>}
          </footer>
        </article>
      ))}
      {shown.some((r) => r.rid) && !shown.some(isTrusted) && <p className="note" style={{ marginTop: 8 }}>Tap a verified reviewer’s name to see all their reviews. Trust the ones you agree with and their reviews show first on every film.</p>}
      {shown.some((r) => r.verified === false) && <p className="note" style={{ marginTop: 8 }}>Reviews with a blue tick are from people signed in with Google. Unverified reviews were posted without signing in: they’re shown, but don’t count towards the review score above.</p>}
      {reviews.length > shown.length && <button className="linkbtn press" onClick={() => setShowAll(true)}>All {reviews.length} reviews</button>}
      {!reviews.length && !mine && <p className="note" style={{ marginTop: 10 }}>No reviews from festival-goers yet.</p>}
      {sharing && <ShareReviewSheet slug={slug} open onClose={() => setSharing(null)} review={sharing} />}
    </section>
  );
}
