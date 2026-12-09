import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "IFFK 2026 audience favourites and reviews" },
  description: "The best-rated films at IFFK 2026 according to festival delegates: verified ratings and reviews from the 31st International Film Festival of Kerala.",
  alternates: { canonical: "/audience/" },
};

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
