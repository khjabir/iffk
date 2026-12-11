"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { actions } from "@/lib/store";
import { MOVED_KEY } from "@/lib/move";

type Note = { merge?: Parameters<typeof actions.importMoved>[0]; account?: boolean; installed?: boolean };

/** Once, after arriving from the old web address: finish merging the lists and say what happened. */
export function MoveNotice() {
  const [note, setNote] = useState<Note | null>(null);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(MOVED_KEY);
      if (!raw) return;
      const n = JSON.parse(raw) as Note;
      if (n.merge) { actions.importMoved(n.merge); delete n.merge; sessionStorage.setItem(MOVED_KEY, JSON.stringify(n)); }
      setNote(n);
    } catch {}
  }, []);
  if (!note) return null;
  const close = () => { try { sessionStorage.removeItem(MOVED_KEY); } catch {} setNote(null); };
  return (
    <div className="movenote" role="status">
      <b>We’ve moved to {location.host}</b>
      <p>Your lists, screenings and ratings came with you.
        {note.account && <> Sign in again in <Link prefetch={false} href="/profile/" onClick={close}>Profile</Link> to keep them syncing.</>}
        {note.installed && <> If you added the app to your home screen, add it again from here; the old icon still brings you to this address.</>}
      </p>
      <button className="linkbtn press" onClick={close}>OK</button>
    </div>
  );
}
