"use client";
import { Stars } from "./rate";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { actions, useStore } from "@/lib/store";
import { backendEnabled, backendStatus, deviceId } from "@/lib/track";
import { toast } from "./ui";
import { TagText, YourTake } from "./take";
import { VerifiedTick } from "./verified";

type Review = { id: string; name: string; stars: number; body: string; ts: string; edited?: boolean; verified?: boolean; rid?: string };
type Data = { enabled: boolean; audience?: { count: number; avg: number | null; dist: number[]; unverified?: number }; reviews?: Review[]; tags?: { tag: string; n: number; tone: string }[]; app?: { count: number; avg: number } | null };

/** A round avatar with the reviewer's first letter; its colour is fixed per reviewer, so the same person looks the same everywhere. */
const TINTS = ["#e2a43a", "#9fd0ab", "#e3a197", "#9fb8e0", "#d6b3e6", "#e8c97a", "#8fd3cf"];
export function Avatar({ name, seed, size = 30 }: { name: string; seed: string; size?: number }) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const letter = [...name.trim()][0]?.toUpperCase() || "?";
  return <span className="ravatar" aria-hidden style={{ width: size, height: size, fontSize: size * 0.46, color: TINTS[h % TINTS.length] }}>{letter}</span>;
}

const when = (iso: string) => {
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days < 1) return "today";
  if (days < 2) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
};

/**
 * "IFFK audience" block on the film page: the score and spread from festival-goers' public reviews, your own take,
 * and others' reviews. Every number here comes from reviews, never from usage data.
 * Without the backend (or offline) it is just "Your take": your rating and private thoughts.
 */
export function AudienceReviews({ slug, title }: { slug: string; title: string }) {
  const [data, setData] = useState<Data | null | undefined>(undefined);
  const [showAll, setShowAll] = useState(false);
  const [reported, setReported] = useState<Set<string>>(new Set());
  const mine = useStore((s) => s.me?.reviews?.[slug]);
  const myStars = useStore((s) => s.list[slug]?.stars);
  const account = useStore((s) => s.me?.account);
  const trust = useStore((s) => s.trust);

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
  // reviews from reviewers you trust come first (sorted here, on the phone: no extra work for the server)
  const isTrusted = (r: Review) => !!r.rid && !!trust?.[r.rid] && !trust[r.rid].off;
  const reviews = (data.reviews ?? []).filter((r) => !(mine?.id && r.id === mine.id)).sort((a, b) => Number(isTrusted(b)) - Number(isTrusted(a)));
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
        <article key={r.id} className="areview">
          <header>
            <Avatar name={r.name} seed={r.rid ?? r.name} />
            <span className="rvwho">
              {r.rid ? <Link prefetch={false} href={`/reviewer/?id=${r.rid}`} className="rvname press">{r.name}</Link> : <b>{r.name}</b>}
              {r.verified && <VerifiedTick />}
              {isTrusted(r) && <span className="trustedtag">Trusted</span>}
              {r.verified === false && <span className="unverified" title="Posted without Google sign-in. Not counted in the review score.">Unverified</span>}
            </span>
            <Stars value={r.stars} />
          </header>
          <p><TagText text={r.body} /></p>
          <footer>
            <small>{when(r.ts)}{r.edited ? ", edited" : ""}</small>
            {reported.has(r.id) ? <small>Reported</small> : <button className="linkbtn press" style={{ fontWeight: 500, color: "var(--kasavu-faint)" }} onClick={() => report(r.id)}>Report</button>}
          </footer>
        </article>
      ))}
      {shown.some((r) => r.rid) && !shown.some(isTrusted) && <p className="note" style={{ marginTop: 8 }}>Tap a verified reviewer’s name to see all their reviews. Trust the ones you agree with and their reviews show first on every film.</p>}
      {shown.some((r) => r.verified === false) && <p className="note" style={{ marginTop: 8 }}>Reviews with a blue tick are from people signed in with Google. Unverified reviews were posted without signing in: they’re shown, but don’t count towards the review score above.</p>}
      {reviews.length > shown.length && <button className="linkbtn press" onClick={() => setShowAll(true)}>All {reviews.length} reviews</button>}
      {!reviews.length && !mine && <p className="note" style={{ marginTop: 10 }}>No reviews from festival-goers yet.</p>}
    </section>
  );
}
