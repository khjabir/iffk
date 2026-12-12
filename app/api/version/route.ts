// Which build is live, for phones that keep the app open for days (components/updater.tsx).
// Built once with the site and served as a static file by Vercel's edge: no function runs.
export const dynamic = "force-static";

export function GET() {
  return Response.json({ v: process.env.NEXT_PUBLIC_BUILD ?? "dev" });
}
