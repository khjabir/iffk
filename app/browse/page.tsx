import Link from "next/link";
import { FACETS, facetCounts } from "@/lib/data";
import { I } from "@/components/icons";

export const metadata = { title: "Browse" };

const GROUPS: { title: string; keys: string[] }[] = [
  { title: "Programme", keys: ["section", "group", "honours", "circuit"] },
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
