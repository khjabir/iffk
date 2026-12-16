import { TAG_INFO } from "./tags";

/** The most of a review that goes on a picture; longer ones end with "…" */
export const MAX_QUOTE = 700;


/** The review without its hashtags, tidied. */
export const clean = (t: string) => t.replace(/#([A-Za-z]+)/g, (m, w) => (TAG_INFO[w.toLowerCase()] ? "" : m)).replace(/[ \t]+/g, " ").replace(/\s+([.,!?])/g, "$1").trim();

/** The review's sentences, in order. */
export function sentences(text: string) {
  return clean(text)
    .split(/(?<=[.!?…])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.replace(/[^\p{L}\p{N}]/gu, "").length >= 3);
}

const STRONG = /\b(masterpiece|masterful|stunning|beautiful|beautifully|brilliant|powerful|haunting|moving|unforgettable|devastating|gorgeous|breathtaking|must[- ]see|best|loved|love|perfect|remarkable|extraordinary|tender|poetic|gripping|hilarious|heartbreaking|disappointing|boring|overrated|dull|mess|waste)\b/gi;

/** The line most worth putting on a picture: a full sentence of quotable length, with strong words, early on. */
export function pickLine(text: string) {
  const all = sentences(text);
  if (!all.length) return "";
  if (all.length === 1) return cut(all[0]);
  let best = all[0], top = -Infinity;
  all.forEach((s, i) => {
    const n = s.length;
    let score = n < 25 ? -6 + n / 5 : n > 170 ? 6 - (n - 170) / 15 : 10 - Math.abs(n - 90) / 25;
    score += 2.5 * Math.min(2, (s.match(STRONG) ?? []).length);
    if (s.endsWith("!")) score += 0.6;
    score -= i * 0.35;
    if (score > top) { top = score; best = s; }
  });
  return cut(best);
}

/** Shortened at a word, with "…", when over the limit */
export const cut = (s: string, max = MAX_QUOTE) => {
  if (s.length <= max) return s;
  const c = s.slice(0, max - 1);
  return c.slice(0, Math.max(c.lastIndexOf(" "), max * 0.6)).replace(/[,;:\s]+$/, "") + "…";
};

