"use client";
import { Stars } from "./rate";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { actions, useStore, type MyReview } from "@/lib/store";
import { backendStatus, deviceId } from "@/lib/track";
import { BY_SLUG } from "@/lib/data";
import { deletePublicReview } from "@/lib/myreviews";
import { Poster, Sheet, toast } from "./ui";
import { GoogleButton, signOut, syncReviewer } from "./google";
import { TagText } from "./take";
import { VerifiedTick } from "./verified";
import { useMyLikes } from "@/lib/likes";
import { squarePhoto } from "@/lib/photo";
import { photoSrc } from "./avatar";
import dynamic from "next/dynamic";
const ShareReviewSheet = dynamic(() => import("./sharereview").then((m) => m.ShareReviewSheet), { ssr: false });

/** Round avatar with the person's initial; links to the profile page. */
export function ProfileButton({ size = 38 }: { size?: number }) {
  const name = useStore((s) => s.me?.name ?? s.me?.account?.name ?? null);
  const photo = useStore((s) => (s.me?.account ? s.me?.photo : null));
  const pending = useStore((s) => Object.values(s.me?.reviews ?? {}).some((r) => r.status === "pending"));
  return (
    <Link href="/profile/" className="avatar-btn press" aria-label="Profile and settings" prefetch={false} style={{ width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {photo ? <img src={photoSrc(photo.rid, photo.v)} alt="" className="avatar-btn-photo" /> : name ? <span>{name.trim()[0]?.toUpperCase()}</span> : <svg viewBox="0 0 24 24" width={size * 0.5} height={size * 0.5} fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="8.5" r="3.8" /><path d="M4.5 20c1.4-3.6 4.2-5.4 7.5-5.4s6.1 1.8 7.5 5.4" strokeLinecap="round" /></svg>}
      {pending && <i className="avatar-dot" aria-hidden />}
    </Link>
  );
}

/**
 * Your picture at the top of Profile. Signed-in reviewers can add a photo: it's cropped and compressed on the phone
 * (a few KB) and shows next to their reviews. Without a photo, the first letter of the name.
 */
export function ProfilePhoto({ name, canUpload }: { name: string | null; canUpload: boolean }) {
  const photo = useStore((s) => (s.me?.account ? s.me?.photo : null));
  const file = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const pick = () => { setMenu(false); file.current?.click(); };
  const upload = async (f: File) => {
    setBusy(true);
    try {
      const img = await squarePhoto(f);
      const r = await fetch("/api/avatar/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ d: deviceId(), img }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Couldn’t save the photo. Try again.");
      actions.setPhoto({ rid: d.rid, v: d.v });
      toast("Photo updated. It shows next to your reviews.");
    } catch (e) { toast((e as Error).message); }
    setBusy(false);
    if (file.current) file.current.value = "";
  };
  const remove = async () => {
    setMenu(false); setBusy(true);
    const r = await fetch("/api/avatar/", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ d: deviceId() }) }).catch(() => null);
    setBusy(false);
    if (r?.ok) { actions.setPhoto(null); toast("Photo removed"); } else toast("Couldn’t remove the photo. Try again.");
  };
  const face = photo
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={photoSrc(photo.rid, photo.v)} alt="" />
    : <>{name ? name.trim()[0]?.toUpperCase() : "★"}</>;
  if (!canUpload) return <div className="avatar-lg" aria-hidden>{face}</div>;
  return (
    <>
      <button className={`avatar-lg press${busy ? " busy" : ""}`} aria-label={photo ? "Change or remove your photo" : "Add a photo"} onClick={() => (photo ? setMenu(true) : pick())} disabled={busy}>
        {face}
        <span className="avatar-cam" aria-hidden>
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z" /><circle cx="12" cy="13" r="3.4" /></svg>
        </span>
      </button>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      <Sheet open={menu} onClose={() => setMenu(false)} title="Your photo">
        <div style={{ padding: "0 var(--pad)" }} className="reviewform">
          <p style={{ color: "var(--kasavu-dim)" }}>Your photo shows next to your reviews and on your reviewer page.</p>
          <button className="btn primary block press" onClick={pick}>Choose a new photo</button>
          <button className="btn quiet block press danger" style={{ marginTop: 8 }} onClick={remove}>Remove photo</button>
        </div>
      </Sheet>
    </>
  );
}

/** Whether the backend (and Google sign-in) is on; reviewer data is synced from the server once when it is. */
export function useReviewerBackend() {
  const [st, setSt] = useState<{ on: boolean; google: string | null } | null>(null);
  useEffect(() => {
    backendStatus().then((s) => {
      setSt({ on: s.enabled, google: s.google });
      if (s.enabled) syncReviewer().catch(() => {});
    });
  }, []);
  return st;
}

function syncAgo(t: number) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/**
 * Reviewer account: Google sign-in (when it's on) and the one name all reviews appear under.
 * Setting it the first time is free; after that, signed-in people can change it twice (everyone else once),
 * and the change shows on every past review. The profile header's Edit button opens the same sheet.
 */
