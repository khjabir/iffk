import "server-only";
import raw from "@/data/index.json";
import type { IndexFilm } from "@/lib/types";

export const FILMS = (raw as unknown as { films: IndexFilm[] }).films;
export const BY_SLUG: Record<string, IndexFilm> = Object.fromEntries(FILMS.map((f) => [f.s, f]));
