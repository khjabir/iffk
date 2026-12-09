"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { FACET, facetCounts, filmsHref, type FacetKey } from "@/lib/data";
import { TopBar } from "@/components/ui";
import { I } from "@/components/icons";
import { FacetLogo } from "@/components/facetlogo";
import { sectionCode } from "@/lib/sections";

export default function FacetView({ facet }: { facet: FacetKey }) {
  const def = FACET[facet];
  const all = useMemo(() => facetCounts(facet), [facet]);
  const [q, setQ] = useState("");
  const vals = q ? all.filter((v) => v.value.toLowerCase().includes(q.toLowerCase()) || (facet === "section" && sectionCode(v.value)?.toLowerCase() === q.trim().toLowerCase())) : all;
  const max = Math.max(...all.map((v) => v.count));
  const long = all.length > 14;
  return (
    <main>
      <TopBar title={def.label} />
      <div className="largetitle">
        <h1>{def.label}</h1>
        <p>{def.hint}. {all.length} {all.length === 1 ? "option" : "options"}.</p>
      </div>
      {long && (
        <label className="searchbox">
          <I.search />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search this list" enterKeyHint="search" />
        </label>
      )}
      <div className="group">
        {vals.map((v) => (
          <Link key={v.value} href={filmsHref({ [facet]: [v.value] })} className="cell press" prefetch={false}>
            <div className="main">
              <b className="withlogo"><FacetLogo facet={facet} value={v.value} />{facet === "section" && sectionCode(v.value) && <span className="seccode inline">{sectionCode(v.value)}</span>}{v.value}</b>
              <div className="bar"><i style={{ width: `${Math.max(4, (v.count / max) * 100)}%` }} /></div>
            </div>
            <span className="count">{v.count}</span>
            <I.chev />
          </Link>
        ))}
        {!vals.length && <div className="cell"><div className="main"><small>Nothing matches “{q}”.</small></div></div>}
      </div>
    </main>
  );
}
