"use client";
import { useEffect, useState } from "react";
import { noteFeedbackSent } from "@/lib/replies";
import { useStore } from "@/lib/store";
import { deviceId } from "@/lib/track";
import { toast } from "./ui";

type Kind = "idea" | "problem" | "love";
const KINDS: { key: Kind; label: string; placeholder: string }[] = [
  { key: "idea", label: "Suggestion", placeholder: "What would make the app better for you?" },
  { key: "problem", label: "Problem", placeholder: "What went wrong? Which page, and what did you expect to happen?" },
  { key: "love", label: "Send love", placeholder: "A few words for the makers (optional)" },
];

const MAIL = "iffkplanner@gmail.com";

const Heart = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 21s-7.5-4.6-9.6-9.2C1 8.6 3 5 6.6 5c2 0 3.4 1.1 4.2 2.3h2.4C14 6.1 15.4 5 17.4 5 21 5 23 8.6 21.6 11.8 19.5 16.4 12 21 12 21z" /></svg>
);

/**
 * Profile: send a suggestion, report a problem or just say thanks. Goes to the organisers' insights page only.
 * An email is optional (filled in from the Google account if signed in), only for replies.
 */
export function Feedback() {
  const account = useStore((s) => s.me?.account);
  const [kind, setKind] = useState<Kind>("idea");
  const [body, setBody] = useState("");
  const [contact, setContact] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<Kind | null>(null);
  const email = contact ?? account?.email ?? "";
  // a link can open the form ready to go: /profile/?fb=problem&fbt=...#feedback (e.g. reporting a missing screening)
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    const fk = p.get("fb") as Kind | null, ft = p.get("fbt");
    if (fk && KINDS.some((x) => x.key === fk)) setKind(fk);
    if (ft) setBody(ft.slice(0, 2000));
  }, []);
  const k = KINDS.find((x) => x.key === kind)!;
  const ready = kind === "love" || body.trim().length >= 5;

  const send = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/feedback/", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ d: deviceId(), kind, body, contact: email.trim() || null }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Couldn’t send. Check your connection and try again.");
      noteFeedbackSent();
      setSent(kind); setBody(""); toast(kind === "love" ? "Love sent. Thank you!" : "Sent. Thank you!");
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  if (sent) return (
    <div className="group">
      <div className="cell feedback-done">
        <div className="main">
          <b>{sent === "love" ? "Thank you, that means a lot" : "Thanks, we’ve got it"}</b>
          <small>{sent === "love" ? "It made the makers’ day." : `We read everything. If we reply, it shows up under the heart at the top of the app${email ? `, or at ${email}` : ""}.`}</small>
        </div>
        <button className="linkbtn press" onClick={() => setSent(null)}>Send more</button>
      </div>
    </div>
  );

  return (
    <div className="group feedback">
      <div className="cell" style={{ display: "block" }}>
        <div className="seg ui fbkinds" role="radiogroup" aria-label="Type of feedback">
          {KINDS.map((x) => (
            <button key={x.key} role="radio" aria-checked={kind === x.key} aria-pressed={kind === x.key} onClick={() => { setKind(x.key); setErr(null); }}
              className={x.key === "love" ? "love" : undefined}>
              {x.key === "love" && <Heart />}{x.label}
            </button>
          ))}
        </div>
        <textarea className="notes" value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={4}
          placeholder={k.placeholder} aria-label={k.label} />
        <label className="fbcontact">
          <span>Email, if you’d also like a reply by email <i>optional</i></span>
          <input type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setContact(e.target.value)} placeholder="you@example.com" maxLength={120} />
        </label>
        {err && <p className="formerr" role="alert">{err}</p>}
        <button className={`btn primary press fbsend${kind === "love" ? " love" : ""}`} disabled={busy || !ready} onClick={send}>
          {busy ? "Sending…" : kind === "love" ? <><Heart />Send love</> : kind === "problem" ? "Report problem" : "Send suggestion"}
        </button>
        <small className="fbnote">Goes only to the people who make this app, never shown publicly. Replies show up under the heart at the top of the app; your email, if you add one, is used only to reply.</small>
        <small className="fbnote">Got more to share, like screenshots or a longer note? Email <a href={`mailto:${MAIL}?subject=${encodeURIComponent("IFFK 2026 planner")}`}>{MAIL}</a></small>
      </div>
    </div>
  );
}
