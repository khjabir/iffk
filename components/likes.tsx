"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { FILMS, BY_SLUG } from "@/lib/data";
import { likesSeen, markLikesSeen, refreshLikes, useMyLikes, LIKES_FRESH_SOON } from "@/lib/likes";
import { checkReplies, markRepliesSeen, refreshReplies, replyKey, sendAnswer, useReplies, type Reply } from "@/lib/replies";
import { useStore } from "@/lib/store";
import { backendStatus } from "@/lib/track";
import { Stars } from "./rate";
import { Poster, toast } from "./ui";
import { GoogleButton, syncReviewer } from "./google";
import { ProfileButton } from "./profile";
import { TakeSheet } from "./take";

export const HeartIcon = ({ on, size = 18 }: { on?: boolean; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round">
    <path d="M12 20.5s-7.5-4.4-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.8-7.5 10.2-7.5 10.2z" />
  </svg>
);

/**
 * The heart next to the profile icon. Shows instantly from what's saved on the phone, with a count of likes that
 * arrived since you last looked; the saved counts are refreshed in the background when the app opens or comes
 * back to the front, at most every 5 minutes, and only if you have reviews.
 */
export function LikesButton({ size = 38 }: { size?: number }) {
  const { fresh: likes, total } = useMyLikes();
  const { unseen: replies } = useReplies();
  useEffect(() => {
    refreshLikes(); checkReplies();
    const back = () => { if (document.visibilityState === "visible") { refreshLikes(); checkReplies(); } };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);
  const fresh = likes + replies;
  const label = [likes ? `${likes} new ${likes === 1 ? "like" : "likes"} on your reviews` : "", replies ? `${replies} new ${replies === 1 ? "reply" : "replies"} to your feedback` : ""].filter(Boolean).join(", ") || "Likes on your reviews";
  return (
    <Link href={replies && !likes ? "/likes/#replies" : "/likes/"} className={`avatar-btn likes-btn press${total || replies ? " has" : ""}`} aria-label={label} prefetch={false} style={{ width: size, height: size }}>
      <HeartIcon on={total > 0} size={size * 0.47} />
      {fresh > 0 && <b className="likes-badge" key={fresh}>{fresh > 99 ? "99+" : fresh}</b>}
    </Link>
  );
}

const KIND_LABEL = { idea: "Your suggestion", problem: "Your problem report", love: "Your note", note: "Your reply to the developer’s note" } as const;

/** Replies from the app's makers to feedback you sent: a separate list below your likes. */
function Replies() {
  const { list, seen } = useReplies();
  const [before, setBefore] = useState<string[] | null>(null); // unread when you opened the page: stays highlighted
  useEffect(() => {
    refreshReplies().finally(() => {
      setBefore((b) => b ?? [...seen]);
      markRepliesSeen();
      if (location.hash === "#replies") requestAnimationFrame(() => document.getElementById("replies")?.scrollIntoView({ block: "start" }));
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!list.length) return null;
  return (
    <section id="replies" className="replies" aria-label="Replies to your feedback">
      <h2 className="group-title">Replies to your feedback</h2>
      {list.map((x) => <Conversation key={x.id} x={x} fresh={before ? !before.includes(replyKey(x)) : false} />)}
      <p className="note replies-foot">For something new, use <Link href="/profile/#feedback" prefetch={false} className="linkbtn">Feedback</Link> on your profile.</p>
    </section>
  );
}

/** One conversation: what you sent, the team's replies and your answers in order, and a box to answer again. */
function Conversation({ x, fresh }: { x: Reply; fresh: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const msgs = [{ w: "team" as const, b: x.reply, t: x.at }, ...(x.thread ?? [])];
  const lastTeam = msgs.map((m) => m.w).lastIndexOf("team");
  const send = async () => {
    const v = text.trim();
    if (v.length < 2) return;
    setBusy(true);
    const err = await sendAnswer(x.id, v);
    setBusy(false);
    if (err) { toast(err); return; }
    setText(""); setOpen(false); toast("Sent to the team");
  };
  return (
    <article className={`reply-item${fresh ? " new" : ""}`}>
      {x.body && <blockquote><small>{KIND_LABEL[x.kind] ?? "You wrote"}, {ago(Date.parse(x.ts))}</small>{x.body}</blockquote>}
      {msgs.map((m, i) => (
        <div key={i} className={m.w === "team" ? "reply-body" : "reply-mine"}>
          <small>{m.w === "team" ? <b>IFFK planner team</b> : "You"}, {ago(Date.parse(m.t))}{fresh && i === lastTeam && <em>New</em>}</small>
          <p>{m.b}</p>
        </div>
      ))}
      {open ? (
        <div className="reply-form">
          <textarea rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Your reply to the team" aria-label="Your reply to the team" autoFocus />
          <div className="reply-acts">
            <button className="btn primary press" onClick={send} disabled={busy || text.trim().length < 2}>{busy ? "Sending…" : "Send"}</button>
            <button className="linkbtn press" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      ) : <button className="linkbtn press reply-open" onClick={() => setOpen(true)}>Reply</button>}
    </article>
  );
}

/** Top-right corner of Home and My festival: likes, then profile. */
export function HeaderActions() {
  return <div className="hdr-actions"><LikesButton /><ProfileButton /></div>;
}

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
};

/** Films you've marked seen but haven't reviewed, newest first: the easiest reviews to write next. */
function useToReview(n = 3) {
  const list = useStore((s) => s.list);
  const mine = useStore((s) => s.me?.reviews);
  return FILMS.filter((f) => list[f.s]?.pick === "seen" && !mine?.[f.s]).sort((a, b) => (list[b.s].u ?? list[b.s].added) - (list[a.s].u ?? list[a.s].added)).slice(0, n);
}

function ToReview({ title }: { title: string }) {
  const films = useToReview();
  const [open, setOpen] = useState<string | null>(null);
  if (!films.length) return null;
  return (
    <>
      <h2 className="group-title">{title}</h2>
      <div className="likes-todo">
        {films.map((f) => (
          <div key={f.s} className="likes-todo-row">
            <Link href={`/film/${f.s}/`} prefetch={false} className="likes-todo-film press"><Poster f={f} width={40} noMark /><b>{f.t}</b></Link>
            <button className="btn quiet press" onClick={() => setOpen(f.s)}>Review</button>
          </div>
        ))}
      </div>
      {open && <TakeSheet slug={open} title={BY_SLUG[open]?.t ?? open} open onClose={() => setOpen(null)} />}
    </>
  );
}

/** The Likes page: how your reviews are landing, or an invitation to start writing them. */
export function LikesPage() {
  const me = useStore((s) => s.me);
  const reviews = me?.reviews ?? {};
  const signedIn = !!me?.account;
  const { list, total, at } = useMyLikes();
  const [google, setGoogle] = useState<string | null | undefined>(undefined);
  const [on, setOn] = useState<boolean | null>(null);
  // which likes were new when you opened the page, kept so they stay highlighted after the heart's count clears
  const [before, setBefore] = useState<Record<string, number> | null>(null);
  const [loading, setLoading] = useState(true);
  const toReviewN = useToReview().length;

  useEffect(() => {
    setBefore(likesSeen());
    backendStatus().then((s) => {
      setOn(s.enabled); setGoogle(s.google);
      if (!s.enabled) { setLoading(false); return; }
      // your reviews first (a new phone may not know them yet), then their likes
      syncReviewer().catch(() => {}).then(() => refreshLikes(LIKES_FRESH_SOON)).finally(() => { setLoading(false); markLikesSeen(); });
    });
  }, []);

  const mineList = Object.entries(reviews).filter(([, r]) => r.id && (signedIn || r.verified === false || !google));
  const ids = new Set(mineList.map(([, r]) => r.id));
  const counts = list.filter((x) => ids.has(x.id) && BY_SLUG[x.slug]);
  const liked = counts.filter((x) => x.likes > 0).sort((a, b) => b.last - a.last);
  const quiet = counts.filter((x) => x.likes === 0);
  const pending = Object.entries(reviews).filter(([, r]) => r.status === "pending").length;
  const newN = (x: { id: string; likes: number }) => (before ? Math.max(0, x.likes - (before[x.id] ?? 0)) : 0);
  const freshTotal = liked.reduce((a, x) => a + newN(x), 0);
  const shownTotal = counts.reduce((a, x) => a + x.likes, 0);

  if (on === false) return <div className="empty"><h2>Likes are unavailable</h2><p>Reviews and likes need a connection to the festival server. Try again when you’re online.</p></div>;

  // not signed in, and nothing posted from this phone either: invite
  if (google && !signedIn && !mineList.length) {
    return (
      <>
        <section className="likes-invite">
          <div className="likes-invite-mark" aria-hidden><HeartIcon on size={34} /></div>
          <h2>Write reviews other delegates love</h2>
          <p>Sign in with Google, then review the films you’ve seen. Every time someone likes one of your reviews, it shows up here and on the heart at the top of the app.</p>
          <ul>
            <li>Your reviews get a blue verified tick and count towards each film’s score.</li>
            <li>Your shortlist, ratings and notes sync to every phone you sign in on.</li>
            <li>Only your reviewer name is shown, never your email. Likes are anonymous.</li>
          </ul>
          {google && <div className="likes-invite-btn"><GoogleButton clientId={google} /></div>}
        </section>
        <Replies />
        <ToReview title="Seen these? Start with one" />
      </>
    );
  }

  if (google === undefined || (loading && !at)) return <p className="note" style={{ padding: "24px var(--pad)" }}>Loading…</p>;

  if (!mineList.length) {
    return (
      <>
        <div className="empty">
          <div className="likes-invite-mark" aria-hidden><HeartIcon size={34} /></div>
          <h2>No reviews yet</h2>
          <p>{pending ? "Your review is waiting for a quick check. Once it’s up, likes on it show here." : "Review a film you’ve seen, and likes from other delegates show up here."}</p>
          {!toReviewN && <Link href="/list/?show=seen" prefetch={false} className="btn primary press">Films I’ve seen</Link>}
        </div>
        <Replies />
        <ToReview title="Films you’ve seen" />
      </>
    );
  }

  return (
    <>
      <section className="likes-sum">
        <div className="likes-sum-n"><HeartIcon on size={26} /><b>{shownTotal}</b></div>
        <div>
          <p className="likes-sum-t">{shownTotal === 1 ? "like" : "likes"} on your {mineList.length === 1 ? "review" : `${mineList.length} reviews`}</p>
          <p className="likes-sum-s">{freshTotal ? `${freshTotal} new since you last looked` : total ? "Nothing new since you last looked" : "No likes yet. They show up here as they come in."}</p>
        </div>
      </section>
      {!signedIn && google && (
        <div className="likes-nudge">
          <p>Your reviews are <b>unverified</b>. Sign in with Google so future reviews get the blue tick and count towards the score.</p>
          <GoogleButton clientId={google} />
        </div>
      )}

      {liked.length > 0 && (
        <div className="likes-list">
          {liked.map((x) => {
            const f = BY_SLUG[x.slug];
            const r = reviews[x.slug];
            const n = newN(x);
            return (
              <Link key={x.id} href={`/film/${x.slug}/#audience`} prefetch={false} className={`likes-item press${n ? " new" : ""}`}>
                <Poster f={f} width={46} noMark />
                <div className="likes-item-main">
                  <b>{f.t}</b>
                  {r && <span className="likes-item-stars"><Stars value={r.stars} /></span>}
                  {r && <p>{r.body}</p>}
                  <small>Last liked {ago(x.last)}</small>
                </div>
                <div className="likes-item-n">
                  <span><HeartIcon on size={15} />{x.likes}</span>
                  {n > 0 && <em>+{n} new</em>}
                </div>
              </Link>
            );
          })}
        </div>
      )}
      {quiet.length > 0 && (
        <p className="note likes-quiet">
          {liked.length ? "No likes yet on " : "Your reviews of "}
          {quiet.map((x, i) => (
            <span key={x.id}>{i ? (i === quiet.length - 1 ? " and " : ", ") : ""}<Link href={`/film/${x.slug}/`} prefetch={false}>{BY_SLUG[x.slug].t}</Link></span>
          ))}
          {liked.length ? "." : " haven’t been liked yet. Reviews that say why a film works (or doesn’t) tend to get liked."}
        </p>
      )}
      <Replies />
      <ToReview title="Seen these? Review them too" />
      <p className="note likes-foot">Likes are anonymous: you see how many, not who. Counts update every few minutes.</p>
    </>
  );
}
