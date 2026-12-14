"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Stars } from "@/components/rate";
import { Avatar, photoSrc } from "@/components/avatar";
import { VerifiedTick } from "@/components/verified";
import { HeartIcon } from "@/components/likes";
import { TagText } from "@/components/take";
import { Poster, toast, TopBar } from "@/components/ui";
import { BY_SLUG } from "@/lib/data";
import { RID } from "@/lib/listsync";
import { fmtStars } from "@/lib/stars";
import { actions, useStore } from "@/lib/store";
import { backendEnabled } from "@/lib/track";

type R = { slug: string; stars: number; body: string; ts: string; edited: boolean; likes?: number };
type Data = { name: string; av?: string; reviews: R[] };

const date = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
/** Two ratings "agree" when they're within ¾ of a star of each other. */
const AGREE = 0.75;

/** A verified reviewer's public page: their reviews, how often they agree with you, and Trust. */
export default function Reviewer() {
  const [id, setId] = useState<string | null>(null);
  const [data, setData] = useState<Data | null | undefined>(undefined);
  const trust = useStore((s) => (id ? s.trust?.[id] : undefined));
  const list = useStore((s) => s.list);
  const trusted = !!trust && !trust.off;

  useEffect(() => {
    const v = new URLSearchParams(location.search).get("id") || "";
    if (!RID.test(v)) { setData(null); return; }
    setId(v);
    (async () => {
      if (!(await backendEnabled())) return setData(null);
      const r = await fetch(`/api/author/?id=${v}`);
      setData(r.ok ? await r.json() : null);
    })().catch(() => setData(null));
  }, []);

  if (data === undefined) return <main><TopBar title="Reviewer" /><p className="note" style={{ padding: "24px var(--pad)" }}>Loading…</p></main>;
  if (!data || !id) return (
    <main><TopBar title="Reviewer" />
      <div className="empty"><h2>Reviewer not found</h2><p>Their reviews may have been removed, or you’re offline.</p><Link prefetch={false} href="/" className="btn primary press">Back to the programme</Link></div>
    </main>
  );

  const reviews = data.reviews;
  const likes = reviews.reduce((a, r) => a + (r.likes ?? 0), 0);
  const both = reviews.filter((r) => list[r.slug]?.stars);
  const agree = both.filter((r) => Math.abs(Number(list[r.slug]!.stars) - r.stars) <= AGREE).length;
  const toggle = () => {
    actions.setTrust(id, data.name, !trusted);
    toast(trusted ? `${data.name} removed from your trusted reviewers` : `Trusted. ${data.name}’s reviews now show first`);
  };

  return (
    <main>
      <TopBar title={data.name} />
      <div className="rvhead">
        <Avatar name={data.name} seed={id} size={56} src={photoSrc(id, data.av)} />
        <div>
          <h1>{data.name} <VerifiedTick size={22} /></h1>
          <p>{reviews.length} {reviews.length === 1 ? "review" : "reviews"}{likes > 0 && <span className="rvlikes"><HeartIcon on size={14} />{likes} {likes === 1 ? "like" : "likes"}</span>}</p>
        </div>
      </div>

      <div className="rvtrust">
        {both.length > 0 ? (
          <p className="rvagree"><b>You agree on {agree} of {both.length}</b> {both.length === 1 ? "film" : "films"} you’ve both rated{agree / both.length >= 0.6 && both.length >= 2 ? ". A like-minded reviewer." : "."}</p>
        ) : <p className="note">Rate films you’ve seen and this shows how often you agree with {data.name}.</p>}
        <button className={`btn ${trusted ? "quiet" : "primary"} press`} aria-pressed={trusted} onClick={toggle}>{trusted ? "✓ Trusted" : "Trust this reviewer"}</button>
        <small>{trusted ? `Their reviews show first on every film page, marked Trusted. ` : "Trusted reviewers’ reviews show first on every film page. "}Only you see who you trust.</small>
      </div>

      <h2 className="rvlisthead">Reviews</h2>
      <div className="rvlist">
        {reviews.map((r) => {
          const f = BY_SLUG[r.slug];
          const mine = list[r.slug]?.stars;
          return (
            <article key={r.slug} className="rvitem">
              <Link prefetch={false} href={`/film/${r.slug}/`} className="rvfilm press">
                <Poster f={f} width={44} />
                <div><b>{f.t}</b><small>{date(r.ts)}{r.edited ? ", edited" : ""}</small></div>
              </Link>
              <div className="rvstars"><Stars value={r.stars} />{mine ? <small>You: ★ {fmtStars(Number(mine))}</small> : null}{!!r.likes && <small className="rvlikes"><HeartIcon on size={13} />{r.likes}</small>}</div>
              <p><TagText text={r.body} /></p>
            </article>
          );
        })}
      </div>
    </main>
  );
}
