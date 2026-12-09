import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "Search IFFK 2026 films" },
  description: "Search every film at IFFK 2026 by title, original title, director, cast, country or language.",
  alternates: { canonical: "/search/" },
};

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
