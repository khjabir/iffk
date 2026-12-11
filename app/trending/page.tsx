"use client";
import Link from "next/link";
import { useState } from "react";
import { byShortlist } from "@/components/trending";
import { Row, TopBar } from "@/components/ui";
import { delegateRating, fmtCount, MAX_TRENDING, usePulse } from "@/lib/pulse";

const VIEWS = [["top", "Most shortlisted"], ["today", "Rising today"]] as const;

export default function Trending() {
  const pulse = usePulse();
  const [view, setView] = useState<"top" | "today">("top");
  const list = !pulse ? [] : view === "top"
    ? pulse.films.filter((p) => p.shortlisted >= 2).sort(byShortlist).slice(0, MAX_TRENDING)
    : pulse.films.filter((p) => p.today > 0).sort((a, b) => b.today - a.today || b.shortlisted - a.shortlisted).slice(0, MAX_TRENDING);
  return (
    <main>
      <TopBar title="Trending among delegates" />
      <div className="largetitle">
        <h1>Trending among delegates</h1>
        <p>The top {MAX_TRENDING} films by how many people using this planner have them on their Must see or Maybe lists. Delegate ratings come from people who marked the film as seen and rated it.</p>
      </div>
      <div className="seg ui" role="group" aria-label="Ranking" style={{ marginBottom: 8 }}>
        {VIEWS.map(([k, label]) => (
          <button key={k} aria-pressed={view === k} onClick={() => setView(k)}>{label}</button>
        ))}
      </div>
      {pulse === undefined && <p className="note" style={{ padding: "16px var(--pad)" }}>Loading…</p>}
      {pulse === null && (
        <div className="empty">
          <h2>Not available right now</h2>
          <p>Trending needs a connection. Try again when you’re online.</p>
        </div>
      )}
      {pulse && !list.length && (
        <div className="empty">
          <h2>{view === "today" ? "Nothing added in the last 24 hours" : "Not enough lists yet"}</h2>
          <p>Add films to your Must see and Maybe lists and they count here.</p>
          <Link prefetch={false} href="/films/" className="btn primary press">Browse the programme</Link>
        </div>
      )}
      {list.length > 0 && (
        <ol className="rows ranked">
          {list.map((p, i) => {
            const r = delegateRating(p);
            return (
              <li key={p.f.s}>
                <span className="rank" aria-label={`Rank ${i + 1}`}>{i + 1}</span>
                <div className="rankrow">
                  <Row f={p.f} />
                  {/* the delegate rating is the gold badge on the row above; this line is about lists */}
                  <p className="rankmeta trendmeta">
                    <span><b className="trendn">{fmtCount(p.shortlisted)}</b> shortlisted</span>
                    {p.today > 0 && <span className="trendup">+{p.today} today</span>}
                    {r && <span className="trendrate">{r.n} delegate ratings</span>}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {pulse && <p className="note" style={{ padding: "12px var(--pad) 28px" }}>Updated every few minutes. For ratings from public reviews, see <Link prefetch={false} href="/audience/">IFFK audience favourites</Link>.</p>}
    </main>
  );
}
