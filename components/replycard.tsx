"use client";
import Link from "next/link";
import { replyKey, useReplies } from "@/lib/replies";
import { track } from "@/lib/track";

/**
 * Home: "The developer replied" while a reply to your feedback is unread, so it isn't missed under the heart. It shows
 * the start of the newest message and opens the conversation; once you've read it there, the card goes.
 */
export function ReplyCard() {
  const { list, seen } = useReplies();
  const unread = list.filter((x) => !seen.includes(replyKey(x)));
  if (!unread.length) return null;
  const x = unread[0];
  const team = [x.reply, ...(x.thread ?? []).filter((m) => m.w === "team").map((m) => m.b)];
  const latest = team[team.length - 1] ?? "";
  return (
    <Link href="/likes/#replies" prefetch={false} className="nowcard live replycard press" onClick={() => track("homecard", null, "reply")}>
      <span className="replycard-mark" aria-hidden>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5h16v11H9l-5 4z" /></svg>
      </span>
      <span className="nowmain">
        <small className="nowlabel">{unread.length > 1 ? `${unread.length} replies from the developer` : "The developer replied to you"}</small>
        <b className="replycard-text">{latest}</b>
        <small className="nowmeta">Read and reply</small>
      </span>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden style={{ opacity: 0.5 }}><path d="m9 6 6 6-6 6" /></svg>
    </Link>
  );
}