export const RENAME_EVENT = "iffk:rename";
const changesLine = (signedIn: boolean, left?: number) =>
  !signedIn ? "You can change it once." : left === 1 ? "You can change it one more time." : "You can change it up to 2 times.";
export function ReviewerSection({ google }: { google: string | null }) {
  const me = useStore((s) => s.me);
  const syncedAt = useStore((s) => s.syncedAt);
  const reviews = Object.keys(me?.reviews ?? {}).length;
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const signedIn = !!me?.account;
  const first = !me?.name;
  const canChange = first || me?.canRename !== false;
  useEffect(() => {
    const go = () => {
      if (google && !signedIn) { toast("Sign in with Google below to set your name"); document.getElementById("account")?.scrollIntoView({ behavior: "smooth" }); return; }
      if (!canChange) { toast(signedIn ? "You’ve used both name changes, so this name is final." : "You’ve already changed your name once."); return; }
      setName(me?.name ?? me?.account?.name ?? ""); setErr(null); setOpen(true);
    };
    window.addEventListener(RENAME_EVENT, go);
    return () => window.removeEventListener(RENAME_EVENT, go);
  }, [google, signedIn, canChange, me?.name, me?.account?.name]);

  if (google && !me?.account) {
    return (
      <>
        <h2 className="group-title" id="account">Account</h2>
        <div className="group">
          <div className="cell" style={{ display: "block" }}>
            <div className="main"><b>Sync your lists and post reviews</b>
              <small>Sign in with Google to keep your shortlist, ratings, notes and taste the same on your phone and computer, and to post reviews. Only your reviewer name is ever shown, never your email.</small>
            </div>
            <div style={{ marginTop: 12 }}><GoogleButton clientId={google} /></div>
          </div>
        </div>
      </>
    );
  }

  const submit = async () => {
    setErr(null);
    const n = name.trim();
    if (n.length < 2) return setErr("Use at least 2 characters.");
    if (n === me?.name) return setOpen(false);
    setBusy(true);
    try {
      const r = await fetch("/api/reviewer/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ d: deviceId(), name: n }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) throw new Error(d.error || "Couldn’t save your name. Check your connection and try again.");
      actions.setReviewer(d.name, d.canRename, d.renamesLeft);
      toast(first ? "Name saved" : reviews ? `Name changed on your ${reviews} review${reviews === 1 ? "" : "s"}` : "Name changed");
      setOpen(false);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2 className="group-title" id="account">Account</h2>
      <div className="group">
        {google && me?.account && (
          <div className="cell">
            <div className="main"><b>Signed in with Google</b><small>{me.account.email ?? me.account.name}. Your lists sync to every device you sign in on{syncedAt ? `, last synced ${syncAgo(syncedAt)}` : ""}. Only your reviewer name is shown on reviews.</small></div>
            <button className="linkbtn press" onClick={() => signOut().then(() => toast("Signed out. Your lists stay on this device."))}>Sign out</button>
          </div>
        )}
        <div className="cell">
          <div className="main">
            <b>{me?.name ?? "No reviewer name yet"}</b>
            <small>
              {first ? "Set when you post your first review, or set it now. All your reviews appear under it."
                : canChange ? `All your reviews appear under this name. ${changesLine(signedIn, me?.renamesLeft)} The change shows on every review.`
                : signedIn ? "You’ve used both name changes, so this name is final."
                : "You’ve already changed your name once. Sign in with Google to change it again."}
            </small>
          </div>
          {canChange && <button className="linkbtn press" onClick={() => { setName(me?.name ?? ""); setErr(null); setOpen(true); }}>{first ? "Set name" : "Change"}</button>}
        </div>
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title={first ? "Your reviewer name" : "Change your name"}>
        <div style={{ padding: "0 var(--pad)" }} className="reviewform">
          <label>Name <small>shown on all your reviews</small>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="nickname" placeholder="e.g. Anjali from Kochi" />
          </label>
          {!first && (signedIn
            ? <p className="note">{reviews ? `All ${reviews} of your reviews will show the new name. ` : ""}{me?.renamesLeft === 1 ? "This is your last name change, so choose carefully." : "You can change your name 2 times in all."}</p>
            : <p className="formerr">You can change your name only once. After this it can’t be changed again{reviews ? `, and all ${reviews} of your reviews will show the new name` : ""}.</p>)}
          {err && <p className="formerr" role="alert">{err}</p>}
          <button className="btn primary block press" disabled={busy} onClick={submit}>{busy ? "Saving…" : first ? "Save name" : "Change name"}</button>
        </div>
      </Sheet>
    </>
  );
}

const NO_REVIEWS: Record<string, MyReview> = {};

/** Your public reviews, newest first, each with Edit (opens the film) and Delete. */
const MY_REVIEWS_SHOWN = 3;

export function MyReviews({ google }: { google?: string | null }) {
  const stored = useStore((s) => s.me?.reviews);
  const signedIn = useStore((s) => !!s.me?.account); // select the stored object itself (a new {} each read would re-render forever)
  const reviews = stored ?? NO_REVIEWS;
  const [confirmSlug, setConfirmSlug] = useState<string | null>(null);
  const [shareSlug, setShareSlug] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false); // kept apart from the slug so the sheet can slide away with its content
  const [busy, setBusy] = useState(false);
  const list = Object.entries(reviews).sort((a, b) => b[1].ts - a[1].ts);
  // the latest few, so the rest of Profile stays within reach; "Show all" (or arriving from the Reviews count) opens the rest
  const [all, setAll] = useState(false);
  useEffect(() => { if (location.hash === "#reviews") setAll(true); }, []);
  const shown = all ? list : list.slice(0, MY_REVIEWS_SHOWN);
  const likeList = useMyLikes().list;
  const likesOn = (id?: string) => (id ? likeList.find((x) => x.id === id)?.likes ?? 0 : 0);
  const del = async () => {
    if (!confirmSlug) return;
    setBusy(true);
    const err = await deletePublicReview(confirmSlug);
    setBusy(false);
    setConfirmSlug(null);
    toast(err ?? "Review deleted. Your rating and words are still saved privately on this device.");
  };
  return (
    <>
      <h2 className="group-title">Your reviews{list.length ? ` (${list.length})` : ""}</h2>
      {google && !signedIn && (
        <div className="verify-nudge">
          <VerifiedTick size={22} label="Verified" />
          <div>
            <b>Get the blue tick on your reviews</b>
            <p>Sign in with Google and your reviews show a verified tick, count towards each film’s score, and stay yours on every phone.{list.some(([, r]) => r.verified === false) ? " Reviews you’ve already posted without signing in stay unverified." : ""}</p>
            <button className="btn quiet press" onClick={() => document.getElementById("account")?.scrollIntoView({ behavior: "smooth", block: "center" })}>Sign in with Google</button>
          </div>
        </div>
      )}
      {!list.length ? (
        <p className="note" style={{ padding: "0 var(--pad)" }}>Reviews you share appear here. Open a film you’ve seen and tap Rate &amp; review.</p>
      ) : (
        <div className="group myreviews">
          {shown.map(([slug, r]) => (
            <div key={slug} className="myreview withposter">
              {BY_SLUG[slug] ? <Link href={`/film/${slug}/`} prefetch={false} className="myreview-poster" tabIndex={-1} aria-hidden><Poster f={BY_SLUG[slug]} width={48} noMark /></Link> : <span />}
              <div className="myreview-body">
              <div className="myreview-top">
                <span className="myreview-title">
                  <Link href={`/film/${slug}/`} prefetch={false}><b>{BY_SLUG[slug]?.t ?? slug}</b></Link>
                  {r.verified === false ? <span className="unverified" title="Posted without Google sign-in. Not counted in the review score.">Unverified</span> : <VerifiedTick size={15} />}
                </span>
                <Stars value={r.stars} />
              </div>
              {!!r.edits && <small className="myreview-meta">Edited</small>}
              {r.status === "pending" && <small className="myreview-status">Waiting for a quick check before it appears</small>}
              {r.status === "hidden" && <small className="myreview-status">Hidden by the organisers</small>}
              <p><TagText text={r.body} /></p>
              <div className="myreview-actions">
                {likesOn(r.id) > 0 && <Link href="/likes/" prefetch={false} className="myreview-likes press" aria-label={`${likesOn(r.id)} likes`}><svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden><path d="M12 20.5s-7.5-4.4-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.8-7.5 10.2-7.5 10.2z" /></svg>{likesOn(r.id)}</Link>}
                {(r.edits ?? 0) < 1 ? <Link href={`/film/${slug}/`} prefetch={false} className="linkbtn press">Edit</Link> : <span className="myreview-meta">Edited once, which is the limit</span>}
                <button className="linkbtn press" onClick={() => { setShareSlug(slug); setShareOpen(true); }}>Share</button>
                <button className="linkbtn press danger" onClick={() => setConfirmSlug(slug)}>Delete</button>
              </div>
              </div>
            </div>
          ))}
          {list.length > MY_REVIEWS_SHOWN && (
            <button className="myreviews-more press" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${list.length} reviews`}</button>
          )}
        </div>
      )}
      {shareSlug && shareOpen && <ShareReviewSheet slug={shareSlug} open onClose={() => setShareOpen(false)} />}
      <Sheet open={!!confirmSlug} onClose={() => setConfirmSlug(null)} title="Delete this review?">
        <div style={{ padding: "0 var(--pad)" }} className="reviewform">
          <p style={{ color: "var(--kasavu-dim)" }}>Your review of {confirmSlug ? BY_SLUG[confirmSlug]?.t ?? confirmSlug : ""} will be removed for everyone. Your rating and words stay on this device as a private note. If you post it again later, that counts as your one edit.</p>
          <button className="btn primary block press danger" disabled={busy} onClick={del}>{busy ? "Deleting…" : "Delete review"}</button>
          <button className="btn quiet block press" style={{ marginTop: 8 }} onClick={() => setConfirmSlug(null)}>Keep it</button>
        </div>
      </Sheet>
    </>
  );
}
