import { FILMS, BY_SLUG, fmtRuntime } from "./data";
import type { IndexFilm } from "./types";
import type { Entry } from "./store";

/** What the person tells us. "love" and "avoid" lists per dimension; everything optional. */
export type Taste = {
  love: Partial<Record<Dim, string[]>>;
  avoid: Partial<Record<Dim, string[]>>;
  era?: "new" | "classic" | "both";
  maxRuntime?: number | null; // minutes; null = any
  ratings?: 0 | 1 | 2; // how much audience ratings matter
  warnings?: string[]; // content to avoid
  learn?: boolean; // learn from My festival picks and stars
};

export type Dim = "language" | "genre" | "country" | "region" | "director" | "actor" | "studio" | "circuit" | "section";
export type Extra = { a: string[]; s: string[]; w: string[] };

export const DIMS: { key: Dim; label: string; hint: string; avoidable: boolean; weight: number }[] = [
  { key: "language", label: "Languages", hint: "Spoken languages", avoidable: true, weight: 1.0 },
  { key: "genre", label: "Genres", hint: "Drama, thriller, animation…", avoidable: true, weight: 1.1 },
  { key: "country", label: "Countries", hint: "Including co-productions", avoidable: true, weight: 0.7 },
  { key: "region", label: "Regions", hint: "Broader parts of the world", avoidable: true, weight: 0.5 },
  { key: "director", label: "Directors", hint: "Filmmakers you follow", avoidable: true, weight: 1.4 },
  { key: "actor", label: "Actors", hint: "People you’d watch in anything", avoidable: true, weight: 0.9 },
  { key: "studio", label: "Production houses", hint: "Studios and producers behind the films", avoidable: true, weight: 0.7 },
  { key: "circuit", label: "Festivals you trust", hint: "Films that played there get a lift", avoidable: false, weight: 0.6 },
  { key: "section", label: "IFFK sections", hint: "Programme strands you gravitate to", avoidable: true, weight: 0.6 },
];
const W = Object.fromEntries(DIMS.map((d) => [d.key, d.weight])) as Record<Dim, number>;

export const emptyTaste: Taste = { love: {}, avoid: {}, era: "both", maxRuntime: null, ratings: 1, warnings: [], learn: true };

export function featuresOf(f: IndexFilm, x?: Extra): Record<Dim, string[]> {
  return {
    language: f.l, genre: f.g, country: f.c, region: f.reg, director: f.d,
    actor: x?.a ?? [], studio: x?.s ?? [], circuit: f.circ, section: [f.sec],
  };
}

export const tasteIsSet = (t?: Taste | null) =>
  !!t && (Object.values(t.love).some((v) => v?.length) || Object.values(t.avoid).some((v) => v?.length) ||
    (t.era && t.era !== "both") || !!t.maxRuntime || !!t.warnings?.length);

export type Reason = { text: string; sign: 1 | -1; weight: number };
export type Match = { pct: number; label: string; reasons: Reason[]; basis: "taste" | "list" | "both" };

const PHRASE: Record<Dim, (v: string) => [string, string]> = {
  language: (v) => [`In ${v}, a language you love`, `In ${v}, a language you skip`],
  genre: (v) => [`${v}, a genre you love`, `${v}, a genre you avoid`],
  country: (v) => [`From ${v}`, `From ${v}, which you avoid`],
  region: (v) => [`From ${v}`, `From ${v}, which you avoid`],
  director: (v) => [`Directed by ${v}, whom you follow`, `Directed by ${v}, whom you avoid`],
  actor: (v) => [`With ${v}`, `With ${v}, whom you avoid`],
  studio: (v) => [`Produced by ${v}`, `Produced by ${v}, which you avoid`],
  circuit: (v) => [`Played ${v}, a festival you trust`, `Played ${v}`],
  section: (v) => [`In ${v}, a section you like`, `In ${v}, a section you skip`],
};

