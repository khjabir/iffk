import Link from "next/link";
export default function NotFound() {
  return (
    <main className="empty" style={{ paddingTop: 120 }}>
      <h2>This page isn’t in the programme</h2>
      <p>The link may be old, or the film was renamed on iffk.in.</p>
      <Link prefetch={false} href="/" className="btn primary press">Back to the programme</Link>
    </main>
  );
}
