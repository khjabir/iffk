import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "Trending at IFFK 2026: films delegates are shortlisting" },
  description: "The IFFK 2026 films most delegates have on their Must see and Maybe lists, what's rising today, and delegate ratings from the 31st International Film Festival of Kerala.",
  alternates: { canonical: "/trending/" },
};

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
