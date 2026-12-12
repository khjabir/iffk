"use client";
import Link from "next/link";
import { actions, useStore } from "@/lib/store";
import { toast } from "./ui";
import { VerifiedTick } from "./verified";

/** Profile: the reviewers you trust, with a link to each and a way to stop trusting them. */
export function TrustedReviewers() {
  const trust = useStore((s) => s.trust);
  const people = Object.entries(trust ?? {}).filter(([, t]) => !t.off).sort((a, b) => a[1].n.localeCompare(b[1].n));
  if (!people.length) return null;
  return (
    <>
      <h2 className="group-title">Reviewers you trust</h2>
      <div className="group">
        {people.map(([id, t]) => (
          <div key={id} className="cell trustcell">
            <Link prefetch={false} href={`/reviewer/?id=${id}`} className="main press"><b>{t.n || "Reviewer"} <VerifiedTick size={14} /></b><small>Their reviews show first on every film</small></Link>
            <button className="linkbtn press" onClick={() => { actions.setTrust(id, t.n, false); toast(`${t.n || "Reviewer"} removed from your trusted reviewers`); }}>Remove</button>
          </div>
        ))}
      </div>
    </>
  );
}
