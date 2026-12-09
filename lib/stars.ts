/**
 * Star ratings go from 0.25 to 5 in quarter steps. Used by the app and the server, so both round the same way.
 * Ratings saved before quarter steps existed are whole numbers, which are valid quarter values too.
 */
export const STAR_STEP = 0.25;
export const q4 = (n: number) => Math.round(n / STAR_STEP) * STAR_STEP;

/** A valid rating, or null (0, missing or out of range means "no rating"). */
export function validStars(n: unknown): number | null {
  const v = Number(n);
  if (!Number.isFinite(v) || v < STAR_STEP / 2) return null;
  return Math.min(5, Math.max(STAR_STEP, q4(v)));
}

/** 4 → "4", 4.5 → "4.5", 3.25 → "3.25" */
export const fmtStars = (n: number) => String(+q4(n).toFixed(2));

const LABELS = ["Didn’t like it", "Not for me", "It was OK", "Liked it", "Loved it"];
/** Words for a rating: nearest whole star, so 3.75 reads "Liked it". */
export const starLabel = (n: number) => (n > 0 ? LABELS[Math.min(5, Math.max(1, Math.round(n))) - 1] : "");