/** Affinity per feature learned from the person's own picks and star ratings. */
export function learn(list: Record<string, Entry>, extra: Record<string, Extra> | null) {
  const aff = new Map<string, number>();
  const sources = new Map<string, string[]>();
  let n = 0;
  let old = 0; // older films the person showed interest in: shortlisted, or seen and rated 3★ or more
  for (const [slug, e] of Object.entries(list)) {
    const f = BY_SLUG[slug];
    if (!f) continue;
    const sig = e.pick === "must" ? 1 : e.pick === "maybe" ? 0.45 : e.pick === "skip" ? -0.6 : e.stars ? (e.stars - 3) * 0.7 : 0.5;
    if (isOlder(f) && (e.pick === "must" || e.pick === "maybe" || (e.pick === "seen" && (!e.stars || e.stars >= 3)))) old++;
    if (!sig) continue;
    n++;
    const feats = featuresOf(f, extra?.[slug]);
    for (const dim of ["language", "genre", "country", "director", "actor", "studio", "circuit"] as Dim[]) {
      for (const v of feats[dim]) {
        if (dim === "genre" && v === "Drama") continue; // nearly every film is a drama: no signal
        const k = `${dim}:${v}`;
        aff.set(k, (aff.get(k) ?? 0) + sig);
        if (sig > 0) sources.set(k, [...(sources.get(k) ?? []), f.t]);
      }
    }
  }
  return { aff, sources, n, old };
}

/** Older than this festival's new films (the app's "New (2025–26)" group). A film without a year counts as new. */
export const NEW_FROM = 2025;
const isOlder = (f: IndexFilm) => !!f.y && f.y < NEW_FROM;

const label = (p: number) => (p >= 80 ? "Strong match" : p >= 63 ? "Good match" : p >= 42 ? "Worth a look" : "Not your usual");

