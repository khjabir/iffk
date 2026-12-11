import type { Metadata } from "next";

// reviewer pages hold names people chose for themselves: not for search engines
export const metadata: Metadata = { title: "Reviewer", robots: { index: false, follow: true } };

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
