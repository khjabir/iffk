"use client";
import { actions } from "./store";
import { deviceId } from "./track";

/**
 * Deletes your public review of a film. Your rating and words stay on this phone as a private note.
 * Returns an error message, or null when it worked.
 */
export async function deletePublicReview(slug: string): Promise<string | null> {
  const r = await fetch("/api/reviews/", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ d: deviceId(), slug }) }).catch(() => null);
  if (!r) return "Couldn’t delete the review. Check your connection and try again.";
  if (r.status === 401) { actions.setAccount(null); return "Sign in with Google again to delete your review."; }
  if (!r.ok) return "Couldn’t delete the review. Try again in a moment.";
  actions.removeMyReview(slug);
  return null;
}
