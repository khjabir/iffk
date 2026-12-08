import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A normal Next.js build: pages are still pre-rendered (static), and /api routes run as Vercel Functions.
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default nextConfig;
