"use client";
import { actions, getState } from "./store";
import { deviceId } from "./track";

/**
 * Deletes your public review of a film. Your rating and words stay on this phone as a private note.
 * Returns an error message, or null when it worked.
 */
export async function deletePublicReview(slug: string): Promise<string | null> {
  // a review posted without signing in belongs to this phone, so it's deleted the same way (the server needs to be told)
  const unverified = getState().me?.reviews?.[slug]?.verified === false;
  const r = await fetch("/api/reviews/", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ d: deviceId(), slug, ...(unverified ? { unverified: true } : {}) }) }).catch(() => null);
  if (!r) return "Couldn’t delete the review. Check your connection and try again.";
  if (r.status === 401) { if (!unverified) actions.setAccount(null); return unverified ? "Couldn’t delete the review from this phone. Try again in a moment." : "Sign in with Google again to delete your review."; }
  if (!r.ok) return "Couldn’t delete the review. Try again in a moment.";
  actions.removeMyReview(slug);
  return null;
}
