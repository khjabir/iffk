import Link from "next/link";
import { FACETS, facetCounts } from "@/lib/data";
import { I } from "@/components/icons";

export const metadata = {
  title: { absolute: "Browse IFFK 2026 films" },
  description: "Browse the IFFK 2026 programme by section, country, language, genre, director and festival: every film at the 31st International Film Festival of Kerala.",
  alternates: { canonical: "/browse/" },
};

const GROUPS: { title: string; keys: string[] }[] = [
  { title: "Programme", keys: ["section", "group", "honours", "circuit", "festival"] },
  { title: "Where it's from", keys: ["country", "region", "language"] },
  { title: "What it is", keys: ["genre", "era", "decade", "runtime", "director"] },
  { title: "Help deciding", keys: ["rating", "guidance", "streaming"] },
];

export default function Browse() {
  return (
    <main>
      <div className="largetitle" style={{ paddingTop: "calc(var(--safe-top) + 26px)" }}>
        <h1>Browse</h1>
        <p>Every way to slice the programme.</p>
      </div>
      <h2 className="group-title">From festival-goers</h2>
      <div className="group">
        <Link href="/audience/" className="cell press" prefetch={false}>
          <div className="main"><b>IFFK audience favourites</b><small>Films ranked by reviews posted in this app, once they have 5 or more</small></div>
          <I.chev />
        </Link>
      </div>
      {GROUPS.map((g) => (
        <section key={g.title}>
          <h2 className="group-title">{g.title}</h2>
          <div className="group">
            {g.keys.map((k) => {
              const def = FACETS.find((f) => f.key === k)!;
              const vals = facetCounts(def.key);
              return (
                <Link key={k} href={`/browse/${k}/`} className="cell press" prefetch={false}>
                  <div className="main">
                    <b>{def.label}</b>
                    <small>{vals.slice(0, 3).map((v) => v.value).join(", ")}{vals.length > 3 ? ` and ${vals.length - 3} more` : ""}</small>
                  </div>
                  <I.chev />
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </main>
  );
}
