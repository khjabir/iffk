"use client";
import { useRef, useState } from "react";
import { STAR_STEP, fmtStars, q4, starLabel } from "@/lib/stars";

/**
 * How far across a star to fill so the gold covers that share of the star's area. A star is widest in the middle
 * and thin at its points, so filling 75% of the width would look almost full; this fills about 65% instead.
 * (Treats the star as a triangle-shaped spread of area across its width, and the glyph's ink as 5–95% of its box.)
 */
function fillWidth(f: number) {
  if (f <= 0) return 0;
  if (f >= 1) return 1;
  const x = f < 0.5 ? Math.sqrt(f / 2) : 1 - Math.sqrt((1 - f) / 2);
  return 0.05 + x * 0.9;
}

/** Five stars filled to any fraction (3.75 fills three and three quarters). For showing a rating, not picking one. */
export function Stars({ value, size, label }: { value: number; size?: number; label?: string }) {
  const v = Math.max(0, Math.min(5, value));
  return (
    <span className="stars frac" role="img" aria-label={label ?? `${fmtStars(v)} out of 5`} style={size ? { fontSize: size } : undefined}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className="st"><i style={{ width: `${fillWidth(v - (n - 1)) * 100}%` }}>★</i>★</span>
      ))}
    </span>
  );
}

/**
 * Rating picker, 0.25 to 5 in quarter steps.
 * - Tap a star: that many whole stars. Tapping the current rating again clears it.
 * - Swipe or drag along the stars: quarter steps, saved when you let go.
 * - Keyboard: arrow keys move a quarter star, Home/End jump, Delete clears.
 * Vertical scrolling still works over it (touch-action: pan-y).
 */
export function StarPicker({ value, onChange, size = 30, showLabel = true }: { value?: number; onChange: (n: number) => void; size?: number; showLabel?: boolean }) {
  const row = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; id: number; moved: boolean } | null>(null);
  const [live, setLive] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const shown = live ?? hover ?? value ?? 0;

  /** Rating at a point: in quarter steps, rounded up so touching a star's left edge already counts as a quarter. */
  const at = (clientX: number, whole: boolean) => {
    const r = row.current!.getBoundingClientRect();
    const x = Math.max(0, Math.min(r.width, clientX - r.left)) / r.width * 5;
    if (whole) return Math.max(1, Math.ceil(x));
    return Math.max(STAR_STEP, Math.min(5, Math.ceil(x / STAR_STEP - 0.001) * STAR_STEP));
  };
  const commit = (n: number) => { setLive(null); onChange(n); };

  return (
    <div className="stars-pick ui">
      <div ref={row} className="starrow swipe" role="slider" tabIndex={0} aria-label="Your rating"
        aria-valuemin={0} aria-valuemax={5} aria-valuenow={value ?? 0}
        aria-valuetext={value ? `${fmtStars(value)} stars, ${starLabel(value)}` : "Not rated"}
        style={{ ["--sz" as string]: `${size}px` }}
        onPointerDown={(e) => {
          if (e.button > 0) return;
          drag.current = { x: e.clientX, id: e.pointerId, moved: false };
          row.current?.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) { if (e.pointerType === "mouse") setHover(at(e.clientX, false)); return; }
          if (!d.moved && Math.abs(e.clientX - d.x) < 6) return; // a tap, not a swipe (yet)
          d.moved = true;
          setLive(at(e.clientX, false));
        }}
        onPointerUp={(e) => {
          const d = drag.current; drag.current = null;
          if (!d) return;
          if (d.moved) commit(at(e.clientX, false));
          else { const n = at(e.clientX, true); commit(value === n ? 0 : n); }
        }}
        onPointerCancel={() => { drag.current = null; setLive(null); }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse" && !drag.current) setHover(null); }}
        onKeyDown={(e) => {
          const v = value ?? 0;
          const next = e.key === "ArrowRight" || e.key === "ArrowUp" ? Math.min(5, q4(v + STAR_STEP))
            : e.key === "ArrowLeft" || e.key === "ArrowDown" ? Math.max(0, q4(v - STAR_STEP))
            : e.key === "Home" ? STAR_STEP : e.key === "End" ? 5 : e.key === "Delete" || e.key === "Backspace" ? 0 : null;
          if (next == null) return;
          e.preventDefault();
          onChange(next);
        }}>
        <Stars value={shown} size={size} label="" />
      </div>
      {showLabel && (
        <span className="starlabel">
          {shown ? <><b>{fmtStars(shown)}</b> {starLabel(shown)}</> : "Tap or swipe"}
        </span>
      )}
    </div>
  );
}

export function rateFeedback(stars: number, learning: boolean) {
  if (!stars) return "Rating cleared";
  if (!learning) return `Saved ${fmtStars(stars)}★. Turn on “Learn from my list” in Your taste to use ratings for matches.`;
  if (stars >= 4) return `Saved ${fmtStars(stars)}★. Films like this will rank higher for you.`;
  if (stars <= 2) return `Saved ${fmtStars(stars)}★. Films like this will rank lower for you.`;
  return `Saved ${fmtStars(stars)}★.`;
}