export function match(f: IndexFilm, taste: Taste | null, learned: ReturnType<typeof learn> | null, x?: Extra): Match | null {
  const hasTaste = tasteIsSet(taste);
  const hasLearned = !!(taste?.learn !== false && learned && learned.n >= 1);
  if (!hasTaste && !hasLearned) return null;
  const t = taste ?? emptyTaste;
  const feats = featuresOf(f, x);
  const reasons: Reason[] = [];
  let s = 0;

  for (const d of DIMS) {
    const vals = feats[d.key];
    const love = vals.filter((v) => t.love[d.key]?.includes(v));
    const avoid = vals.filter((v) => t.avoid[d.key]?.includes(v));
    love.forEach((v, i) => {
      const w = W[d.key] * (i === 0 ? 1 : 0.3);
      s += w;
      reasons.push({ text: PHRASE[d.key](v)[0], sign: 1, weight: w });
    });
    avoid.forEach((v, i) => {
      const w = W[d.key] * 1.9 * (i === 0 ? 1 : 0.3); // a dislike outweighs a like
      s -= w;
      reasons.push({ text: PHRASE[d.key](v)[1], sign: -1, weight: w });
    });
  }

  if (t.era && t.era !== "both" && f.y) {
    const isNew = f.y >= 2024;
    if ((t.era === "new") === isNew) { s += 0.2; reasons.push({ text: isNew ? "A new film, as you prefer" : "A classic, as you prefer", sign: 1, weight: 0.2 }); }
    else { s -= 0.6; reasons.push({ text: isNew ? "A new release; you lean to classics" : "An older film; you lean to new ones", sign: -1, weight: 0.6 }); }
  }
  // No year preference set: this year's films come first. Older ones are held back until the person shows interest in
  // them (each older film shortlisted or enjoyed eases it; three lift it). A strong reason, like a director they follow,
  // still carries an older film through.
  if ((!t.era || t.era === "both") && isOlder(f)) {
    const w = [1.1, 0.55, 0.25][learned?.old ?? 0] ?? 0;
    if (w) {
      s -= w;
      reasons.push({ text: "An older film; this year’s films come first until you shortlist a few classics", sign: -1, weight: w });
    }
  }
  if (t.maxRuntime && f.rt && f.rt > t.maxRuntime) {
    const w = 0.4 + Math.min(0.8, (f.rt - t.maxRuntime) / 40);
    s -= w;
    reasons.push({ text: `Runs ${fmtRuntime(f.rt)}, longer than you like`, sign: -1, weight: w });
  }
  for (const w of x?.w ?? []) {
    if (t.warnings?.includes(w)) { s -= 1.6; reasons.push({ text: `Contains ${w}, which you avoid`, sign: -1, weight: 1.6 }); }
  }
  // until a taste is set, audience ratings count a little less so one strong-rated film doesn't dominate
  const rq = taste && hasTaste ? (t.ratings ?? 1) : 0.6;
  if (rq && f.sc != null) {
    const w = (f.sc - 6.6) * 0.45 * rq;
    s += w;
    if (Math.abs(w) >= 0.3) reasons.push({ text: w > 0 ? `Audiences rate it ${f.sc.toFixed(1)}/10` : `Audiences rate it only ${f.sc.toFixed(1)}/10`, sign: w > 0 ? 1 : -1, weight: Math.abs(w) });
  }

  if (hasLearned) {
    let ls = 0;
    let best = null as { k: string; v: number } | null;
    const feats2 = featuresOf(f, x);
    for (const dim of ["language", "genre", "country", "director", "actor", "studio", "circuit"] as Dim[]) {
      // per dimension: the strongest link counts fully, further links in the same dimension only a little
      const cs: { k: string; c: number }[] = [];
      for (const v of feats2[dim]) {
        const k = `${dim}:${v}`;
        const a = learned!.aff.get(k);
        if (!a) continue;
        const own = learned!.sources.get(k)?.filter((t2) => t2 !== f.t) ?? [];
        if (a > 0 && !own.length) continue; // only this film itself on the list: not evidence
        cs.push({ k, c: Math.tanh(a / 2) * W[dim] * 0.55 });
      }
      cs.sort((p, q) => Math.abs(q.c) - Math.abs(p.c));
      for (let i = 0; i < cs.length; i++) {
        const e = cs[i];
        ls += i === 0 ? e.c : e.c * 0.25;
        if (e.c > 0 && (best === null || e.c > best.v)) best = { k: e.k, v: e.c };
      }
    }
    // confidence grows with the number of films you've picked or rated: one film is a hint, five are a pattern
    ls *= Math.min(1, 0.55 + 0.12 * learned!.n);
    ls = Math.max(-1.6, Math.min(2.2, ls));
    s += ls;
    if (best && ls > 0.3) {
      const titles = (learned!.sources.get(best.k) ?? []).filter((t2) => t2 !== f.t).slice(0, 2);
      const [dim, v] = [best.k.slice(0, best.k.indexOf(":")), best.k.slice(best.k.indexOf(":") + 1)];
      const trait = ({ director: `By ${v}`, language: `In ${v}`, genre: v, country: `From ${v}`, actor: `With ${v}`, studio: `Produced by ${v}`, circuit: `Played ${v}` } as Record<string, string>)[dim] ?? v;
      if (titles.length) reasons.push({ text: `${trait}, like ${titles.join(" and ")} on your list`, sign: 1, weight: ls });
    } else if (ls < -0.3) {
      reasons.push({ text: "Shares traits with films you rated low", sign: -1, weight: -ls });
    }
  }

  // ~46% = nothing for or against; one clear like lands around 65%, several around 85–95%
  const pct = Math.round(100 / (1 + Math.exp(-0.85 * (s - 0.2))));
  reasons.sort((a, b) => b.weight - a.weight);
  return { pct, label: label(pct), reasons, basis: hasTaste && hasLearned ? "both" : hasTaste ? "taste" : "list" };
}

let extraP: Promise<Record<string, Extra>> | null = null;
export function loadTasteExtra() {
  extraP ??= fetch("/taste.json").then((r) => r.json()).catch(() => { extraP = null; return {}; });
  return extraP;
}

/** All distinct values per dimension, with counts, for the taste editor. */
export function dimValues(dim: Dim, extra: Record<string, Extra> | null) {
  const c = new Map<string, number>();
  for (const f of FILMS) for (const v of new Set(featuresOf(f, extra?.[f.s])[dim])) c.set(v, (c.get(v) ?? 0) + 1);
  return [...c.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}
