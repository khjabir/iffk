import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "Privacy policy · IFFK 2026 Planner" },
  description: "What the IFFK 2026 Planner collects, why, who it is shared with, how long it is kept, and your choices.",
  alternates: { canonical: "/privacy/" },
};

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
