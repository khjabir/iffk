"use client";
import { delegateRating, fmtCount, usePulse } from "@/lib/pulse";

/** Film page header: the delegate rating, big and clear, and how many have it on their list. */
export function DelegateHero({ slug }: { slug: string }) {
  const pulse = usePulse();
  const p = pulse?.by.get(slug);
  if (!p) return null;
  const r = delegateRating(p);
  if (!r && p.shortlisted < 2) return null;
  return (
    <div className="dhero">
      {r && (
        <a href="#audience" className="dpill press" aria-label={`Delegates rate it ${r.avg.toFixed(1)} out of 5, from ${r.n} ratings`}>
          <b>★ {r.avg.toFixed(1)}<i>/5</i></b><span>Delegates<small>{r.n} ratings</small></span>
        </a>
      )}
      {p.shortlisted >= 2 && <span className="dlist">On {fmtCount(p.shortlisted)} delegates’ lists{p.today > 0 && <em> +{p.today} today</em>}</span>}
    </div>
  );
}

/** Small delegate rating on list rows. */
export function DelegateFact({ slug }: { slug: string }) {
  const pulse = usePulse();
  const r = delegateRating(pulse?.by.get(slug));
  return r ? <span className="fact dele" title={`${r.n} delegate ratings`}>Delegates ★ {r.avg.toFixed(1)}/5</span> : null;
}
