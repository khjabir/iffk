"use client";
import { useState } from "react";
import { actions, useStore } from "@/lib/store";
import { Sheet, toast } from "./ui";

export const STAR_LABELS = ["", "Didn’t like it", "Not for me", "It was OK", "Liked it", "Loved it"];

/** Five tappable stars. Tapping the current rating again clears it. */
export function StarPicker({ value, onChange, size = 30, showLabel = true }: { value?: number; onChange: (n: number) => void; size?: number; showLabel?: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value ?? 0;
  return (
    <div className="stars-pick ui">
      <div role="radiogroup" aria-label="Your rating" className="starrow">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? "s" : ""}: ${STAR_LABELS[n]}`}
            className={`star press ${shown >= n ? "on" : ""}`} style={{ fontSize: size, width: size + 8, height: size + 8 }}
            onPointerEnter={(e) => e.pointerType === "mouse" && setHover(n)} onPointerLeave={() => setHover(null)}
            onClick={() => onChange(value === n ? 0 : n)}>★</button>
        ))}
      </div>
      {showLabel && <span className="starlabel">{shown ? STAR_LABELS[shown] : "Tap a star"}</span>}
    </div>
  );
}

export function rateFeedback(stars: number, learning: boolean) {
  if (!stars) return "Rating cleared";
  if (!learning) return "Saved. Turn on “Learn from my list” in Your taste to use ratings for matches.";
  if (stars >= 4) return "Saved. Films like this will rank higher for you.";
  if (stars <= 2) return "Saved. Films like this will rank lower for you.";
  return "Saved.";
}

/** Opens right after marking a film as seen. */
export function RateSheet({ slug, title, open, onClose }: { slug: string; title: string; open: boolean; onClose: () => void }) {
  const e = useStore((s) => s.list[slug]);
  const learning = useStore((s) => s.taste?.learn !== false);
  const [note, setNote] = useState<string | null>(null);
  const done = () => {
    if (note != null) actions.setNote(slug, note);
    if (e?.stars) toast(rateFeedback(e.stars, learning));
    onClose();
  };
  return (
    <Sheet open={open} onClose={done} title="How was it?" right={<button className="linkbtn press" onClick={done}>{e?.stars ? "Done" : "Not now"}</button>}>
      <div style={{ padding: "0 var(--pad)" }}>
        <p style={{ color: "var(--kasavu-dim)", marginBottom: 14 }}>{title}</p>
        <StarPicker value={e?.stars} onChange={(n) => actions.setStars(slug, n)} size={38} />
        <textarea className="notes" style={{ marginTop: 16 }} placeholder="A note for yourself (optional): what stayed with you, who to recommend it to…"
          defaultValue={e?.note ?? ""} onChange={(ev) => setNote(ev.target.value)} />
        <p className="note" style={{ marginTop: 10 }}>
          {learning ? "Your rating teaches your match scores: high ratings lift similar films, low ratings push them down." : "Ratings won’t affect match scores while “Learn from my list” is off in Your taste."}
        </p>
      </div>
    </Sheet>
  );
}
