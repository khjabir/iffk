"use client";
import Link from "next/link";
import { gemLine, useGems } from "@/components/gems";
import { Row, TopBar } from "@/components/ui";

export default function Gems() {
  const gems = useGems();
  return (
    <main>
      <TopBar title="Hidden gems" />
      <div className="largetitle">
        <h1>Hidden gems</h1>
        <p>Films rated highly by audiences online (IMDb, Letterboxd, MUBI) and by festival juries, that few delegates have on their lists yet. Only films still to screen, and none already on your own list.</p>
      </div>
      {gems === undefined && <p className="note" style={{ padding: "16px var(--pad)" }}>Loading…</p>}
      {gems === null && <div className="empty"><h2>Not available right now</h2><p>Hidden gems need a connection. Try again when you’re online.</p></div>}
      {gems && !gems.length && (
        <div className="empty">
          <h2>No hidden gems left</h2>
          <p>Every well-rated film still to screen is either popular already or on your list. Nice work.</p>
          <Link prefetch={false} href="/films/" className="btn primary press">Browse the programme</Link>
        </div>
      )}
      {gems && gems.length > 0 && (
        <div className="rows">
          {gems.map((g) => (
            <div key={g.f.s} className="rankrow">
              <Row f={g.f} quick />
              <p className="rankmeta gemmeta">{gemLine(g)}</p>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
