"use client";
import { useState } from "react";

/** A reviewer's initial in a tinted circle; the tint follows the reviewer, so the same person looks the same everywhere. */
const TINTS = ["#e2a43a", "#9fd0ab", "#e3a197", "#9fb8e0", "#d6b3e6", "#e8c97a", "#8fd3cf"];
/** Where a reviewer's photo is served from (cached for a year: the version changes with each new photo). */
export const photoSrc = (rid?: string | null, v?: string | null) => (rid && v ? `/api/avatar/?id=${rid}&v=${v}` : undefined);

/** A reviewer's photo if they added one, otherwise their initial in a tinted circle (the tint follows the reviewer). */
export function Avatar({ name, seed, size = 30, src }: { name: string; seed: string; size?: number; src?: string }) {
  const [broken, setBroken] = useState(false);
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const letter = [...name.trim()][0]?.toUpperCase() || "?";
  // eslint-disable-next-line @next/next/no-img-element
  if (src && !broken) return <img className="ravatar photo" src={src} alt="" aria-hidden width={size} height={size} loading="lazy" decoding="async" onError={() => setBroken(true)} style={{ width: size, height: size }} />;
  return <span className="ravatar" aria-hidden style={{ width: size, height: size, fontSize: size * 0.46, color: TINTS[h % TINTS.length] }}>{letter}</span>;
}

/** "today", "yesterday", "3 days ago", then the date. */
export const when = (t: string | number) => {
  const d = new Date(t);
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days < 1) return "today";
  if (days < 2) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
};
