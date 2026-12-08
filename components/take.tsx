"use client";
import { useEffect, useRef, useState } from "react";
import { actions, useStore, type MyReview } from "@/lib/store";
import { backendEnabled, deviceId } from "@/lib/track";
import { Sheet, toast } from "./ui";
import { StarPicker, STAR_LABELS, rateFeedback } from "./rate";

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
  const [text, setText] = useState("");
  const [share, setShare] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const startText = useRef("");

  useEffect(() => {
    if (!open) return;
    const t = e?.note || mine?.body || "";
    startText.current = t;
    setText(t);
    setShare(!!mine || !!me?.share);
    setName(me?.name ?? "");
    setErr(null);
    backendEnabled().then(setCanShare);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const sharing = canShare && share;
  const stars = e?.stars ?? 0;

  // Closing without pressing the button never loses what you typed: it is kept as your private note.
  const dismiss = () => {
    if (text !== startText.current) actions.setNote(slug, text);
    onClose();
  };

  const savePrivately = async () => {
    actions.setNote(slug, text);
    if (canShare) actions.setShareDefault(false);
    if (mine) {
      setBusy(true);
      await fetch("/api/reviews/", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ d: deviceId(), slug }) }).catch(() => {});
      actions.removeMyReview(slug);
      setBusy(false);
      toast("Saved privately. Your public review was removed.");
    } else {
      toast(stars ? rateFeedback(stars, learning) : "Saved");
    }
    onClose();
  };

  const post = async () => {
    setErr(null);
    if (!stars) return setErr("Pick a star rating.");
    if (name.trim().length < 2) return setErr("Add your name (at least 2 characters).");
    if (text.trim().length < 10) return setErr("Write at least a sentence to share it as a review.");
    setBusy(true);
    try {
      const r = await fetch("/api/reviews/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ d: deviceId(), slug, name: name.trim(), stars, body: text.trim() }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) throw new Error(d.error || "Couldn’t post the review. Check your connection and try again.");
      const mr: MyReview = { id: d.review.id, name: d.review.name, stars: d.review.stars, body: d.review.body, ts: Date.now() };
      actions.setNote(slug, mr.body);
      actions.saveMyReview(slug, mr);
      actions.setShareDefault(true);
      toast(mine ? "Review updated" : "Review posted");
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
        <StarPicker value={e?.stars} onChange={(n) => actions.setStars(slug, n)} size={38} />
        <p className="note" style={{ marginTop: 8 }}>
          {learning ? "Your rating teaches your match scores: high ratings lift similar films, low ratings push them down." : "Ratings won’t affect match scores while “Learn from my list” is off in Your taste."}
        </p>

        <label>Your thoughts <small>optional</small>
          <textarea className="notes" value={text} onChange={(ev) => setText(ev.target.value)} maxLength={1500} rows={4}
            placeholder="What stayed with you, what didn’t work, who should see it…" />
          {sharing && <small style={{ textAlign: "right" }}>{text.length}/1500</small>}
        </label>

        {canShare && (
          <div className="sharerow">
            <div>
              <b>Share as a public review</b>
              <small>{sharing ? "Shown with your name in IFFK audience reviews on this film’s page." : "Only you can see your thoughts. Your rating still counts, anonymously, in the audience score."}</small>
            </div>
            <button className="switch press" role="switch" aria-checked={share} aria-label="Share as a public review" onClick={() => setShare(!share)} />
          </div>
        )}
        {sharing && (
          <label>Your name <small>shown with your review</small>
            <input value={name} onChange={(ev) => setName(ev.target.value)} maxLength={40} autoComplete="nickname" placeholder="e.g. Anjali from Kochi" />
          </label>
        )}
        {canShare && !share && mine && <p className="formerr">Saving will remove your public review. Your rating and words stay on this device.</p>}

        {err && <p className="formerr" role="alert">{err}</p>}
        {sharing
          ? <button className="btn primary block press" disabled={busy} onClick={post}>{busy ? "Posting…" : mine ? "Update review" : "Post review"}</button>
          : <button className="btn primary block press" disabled={busy} onClick={savePrivately}>{mine ? "Save privately" : "Save"}</button>}
        {sharing && <p className="note" style={{ marginTop: 10 }}>Links aren’t allowed, and reviews reported by several people are hidden until checked.</p>}
      </div>
    </Sheet>
  );
}

/** The card on the film page that shows your rating and words, or invites you to add them. */
export function YourTake({ slug, title }: { slug: string; title: string }) {
  const e = useStore((s) => s.list[slug]);
  const mine = useStore((s) => s.me?.reviews?.[slug]);
  const [open, setOpen] = useState(false);
  const stars = e?.stars ?? 0;
  const text = e?.note || mine?.body || "";
  const seen = e?.pick === "seen";
  const sheet = <TakeSheet slug={slug} title={title} open={open} onClose={() => setOpen(false)} />;

  if (!stars && !text && !mine) {
    return (
      <div className="take empty">
        <p>{seen ? "You’ve seen it. How was it?" : "Seen it? Rate it and share what you thought."}</p>
        <button className="btn quiet press" onClick={() => setOpen(true)}>Rate &amp; review</button>
        {sheet}
      </div>
    );
  }
  return (
    <div className="take">
      <header>
        <b>Your take</b>
        <button className="linkbtn press" onClick={() => setOpen(true)}>Edit</button>
      </header>
      {stars > 0
        ? <p className="take-stars"><span className="stars" aria-label={`${stars} out of 5`}>{"★".repeat(stars)}<i>{"★".repeat(5 - stars)}</i></span>{STAR_LABELS[stars]}</p>
        : <p className="take-stars"><button className="linkbtn press" onClick={() => setOpen(true)}>Add a rating</button></p>}
      {text && <p className="take-text">{text}</p>}
      <small className="take-vis">
        {mine ? `Public review as ${mine.name}` : "Only you can see this"}
        {mine && e?.note && e.note.trim() !== mine.body.trim() ? ". You have changes that aren’t posted yet." : ""}
      </small>
      {sheet}
    </div>
  );
}
