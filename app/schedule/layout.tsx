import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "IFFK 2026 schedule" },
  description: "Screening schedule for IFFK 2026, the 31st International Film Festival of Kerala, Thiruvananthapuram, 11–18 December 2026: films by day, theatre and time, and your own plan.",
  alternates: { canonical: "/schedule/" },
};

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
