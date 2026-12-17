"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import "@fontsource-variable/caveat"; // the handwriting; its file loads only when the note is on screen
import { noteFeedbackSent } from "@/lib/replies";
import { backendEnabled, deviceId, track } from "@/lib/track";
import { Sheet, toast } from "./ui";

/**
 * A thank-you from the developer at the end of the festival: a card at the top of Home until you've read or closed
 * it, the note in a sheet (also from the Profile page), and at its foot a one-tap like and a reply box. A reply goes
 * to the Feedback tab in Insights as "Reply to the note", and an answer from the team comes back under the heart.
 */

const PARAS = [
  "I’ve been coming to IFFK for ten years, and every December I juggled the PDF schedule, the festival book and a dozen browser tabs. This year I built the planner I always wished I had, just for myself. Around 5,000 of you turned it into something much bigger.",
  "Thank you for every film you shortlisted, every rating and review, and every message about a moved screening or a bug you spotted. Some of the features you used this week started as your suggestions.",
  "However your festival went, three films a day or thirty in all, I hope you found at least one that will stay with you.",
  "Your list, ratings and reviews stay right here. See you in the queue at IFFK 2027.",
];
export const NOTE_TITLE = "Thank you for spending IFFK with this little app";
const NEWS =
  "https://www.thenewsminute.com/kerala/iffk-2026-how-a-film-buffs-personal-planner-became-a-saviour-for-delegates";

type NoteState = {
  read?: number;
  liked?: number;
  hidden?: number;
  replied?: number;
};
const KEY = "iffk26.note";
const subs = new Set<() => void>();
let cache: NoteState | null = null;
const readState = (): NoteState => {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    cache = {};
  }
  return cache!;
};
const setState = (patch: NoteState) => {
  cache = { ...readState(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {}
  subs.forEach((f) => f());
};
const EMPTY: NoteState = {};
export const useNote = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    readState,
    () => EMPTY,
  );

/** Home: until you've read the note or closed the card. */
export function NoteCard() {
  const s = useNote();
  const [open, setOpen] = useState(false);
  if (s.read || s.hidden)
    return open ? <NoteSheet open onClose={() => setOpen(false)} /> : null;
  return (
    <>
      <div className="devnote-card">
        <button
          className="devnote-open press"
          onClick={() => {
            setOpen(true);
            track("note", null, "open");
          }}
        >
          <b>A note from the developer</b>
          <span className="devnote-line">
            <span className="devnote-title">{NOTE_TITLE}</span>
            <span className="devnote-read">Read it →</span>
          </span>
        </button>
        <button
          className="devnote-x press"
          aria-label="Close the note"
          onClick={() => {
            setState({ hidden: Date.now() });
            track("note", null, "hide");
          }}
        >
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            aria-hidden
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      {open && <NoteSheet open onClose={() => setOpen(false)} />}
    </>
  );
}

/** Profile: the note stays findable after the festival. */
export function NoteLink() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <h2 className="group-title">From the developer</h2>
      <div className="group">
        <button
          className="cell press"
          style={{ width: "100%", textAlign: "left" }}
          onClick={() => {
            setOpen(true);
            track("note", null, "open-profile");
          }}
        >
          <span className="devnote-mark" aria-hidden>
            ♥
          </span>{" "}
          <span style={{ flex: 1 }}>A note from the developer</span>
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
            style={{ opacity: 0.5 }}
          >
            <path d="m9 6 6 6-6 6" />
          </svg>
        </button>
      </div>
      {open && <NoteSheet open onClose={() => setOpen(false)} />}
    </>
  );
}

export function NoteSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const s = useNote();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  // reading it counts once the sheet is open
  useEffect(() => {
    if (open && !readState().read) setState({ read: Date.now() });
  }, [open]);

  const like = () => {
    if (s.liked) return;
    setState({ liked: Date.now() });
    track("note", null, "like");
  };
  const send = async () => {
    const body = text.trim();
    if (body.length < 5) {
      toast("Write a few words first");
      return;
    }
    setBusy(true);
    try {
      if (!(await backendEnabled())) throw new Error("offline");
      const r = await fetch("/api/feedback/", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ d: deviceId(), kind: "note", body }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(d.error ?? "Couldn’t send that. Try again.");
        return;
      }
      noteFeedbackSent();
      setState({ replied: Date.now() });
      track("note", null, "reply");
      setSent(true);
      setText("");
    } catch {
      toast("You’re offline. Try again when you have signal.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="A note from the developer">
      {/* a handwritten letter on a ruled letterpad: every line sits on a rule, paragraphs indent instead of gapping */}
      <article className="letter">
        <p className="letter-date">18 Dec 2026</p>
        <h3>{NOTE_TITLE}</h3>
        {PARAS.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
        <p className="letter-ps">
          P.S. The app was featured in The News Minute.{" "}
          <a
            href={NEWS}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track("note", null, "news")}
          >
            Read here
          </a>
        </p>
        <p className="letter-sign">
          Thank you,
          <br />
          <span>Jabir</span>
        </p>
      </article>
      <div className="devnote-foot">
        <button
          className={`devnote-like press${s.liked ? " on" : ""}`}
          aria-pressed={!!s.liked}
          onClick={like}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
            <path
              d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z"
              fill={s.liked ? "currentColor" : "none"}
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>
          {s.liked ? "Liked" : "Like"}
        </button>
        {sent ? (
          <p className="note devnote-sent">
            Sent, thank you! If the developer writes back, it shows up under the
            heart at the top of the app.
          </p>
        ) : (
          <div className="devnote-reply">
            <textarea
              rows={2}
              maxLength={2000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write back to the developer"
              aria-label="Write back to the developer"
            />
            <button
              className="btn primary press"
              onClick={send}
              disabled={busy || text.trim().length < 5}
            >
              {busy ? "Sending…" : "Send"}
            </button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
