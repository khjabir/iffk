import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "All films at IFFK 2026" },
  description: "The full IFFK 2026 film list: every film at the 31st International Film Festival of Kerala, with filters by section, country, language, genre and streaming, plus ratings and festival history.",
  alternates: { canonical: "/films/" },
};

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
