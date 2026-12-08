import type { Metadata, Viewport } from "next";
import "@fontsource/young-serif";
import "@fontsource-variable/familjen-grotesk";
import "./globals.css";
import { TabBar, Toaster, SWRegister } from "@/components/ui";
import { Analytics } from "@vercel/analytics/next";

export const metadata: Metadata = {
  title: { default: "IFFK 2026 Planner", template: "%s · IFFK 2026" },
  description: "Every film at the International Film Festival of Kerala 2026: trailers, cast and crew, ratings, festival history, streaming and your personal shortlist.",
  manifest: "/manifest.webmanifest",
  applicationName: "IFFK 2026",
  appleWebApp: { capable: true, title: "IFFK 2026", statusBarStyle: "black-translucent" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#0f2b2d",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="app">{children}</div>
        <TabBar />
        <Toaster />
        <SWRegister />
        <Analytics />
      </body>
    </html>
  );
}
