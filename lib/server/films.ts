import "server-only";
import raw from "@/data/index.json";
import type { IndexFilm, Schedule } from "@/lib/types";

const data = raw as unknown as { films: IndexFilm[]; schedule: Schedule };
export const FILMS = data.films;
export const BY_SLUG: Record<string, IndexFilm> = Object.fromEntries(FILMS.map((f) => [f.s, f]));
export const SCHEDULE: Schedule = data.schedule ?? { published: false, screenings: [] };
