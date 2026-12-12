import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "Hidden gems at IFFK 2026: well-rated films few delegates have picked" },
  description: "Films at the 31st IFFK rated highly by audiences and festival juries that few delegates have shortlisted yet.",
  alternates: { canonical: "/gems/" },
};

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
