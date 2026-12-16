export type IndexFilm = {
  s: string;
  /** festival highlight: opening or closing film */
  ev?: "opening" | "closing";
  /** first public screening anywhere is at IFFK 2026 */
  wp?: boolean;
  /** other titles it's listed under, e.g. in IFFK notices (data/aka.json) */
  k?: string[];
  id: string;
  t: string;
  o: string | null;
  y: number | null;
  sec: string;
  grp: string;
  c: string[];
  reg: string[];
  l: string[];
  d: string[];
  g: string[];
  rt: number | null;
  rb: string;
  dec: string | null;
  era: string;
  p: string | null;
  pc?: string | null;
  p2?: string | null;
  sc: number | null;
  imdb: number | null;
  lb: number | null;
  circ: string[];
  win: number;
  fest: number;
  /** festivals it played or won at, as indexes into META.festivals */
  fz?: number[];
  ott: string[];
  rent: boolean;
  pg: string;
  tr: boolean;
};

export type Screening = {
  id?: string;
  slug: string;
  venue: string;
  start: string; // ISO local time, e.g. 2026-12-12T09:30:00+05:30
  end?: string;
  note?: string;
  /** listed earlier but missing from IFFK's latest reservation page: shown as "Not confirmed" until IFFK says */
  tbc?: boolean;
};

export type ScheduleEvent = { title: string; venue: string; start: string };
export type Venue = { name: string; area?: string; address?: string; map?: string };
/** A screening IFFK moved after the schedule came out: the screening keeps its id, so plans follow it. */
/** A screening IFFK changed after publishing: moved (same id, new venue/time), or cancelled (gone; slug = its film, instead = the film shown in its place). */
export type ScheduleChange = { id: string; was: { venue: string; start: string }; at: string; notice?: string; cancelled?: boolean; slug?: string; instead?: string; added?: boolean };
export type Schedule = { published: boolean; festival?: { start: string; end?: string }; screenings: Screening[]; events?: ScheduleEvent[]; venues?: Venue[]; source?: string; changes?: ScheduleChange[] };

export type Person = { name: string; photo: string | null; bio: string | null };

export type Film = {
  slug: string;
  iffkId: string;
  title: string;
  originalTitle: string | null;
  year: number | null;
  section: string;
  sectionGroup: string;
  countries: string[];
  regions: string[];
  continents: string[];
  languages: string[];
  directors: Person[];
  cast: string[];
  crew: { role: string; names: string[] }[];
  producers: string[];
  writers: string[];
  synopsis: string | null;
  synopsisSource: string | null;
  runtime: number | null;
  runtimeBucket: string;
  genres: string[];
  themes: string[];
  decade: string | null;
  era: string;
  poster: string | null;
  posterColor?: string | null;
  posterLarge?: string | null;
  backdropLarge?: string | null;
  stillsLarge?: (string | null)[];
  backdropColor?: string | null;
  posterSource: string | null;
  backdrop: string | null;
  stills: string[];
  trailer: { kind: "youtube" | "mp4"; id?: string; url?: string; source: string; note?: string; channel?: string; evidence?: string[] } | null;
  ratings: Record<string, { value: number; outOf: number; count?: number | null; certifiedFresh?: boolean }>;
  score: number | null;
  reviews: { url: string; rating: number | null; date: string | null; publication: string | null; critic: string | null }[];
  festivals: { event: string; slug?: string; type?: string; year: number | null; status: string; award: string | null }[];
  festivalCount: number;
  wins: { event: string; status: string; award: string | null; year?: number | null }[];
  nominations: string[];
  circuits: string[];
  certification: { guidance: string; source: string | null; india: string | null; mpa: string | null; mubi: string | null; warnings: string[] };
  ott: Record<"IN" | "US" | "GB", { provider: string; type: string; url: string; icon: string | null }[]>;
  streamingInIndia: boolean;
  links: Record<string, string>;
  matched: Record<string, boolean>;
};
