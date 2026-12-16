"use client";
import Link from "next/link";
import { useMyLikes } from "@/lib/likes";
import { useEffect, useRef, useState } from "react";
import { actions, useStore, type MyReview } from "@/lib/store";
import { analyticsOff, backendStatus, deviceId, track } from "@/lib/track";
import { canPostReview, type GateResult } from "@/lib/gate";
import { GoogleButton } from "./google";
import { deletePublicReview } from "@/lib/myreviews";
import { SCHEDULE } from "@/lib/data";
import { fmtOpen, reviewsOpenAt } from "@/lib/reviewwindow";
import { TAGS_BY_STARS, TAG_INFO, extractTags } from "@/lib/tags";
import { Sheet, toast } from "./ui";
import { StarPicker, Stars, rateFeedback } from "./rate";
import { fmtStars } from "@/lib/stars";
import { VerifiedTick } from "./verified";
import { Avatar, photoSrc, when } from "./avatar";
import { WatchedPicker } from "./watched";
import dynamic from "next/dynamic";
const ShareReviewSheet = dynamic(() => import("./sharereview").then((m) => m.ShareReviewSheet), { ssr: false });

/** Review text with the suggested hashtags highlighted. */
export function TagText({ text }: { text: string }) {
  return <>{text.split(/(#[A-Za-z]+)/g).map((part, i) => (part.startsWith("#") && TAG_INFO[part.slice(1).toLowerCase()] ? <span key={i} className={`htag-in ${TAG_INFO[part.slice(1).toLowerCase()].tone}`}>{part}</span> : part))}</>;
}

/**
 * One place for everything you think about a film you've seen: your rating, your words,
 * and whether those words stay private or appear as a public IFFK audience review.
 * Opened from the Seen button and from the "Your take" card on the film page.
 */
export function TakeSheet({ slug, title, open, onClose }: { slug: string; title: string; open: boolean; onClose: () => void }) {
  const e = useStore((s) => s.list[slug]);
  const me = useStore((s) => s.me);
  const learning = useStore((s) => s.taste?.learn !== false);
  const mine = me?.reviews?.[slug];
  const [canShare, setCanShare] = useState(false);
  const [google, setGoogle] = useState<string | null>(null);
  const [gate, setGate] = useState<GateResult | null>(null);
  const [text, setText] = useState("");
  const [share, setShare] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const startText = useRef("");
  const startStars = useRef(0);

  useEffect(() => {
    if (!open) return;
    const t = e?.note || mine?.body || "";
    startText.current = t;
    startStars.current = e?.stars ?? 0;
    setText(t);
    setShare(!!mine || me?.pub !== false); // public by default; private only if you chose that before
    setName("");
    setErr(null);
    setConfirmDel(false);
    backendStatus().then((st) => {
      setCanShare(st.enabled);
      setGoogle(st.google);
      if (!st.enabled) return;
      // with Google sign-in on, every public review comes from a signed-in account, and those can be posted any time
      // (people may have seen the film elsewhere). Without sign-in, reviews open only after the film has screened;
      // the server enforces the same rule.
      const at = st.gate && !st.google ? reviewsOpenAt(slug, SCHEDULE) : null;
      if (at && Date.now() < at.getTime()) {
        const fromScreening = SCHEDULE.published && SCHEDULE.screenings.some((x) => x.slug === slug);
        setGate({ ok: false, reason: "closed", message: fromScreening
          ? `Public reviews for this film open at ${fmtOpen(at)}, an hour after its first screening, so every review comes from someone who has seen it. You can rate it and keep private notes now.`
          : `Public reviews open when the festival starts, at ${fmtOpen(at)}. You can rate films and keep private notes now.` });
        return;
      }
      // with Google sign-in, an account is the check: post from a phone or a computer. Without it, phones only.
      if (st.google) setGate({ ok: true }); else canPostReview().then(setGate);
      // reviewers from before names existed (or on a new phone): fetch the name the server already has
      if (!me?.name && (!st.google || me?.account)) fetch(`/api/reviewer/?d=${deviceId()}`).then((r) => r.json()).then((d) => d.name && actions.setReviewer(d.name, d.canRename)).catch(() => {});
    });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const sharing = canShare && share && gate?.ok === true;
  const postable = text.trim().length >= 10; // a review needs at least a sentence; a bare rating is saved privately
  // sign-in is asked for only once there is something to post; people can also post without it (shown as Unverified)
  const [noSignIn, setNoSignIn] = useState(false);
  const needsSignIn = sharing && !!google && !me?.account && !noSignIn && mine?.verified !== false && (postable || !!mine);
  // posting (or editing, deleting) as unverified: chosen just now, or an unverified review that's already yours
  const posterUnverified = !me?.account && (noSignIn || mine?.verified === false);

  // only an explicit switch-off (on a phone that can post) removes a public review; editing elsewhere never does
  const removing = canShare && gate?.ok === true && !share && !!mine;
  // a public review can be edited once; the earlier version is kept and the review shows "edited"
  const editsLeft = mine ? Math.max(0, 1 - (mine.edits ?? 0)) : 1;
  const unchanged = !!mine && text.trim() === mine.body.trim() && (e?.stars ?? 0) === mine.stars;
  // suggest the Google account's name for a first review
  useEffect(() => { if (open && !name && me?.account?.name) setName(me.account.name); }, [open, me?.account?.name]); // eslint-disable-line react-hooks/exhaustive-deps
  const stars = e?.stars ?? 0;
  const used = extractTags(text);
  const byStars = stars ? TAGS_BY_STARS[Math.min(5, Math.max(1, Math.round(stars)))] ?? [] : []; // nearest whole star, so 3.75 suggests 4-star tags
  const suggestions = stars ? [...byStars, ...used.filter((t) => !byStars.includes(t))] : used;
  const toggleTag = (t: string) => {
    if (used.includes(t)) setText(text.replace(new RegExp(`(^|\\s)#${t}(?![A-Za-z])`, "i"), "$1").replace(/[ \t]{2,}/g, " ").replace(/^ +/, ""));
    else { const base = text.replace(/\s+$/, ""); setText(base ? `${base} #${t} ` : `#${t} `); }
  };
  // hashtags (only the suggested ones, never your words) go into festival trends when you save
  const sendTags = (finalText: string) => {
    const tags = extractTags(finalText), before = extractTags(startText.current);
    if (tags.join() !== before.join() || (tags.length && stars !== startStars.current)) track("tags", slug, tags.join(","), stars || null);
  };

  // Closing without pressing the button never loses what you typed: it is kept as your private note.
  const dismiss = () => {
    if (text !== startText.current) { actions.setNote(slug, text); sendTags(text); }
    onClose();
  };

  // chosen = you switched sharing off yourself, so it stays off next time; a rating saved without words doesn't count
  const savePrivately = async (chosen = true) => {
    actions.setNote(slug, text);
    sendTags(text);
    if (canShare && chosen) actions.setShareDefault(false);
    if (removing) {
      setBusy(true);
      const r = await fetch("/api/reviews/", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ d: deviceId(), slug, ...(posterUnverified ? { unverified: true } : {}) }) }).catch(() => null);
      setBusy(false);
      if (!r?.ok) {
        if (r?.status === 401) actions.setAccount(null);
        return setErr(r?.status === 401 ? "Sign in with Google again to remove your public review. Your words are saved on this device." : "Couldn’t remove the public review. Check your connection and try again.");
      }
      actions.removeMyReview(slug);
      toast("Saved privately. Your public review was removed.");
    } else {
      toast(stars ? rateFeedback(stars, learning) : "Saved");
    }
    onClose();
  };

  const post = async () => {
    setErr(null);
    if (!stars) return setErr("Pick a star rating.");
    if (!me?.name && name.trim().length < 2) return setErr("Add your name (at least 2 characters).");
    if (text.trim().length < 10) return setErr("Write at least a sentence to share it as a review.");
    setBusy(true);
    try {
      const r = await fetch("/api/reviews/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ d: deviceId(), slug, name: me?.name ?? name.trim(), stars, body: text.trim(), ...(posterUnverified ? { unverified: true } : {}) }) });
      const d = await r.json().catch(() => ({}));
      if (r.status === 401 && d.code === "signin") { actions.setAccount(null); throw new Error("Your Google sign-in has ended. Sign in again to post."); }
      if (d.code === "closed" && d.opensAt) throw new Error(`Public reviews for this film open at ${fmtOpen(new Date(d.opensAt))}. Your words are saved on this device.`);
      if (!r.ok || !d.ok) throw new Error(d.error || "Couldn’t post the review. Check your connection and try again.");
      const mr: MyReview = { id: d.review.id, name: d.review.name, stars: d.review.stars, body: d.review.body, ts: Date.now(), status: d.review.status, edits: Number(d.review.edits ?? 0), verified: !!d.review.verified };
      actions.setNote(slug, mr.body);
      actions.saveMyReview(slug, mr);
      actions.setReviewer(mr.name, me?.canRename ?? true);
      actions.setShareDefault(true);
      sendTags(mr.body);
      toast(d.review.status === "pending" ? "Sent. It appears after a quick check by the organisers." : d.review.status === "hidden" ? "Saved. This review is hidden by the organisers." : mine ? "Review updated" : "Review posted");
      onClose();
    } catch (x) {
      // keep the words safe on the device even if posting failed
      actions.setNote(slug, text);
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={dismiss} title={stars || text || mine ? "Your take" : "How was it?"}>
      <div style={{ padding: "0 var(--pad)" }} className="reviewform">
        <p style={{ color: "var(--kasavu-dim)", marginBottom: 14 }}>{title}</p>
        <WatchedPicker slug={slug} title={title} compact />
        <StarPicker value={e?.stars} onChange={(n) => actions.setStars(slug, n)} size={38} />
        <p className="note" style={{ marginTop: 8 }}>
          {learning ? "Your rating teaches your match scores: high ratings lift similar films, low ratings push them down." : "Ratings won’t affect match scores while “Learn from my list” is off in Your taste."}
        </p>

        <div className="tagpick">
          <span className="tagpick-h">{stars ? "Quick tags" : "Quick tags appear when you pick a rating"}</span>
          {suggestions.length > 0 && (
            <div className="htags" role="group" aria-label="Suggested hashtags">
              {suggestions.map((t) => (
                <button key={t} className={`htag press ${TAG_INFO[t.toLowerCase()].tone}`} aria-pressed={used.includes(t)} onClick={() => toggleTag(t)}>#{t}</button>
              ))}
            </div>
          )}
        </div>

        <label>Your thoughts <small>optional</small>
          <textarea className="notes" value={text} onChange={(ev) => setText(ev.target.value)} maxLength={1500} rows={4}
            placeholder="What stayed with you, what didn’t work, who should see it…" />
          {sharing && <small style={{ textAlign: "right" }}>{text.length}/1500</small>}
        </label>

        {canShare && gate && !gate.ok && (
          <div className="sharerow blocked">
            <div><b>{gate.reason === "closed" ? "Public reviews aren’t open yet" : "Public reviews are phone-only"}</b><small>{gate.message}</small></div>
          </div>
        )}
        {canShare && gate?.ok && (
          <div className="sharerow">
            <div>
              <b>Share as a public review</b>
              <small>{sharing ? "Appears on this film’s page under your name." : "Private for now. Share it to help other festival-goers pick their films."}</small>
            </div>
            <button className="switch press" role="switch" aria-checked={share} aria-label="Share as a public review" onClick={() => setShare(!share)} />
          </div>
        )}
        {needsSignIn && (
          <div className="signin-box">
            <b>Sign in once to post your review</b>
            <small>Signed-in reviews get a blue verified tick <VerifiedTick size={13} /> and count towards the film’s score. Nothing is posted to Google, and your email stays private.</small>
            <GoogleButton clientId={google!} />
            <button className="linkbtn press" style={{ marginTop: 12 }} onClick={() => setNoSignIn(true)}>Post without signing in (shown as Unverified)</button>
            <button className="linkbtn press" style={{ marginTop: 8, color: "var(--kasavu-faint)" }} onClick={() => savePrivately(false)}>Not now, just save it on this phone</button>
          </div>
        )}
        {sharing && noSignIn && !me?.account && !mine && (postable || !!mine) && <p className="note" style={{ marginBottom: 8 }}>Your review will show as <b>Unverified</b>. Sign in with Google any time in Profile to get the blue tick on future reviews.</p>}
        {sharing && !needsSignIn && (postable || !!mine) && (me?.name
          ? <p className="postas">Posting as <b>{me.name}</b>.{me.canRename !== false ? " You can change your name later, in your Profile." : ""}</p>
          : (
            <label>Your name <small>shown on all your reviews</small>
              <input value={name} onChange={(ev) => setName(ev.target.value)} maxLength={40} autoComplete="nickname" placeholder="e.g. Anjali from Kochi" />
              <small>All your reviews appear under this name. You can change it later, in your Profile.</small>
            </label>
          ))}
        {removing && <p className="formerr">Saving will remove your public review. Your rating and words stay on this device.</p>}
        {mine && gate && !gate.ok && <p className="note" style={{ marginTop: 10 }}>Your public review stays as it is. To edit it, open this film on your phone, or sign in.</p>}

        {err && <p className="formerr" role="alert">{err}</p>}
        {needsSignIn ? null : sharing && !postable && !mine
          ? <>
              <button className="btn primary block press" disabled={busy} onClick={() => savePrivately(false)}>{stars ? "Save rating" : "Save"}</button>
              <p className="note" style={{ marginTop: 8 }}>Write a sentence or two above to post it as a public review.</p>
            </>
          : sharing
          ? <button className="btn primary block press" disabled={busy || (!!mine && (unchanged || !editsLeft))} onClick={post}>
              {busy ? "Posting…" : !mine ? "Post review" : !editsLeft ? "Already edited once" : unchanged ? "No changes to post" : "Update review"}
            </button>
          : <button className="btn primary block press" disabled={busy} onClick={() => savePrivately()}>{removing ? "Save privately" : "Save"}</button>}
        {mine && (confirmDel ? (
          <div className="confirm-del" role="alert">
            <p>Delete your public review? It’s removed for everyone. Your rating and words stay on this device.</p>
            <div>
              <button className="btn quiet press" disabled={busy} onClick={() => setConfirmDel(false)}>Keep it</button>
              <button className="btn primary press danger" disabled={busy} onClick={async () => {
                setBusy(true);
                const e = await deletePublicReview(slug);
                setBusy(false);
                if (e) return setErr(e);
                actions.setNote(slug, text);
                toast("Review deleted. Your rating and words are saved privately.");
                onClose();
              }}>{busy ? "Deleting…" : "Delete review"}</button>
            </div>
          </div>
        ) : <button className="linkbtn press danger" style={{ marginTop: 14 }} onClick={() => setConfirmDel(true)}>Delete public review</button>)}
        {sharing && <p className="note" style={{ marginTop: 10 }}>
          {!mine ? "After posting, you can edit your review once. " : editsLeft ? "You can edit a review once. The earlier version is kept, and the review shows as edited. " : "You’ve already edited this review once, which is the limit. You can still delete it. "}
          Links aren’t allowed, and reviews reported by several people are hidden until checked.
        </p>}
        {!sharing && used.length > 0 && !analyticsOff() && <p className="note" style={{ marginTop: 10 }}>The hashtags you add are counted in festival trends. Your words stay private.</p>}
      </div>
    </Sheet>
  );
}

/** The card on the film page that shows your rating and words, or invites you to add them. */
export function YourTake({ slug, title }: { slug: string; title: string }) {
  const e = useStore((s) => s.list[slug]);
  const mine = useStore((s) => s.me?.reviews?.[slug]);
  const me = useStore((s) => s.me);
  const likes = useMyLikes().list.find((x) => mine?.id && x.id === mine.id)?.likes ?? 0;
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);
  const stars = e?.stars ?? 0;
  const seen = e?.pick === "seen";
  const sheet = <TakeSheet slug={slug} title={title} open={open} onClose={() => setOpen(false)} />;

  if (!stars && !e?.note && !mine) {
    return (
      <div className="take empty">
        <p>{seen ? "You’ve seen it. How was it?" : "Seen it? Rate it and share what you thought."}</p>
        <button className="btn quiet press" onClick={() => setOpen(true)}>Rate &amp; review</button>
        {sheet}
      </div>
    );
  }

  // Shown like any other review, as everyone else sees it, with "You" and your own Edit and Delete.
  // A private rating or note (not posted) shows no verified or unverified tag: only you can see it.
  const name = mine?.name || me?.name || me?.account?.name || "";
  const shownStars = mine ? mine.stars : stars;
  const text = mine ? mine.body : e?.note || "";
  const status = mine?.status === "pending" ? "Waiting for a quick check before it appears" : mine?.status === "hidden" ? "Hidden by the organisers" : null;
  const notes: string[] = [];
  if (mine && stars > 0 && stars !== mine.stars) notes.push(`Your own rating is now ${fmtStars(stars)}★, but the review still shows ${fmtStars(mine.stars)}★${(mine.edits ?? 0) < 1 ? ": edit it to update" : ""}.`);
  if (mine && e?.note && e.note.trim() !== mine.body.trim()) notes.push("You have changes that aren’t posted yet.");
  if (mine?.verified === false && !me?.account) notes.push("Posted without signing in, so it isn’t counted in the score. Sign in with Google in your Profile and future reviews get the blue tick.");
  const del = async () => {
    setBusy(true);
    const err = await deletePublicReview(slug);
    setBusy(false); setConfirm(false);
    toast(err ?? "Review deleted. Your rating and words are still saved privately on this device.");
  };
  return (
    <article id={mine?.id ? `review-${mine.id}` : undefined} className={`areview mine${status ? " held" : ""}`} aria-label="Your review">
      <header>
        <Avatar name={name || "You"} seed={me?.photo?.rid ?? (name || "you")} src={mine && mine.verified !== false ? photoSrc(me?.photo?.rid, me?.photo?.v) : undefined} />
        <span className="rvwho">
          <b>{name || "You"}</b>
          {mine && mine.verified !== false && <VerifiedTick />}
          {mine?.verified === false && <span className="unverified" title="Posted without Google sign-in. Not counted in the review score.">Unverified</span>}
          {name && <span className="you">You</span>}
        </span>
        {shownStars > 0 && <Stars value={shownStars} />}
      </header>
      {text
        ? <p><TagText text={text} /></p>
        : <p className="mine-add"><button className="linkbtn press" onClick={() => setOpen(true)}>{shownStars ? "Add a few words" : "Add a rating"}</button></p>}
      <footer>
        <small className={status ? "mine-status" : undefined}>{status ?? (mine ? `${when(mine.ts)}${mine.edits ? ", edited" : ""}` : "Only you can see this")}</small>
        {likes > 0 && <Link href="/likes/" prefetch={false} className="mine-likes press" aria-label={`${likes} ${likes === 1 ? "like" : "likes"} on your review`}><svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden><path d="M12 20.5s-7.5-4.4-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.8-7.5 10.2-7.5 10.2z" /></svg>{likes}</Link>}
        <span className="mine-acts">
          {(shownStars > 0 || !!text) && <button className="linkbtn press" onClick={() => setSharing(true)}>Share</button>}
          <button className="linkbtn press" onClick={() => setOpen(true)}>Edit</button>
          {mine && <button className="linkbtn press danger" onClick={() => setConfirm(true)}>Delete</button>}
        </span>
      </footer>
      {notes.length > 0 && <p className="note mine-note">{notes.join(" ")}</p>}
      {sheet}
      {sharing && <ShareReviewSheet slug={slug} open onClose={() => setSharing(false)} />}
      <Sheet open={confirm} onClose={() => setConfirm(false)} title="Delete this review?">
        <div style={{ padding: "0 var(--pad)" }} className="reviewform">
          <p style={{ color: "var(--kasavu-dim)" }}>Your review of {title} will be removed for everyone. Your rating and words stay on this device as a private note. If you post it again later, that counts as your one edit.</p>
          <button className="btn primary block press danger" disabled={busy} onClick={del}>{busy ? "Deleting…" : "Delete review"}</button>
          <button className="btn quiet block press" style={{ marginTop: 8 }} onClick={() => setConfirm(false)}>Keep it</button>
        </div>
      </Sheet>
    </article>
  );
}
