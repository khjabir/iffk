import type { Metadata, Viewport } from "next";
import "@fontsource/young-serif";
import "@fontsource-variable/familjen-grotesk";
import "./globals.css";
import { TabBar, Toaster, SWRegister } from "@/components/ui";
import { CloudSync } from "@/components/cloudsync";
import { PageTrack } from "@/components/pagetrack";
import { MoveNotice } from "@/components/move";
import { moveScript } from "@/lib/move";
import { SITE_URL, SITE_NAME, SITE_TITLE, SITE_DESCRIPTION, KEYWORDS } from "@/lib/site";
import { ScheduleChangeNotice } from "@/components/moved";
import { Updater } from "@/components/updater";
import { RailMemory } from "@/components/railmemory";
import { NetStatus } from "@/components/netstatus";
import { Invite } from "@/components/invite";

const verification: Metadata["verification"] = {
  ...(process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : {}),
  ...(process.env.BING_SITE_VERIFICATION ? { other: { "msvalidate.01": process.env.BING_SITE_VERIFICATION } } : {}),
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_TITLE, template: "%s · IFFK 2026" },
  description: SITE_DESCRIPTION,
  keywords: KEYWORDS,
  manifest: "/manifest.webmanifest",
  applicationName: SITE_NAME,
  category: "entertainment",
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  openGraph: { type: "website", siteName: SITE_NAME, locale: "en_IN", title: SITE_TITLE, description: SITE_DESCRIPTION, images: [{ url: "/og.png", width: 1200, height: 630, alt: "IFFK 2026 Planner" }] },
  twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION, images: ["/og.png"] },
  verification,
  appleWebApp: { capable: true, title: "IFFK 2026", statusBarStyle: "black-translucent" },
  // Google shows a site's icon in search results: square, a multiple of 48px, and also looks for /favicon.ico
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/icons/icon-96.png", sizes: "96x96", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
  formatDetection: { telephone: false },
};

// tells search engines what the site is called, so results show "IFFK 2026 Planner" rather than the address
const websiteLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  alternateName: ["IFFK 2026", "31st IFFK planner"],
  url: `${SITE_URL}/`,
  inLanguage: "en-IN",
  description: SITE_DESCRIPTION,
};

export const viewport: Viewport = {
  themeColor: "#0f2b2d",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const MOVE = moveScript();

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      {MOVE && <head><script dangerouslySetInnerHTML={{ __html: MOVE }} /></head>}
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteLd) }} />
        <div className="app">{children}</div>
        <TabBar />
        <Toaster />
        <NetStatus />
        <Invite />
        <SWRegister />
        <CloudSync />
        <PageTrack />
        <MoveNotice />
        <ScheduleChangeNotice />
        <Updater />
        <RailMemory />
      </body>
    </html>
  );
}
