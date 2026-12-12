import type { NextConfig } from "next";

// public address of the site, baked into the build for search engines and link previews
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

// which build this is: phones that keep the app open compare it with the live one (components/updater.tsx)
const BUILD = process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || Date.now().toString(36);

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_SITE_URL: SITE_URL, NEXT_PUBLIC_BUILD: BUILD },
  // A normal Next.js build: pages are still pre-rendered (static), and /api routes run as Vercel Functions.
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  serverExternalPackages: ["@electric-sql/pglite"],
  // Let phones keep images and logos instead of asking the server again on every visit (each ask is a billed CDN request).
  // They never change at the same address; a changed image gets a new file name.
  // The old address (NEXT_PUBLIC_MOVE_FROM) keeps the old app manifest, so its installed icon stays "IFFK 2026"
  // and the new one is "IFFK Planner": easy to tell which icon to remove.
  async rewrites() {
    const old = (process.env.NEXT_PUBLIC_MOVE_FROM ?? "").split(/[\s,]+/).filter(Boolean);
    return { beforeFiles: old.map((host) => ({ source: "/manifest.webmanifest", has: [{ type: "host" as const, value: host.split(":")[0] }], destination: "/manifest-old.webmanifest" })), afterFiles: [], fallback: [] };
  },
  async headers() {
    const keep = (days: number) => [{ key: "Cache-Control", value: `public, max-age=${days * 86400}, stale-while-revalidate=${7 * 86400}` }];
    return [
      { source: "/img/:path*", headers: keep(30) },
      { source: "/logos/:path*", headers: keep(30) },
      { source: "/brand/:path*", headers: keep(30) },
      { source: "/icons/:path*", headers: keep(7) },
      { source: "/:file(taste.json|search-extra.json)", headers: [{ key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=86400" }] },
    ];
  },
};

export default nextConfig;
