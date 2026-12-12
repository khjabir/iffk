import type { Metadata } from "next";
import { HomePage } from "@/components/home";

// the home page's own address, so search engines know www.iffk.app/ is the one to show
export const metadata: Metadata = { alternates: { canonical: "/" } };

export default function Page() {
  return <HomePage />;
}
