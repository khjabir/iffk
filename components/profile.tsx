"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { actions, useStore } from "@/lib/store";
import { backendStatus, deviceId } from "@/lib/track";
import { GoogleButton, signOut, syncReviewer } from "./google";
import { BY_SLUG } from "@/lib/data";
import { Sheet, toast } from "./ui";

/**
 * Reviewer profile on My festival: the one name all reviews from this phone appear under.
 * Setting it the first time is free; after that it can be changed once, and the change shows on every past review.
 */
export function ReviewerProfile() {
  const me = useStore((s) => s.me);
  const [on, setOn] = useState(false);
  const [google, setGoogle] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const reviews = Object.entries(me?.reviews ?? {}).sort((a, b) => b[1].ts - a[1].ts);

  useEffect(() => {
    backendStatus().then((st) => {
      setOn(st.enabled);
      setGoogle(st.google);
      if (st.enabled) syncReviewer().catch(() => {});
    });
  }, []);
  if (!on) return null;

  if (google && !me?.account) {
    return (
      <>
        <h2 className="group-title">Reviewer profile</h2>
        <div className="group">
          <div className="cell" style={{ display: "block" }}>
            <div className="main"><b>Sign in to post reviews</b>
              <small>Reviews are tied to a Google account, so every reviewer is a real person. Your reviews then follow you to any phone. Only your reviewer name is shown, never your email.</small>
            </div>
            <div style={{ marginTop: 12 }}><GoogleButton clientId={google} /></div>
          </div>
        </div>
      </>
    );
  }

  const first = !me?.name;
  const canChange = first || me?.canRename !== false;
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
      actions.setReviewer(d.name, d.canRename);
      toast(first ? "Name saved" : reviews.length ? `Name changed on your ${reviews.length} review${reviews.length === 1 ? "" : "s"}` : "Name changed");
      setOpen(false);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2 className="group-title">Reviewer profile</h2>
      <div className="group">
        {google && me?.account && (
          <div className="cell">
            <div className="main"><b>Signed in with Google</b><small>{me.account.email ?? me.account.name}. Only your reviewer name is shown on reviews.</small></div>
            <button className="linkbtn press" onClick={() => signOut().then(() => toast("Signed out"))}>Sign out</button>
          </div>
        )}
        <div className="cell">
          <div className="main">
            <b>{me?.name ?? "No reviewer name yet"}</b>
            <small>
              {first ? "Set when you post your first review, or set it now. All reviews from this phone appear under it."
                : canChange ? "All your reviews appear under this name. You can change it once, and the change shows on every review."
                : "You’ve already changed your name once, so it stays as it is."}
            </small>
          </div>
          {canChange && <button className="linkbtn press" onClick={() => { setName(me?.name ?? ""); setErr(null); setOpen(true); }}>{first ? "Set name" : "Change"}</button>}
        </div>
        {reviews.map(([slug, r]) => (
          <Link key={slug} href={`/film/${slug}/`} className="cell press" prefetch={false}>
            <div className="main"><b>{BY_SLUG[slug]?.t ?? slug}</b><small><span className="stars">{"★".repeat(r.stars)}</span> {r.status === "pending" ? "Waiting for a quick check. " : r.status === "hidden" ? "Hidden by the organisers. " : ""}{r.body.length > 70 ? `${r.body.slice(0, 70)}…` : r.body}</small></div>
            <svg viewBox="0 0 24 24" className="chev" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m9 6 6 6-6 6" /></svg>
          </Link>
        ))}
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title={first ? "Your reviewer name" : "Change your name"}>
        <div style={{ padding: "0 var(--pad)" }} className="reviewform">
          <label>Name <small>shown on all your reviews</small>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="nickname" placeholder="e.g. Anjali from Kochi" />
          </label>
          {!first && <p className="formerr">You can change your name only once. After this it can’t be changed again{reviews.length ? `, and all ${reviews.length} of your reviews will show the new name` : ""}.</p>}
          {err && <p className="formerr" role="alert">{err}</p>}
          <button className="btn primary block press" disabled={busy} onClick={submit}>{busy ? "Saving…" : first ? "Save name" : "Change name"}</button>
        </div>
      </Sheet>
    </>
  );
}
