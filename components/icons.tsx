const S = { width: 20, height: 20, fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export const I = {
  programme: (p: { on?: boolean }) => (
    <svg viewBox="0 0 24 24" {...S} fill={p.on ? "currentColor" : "none"}><rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" stroke={p.on ? "var(--backwater)" : "currentColor"} /></svg>
  ),
  browse: (p: { on?: boolean }) => (
    <svg viewBox="0 0 24 24" {...S}><rect x="3.5" y="3.5" width="7" height="7" rx="1.6" fill={p.on ? "currentColor" : "none"} /><rect x="13.5" y="3.5" width="7" height="7" rx="1.6" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.6" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.6" fill={p.on ? "currentColor" : "none"} /></svg>
  ),
  search: () => (<svg viewBox="0 0 24 24" {...S}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></svg>),
  list: (p: { on?: boolean }) => (
    <svg viewBox="0 0 24 24" {...S} fill={p.on ? "currentColor" : "none"}><path d="M4 7.5V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1.5a2.5 2.5 0 0 0 0 5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5.5a2.5 2.5 0 0 0 0-5Z" /><path d="M14 4.5v15" strokeDasharray="2 2.4" stroke={p.on ? "var(--backwater)" : "currentColor"} /></svg>
  ),
  schedule: (p: { on?: boolean }) => (
    <svg viewBox="0 0 24 24" {...S}><rect x="3.5" y="5" width="17" height="15" rx="2.5" fill={p.on ? "currentColor" : "none"} /><path d="M3.5 10h17M8 3v4M16 3v4" stroke={p.on ? "var(--backwater)" : "currentColor"} /></svg>
  ),
  back: () => (<svg viewBox="0 0 24 24" {...S} strokeWidth={2.2}><path d="M15 5l-7 7 7 7" /></svg>),
  share: () => (<svg viewBox="0 0 24 24" {...S}><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" /></svg>),
  play: () => (<svg viewBox="0 0 24 24" width={20} height={20} fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" /></svg>),
  chev: () => (<svg viewBox="0 0 24 24" {...S} className="chev"><path d="m9 6 6 6-6 6" /></svg>),
  cinema: () => (<svg viewBox="0 0 24 24" {...S}><path d="M3.5 6.5c5.5-2 11.5-2 17 0V13c-5.5-2-11.5-2-17 0Z" /><path d="M5 17.5h3M10.5 17.5h3M16 17.5h3M6.5 20.5h3M14.5 20.5h3" /></svg>),
  ext: () => (<svg viewBox="0 0 24 24" {...S}><path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" /></svg>),
  filter: () => (<svg viewBox="0 0 24 24" {...S}><path d="M4 6h16M7 12h10M10 18h4" /></svg>),
  sort: () => (<svg viewBox="0 0 24 24" {...S}><path d="M7 4v16M3.5 16.5 7 20l3.5-3.5M17 20V4M13.5 7.5 17 4l3.5 3.5" /></svg>),
  close: () => (<svg viewBox="0 0 24 24" {...S} strokeWidth={2.2}><path d="M6 6l12 12M18 6 6 18" /></svg>),
  x: () => (<svg viewBox="0 0 24 24" {...S}><circle cx="12" cy="12" r="9" fill="currentColor" stroke="none" opacity=".35" /><path d="m9 9 6 6M15 9l-6 6" stroke="var(--backwater)" strokeWidth={2} /></svg>),
};

/** One icon per list: star = Must see, bookmark = Maybe, check = Seen. Filled shapes so they stay legible at badge size. */
export function PickIcon({ pick, size = 14 }: { pick: "must" | "maybe" | "seen" | "skip"; size?: number }) {
  if (pick === "must")
    return (<svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true"><path d="M12 2.8l2.75 5.7 6.25.86-4.55 4.37 1.1 6.2L12 16.97 6.45 19.93l1.1-6.2L3 9.36l6.25-.86L12 2.8z" /></svg>);
  if (pick === "skip")
    return (<svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12s3.5-6.5 9-6.5c1.6 0 3 .5 4.2 1.2M21 12s-3.5 6.5-9 6.5c-1.6 0-3-.5-4.2-1.2" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /><path d="M4 20 20 4" /></svg>);
  if (pick === "maybe")
    return (<svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true"><path d="M6.5 3h11A1.5 1.5 0 0 1 19 4.5v16.2a.8.8 0 0 1-1.25.66L12 17.5l-5.75 3.86A.8.8 0 0 1 5 20.7V4.5A1.5 1.5 0 0 1 6.5 3z" /></svg>);
  return (<svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>);
}
