import type { MetadataRoute } from "next";
import { FILMS, FACETS } from "@/lib/data";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const page = (path: string, priority: number, changeFrequency: "daily" | "weekly" = "daily") => ({ url: `${SITE_URL}${path}`, lastModified: now, changeFrequency, priority });
  return [
    page("/", 1),
    page("/films/", 0.9),
    page("/schedule/", 0.9),
    page("/browse/", 0.7),
    page("/audience/", 0.7),
    page("/trending/", 0.7),
    page("/gems/", 0.6),
    page("/search/", 0.4, "weekly"),
    page("/privacy/", 0.2, "weekly"),
    ...FACETS.map((f) => page(`/browse/${f.key}/`, 0.6, "weekly")),
    ...FILMS.map((f) => page(`/film/${f.s}/`, 0.8)),
  ];
}
