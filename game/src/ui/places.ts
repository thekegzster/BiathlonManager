// What makes the big stops look like themselves. Only for the eyes and ears: a race goes the same way without it.
import { raceKey } from "../career/calendar.ts";
import type { RaceInfo } from "../career/types.ts";
import { hash } from "../core/util.ts";
import { app } from "./app.ts";
import { luck, now } from "./race_state.ts";

export type House = "chalet" | "red" | "yellow" | "dark" | "log" | "plaster";
export interface Place {
  /** They race in the dark, under floodlights. */
  night?: boolean;
  /** Metres until everything is lost in the fog. */
  fog?: number;
  /** How high the mountains are, and how much they stand up like walls (0 to 1). */
  peaks?: number;
  walls?: number;
  /** Ski jumps behind the range, next to the size of the one on the Holmenkollen. */
  jumps?: number[];
  /** Full, loud stands. */
  loud?: boolean;
  /** What they live in around there, and how many of them can be seen. */
  houses?: [House, number];
  church?: "onion" | "spire" | "stave" | "wood";
  tower?: "arctura" | "lookout" | "domes";
  /** A slope with a chairlift. */
  lift?: boolean;
  /** Wind turbines on the hills. */
  mills?: number;
  /** Where hay dries in summer. */
  racks?: number;
  barn?: boolean;
  maypole?: boolean;
  /** The long hall where they ski in summer. */
  hall?: boolean;
  /** Brown hills, with snow only on the track and around it. */
  dry?: boolean;
  /** How many of the trees there are, where it is open country. */
  open?: number;
  /** Northern lights, on some nights. */
  polar?: boolean;
  /** The woods are white. */
  frosty?: boolean;
}
const PLACES: Record<string, Place> = {
  ANT: { peaks: 0.36, walls: 0.55, church: "spire", houses: ["chalet", 5] },
  OST: { night: true, tower: "arctura", houses: ["red", 4] },
  KON: { night: true, polar: true, houses: ["red", 7] },
  OSL: { jumps: [1], peaks: 0.09, church: "stave" },
  OBE: { fog: 175, hall: true, houses: ["plaster", 3] },
  RUH: { loud: true, peaks: 0.23, church: "onion", maypole: true, houses: ["plaster", 5] },
  NMS: { loud: true, peaks: 0.07, lift: true },
  HOC: { peaks: 0.34, walls: 0.2, church: "onion", houses: ["chalet", 5] },
  LGB: { peaks: 0.3, houses: ["chalet", 10] },
  POK: { frosty: true, peaks: 0.24, walls: 0.35, racks: 4, houses: ["dark", 3] },
  LEN: { peaks: 0.31, lift: true, houses: ["chalet", 4] },
  OTE: { peaks: 0.04, jumps: [0.62], houses: ["yellow", 4] },
  CAN: { peaks: 0.38, walls: 0.85, houses: ["log", 5] },
  SOL: { peaks: 0.27, dry: true, open: 0.22, barn: true },
  LKP: { jumps: [0.85, 0.62], peaks: 0.15, houses: ["log", 3] },
  BEI: { night: true, dry: true, open: 0.35, mills: 5 },
  PYE: { night: true, mills: 3, jumps: [0.7] },
  MART: { peaks: 0.4, walls: 0.5, houses: ["dark", 6] },
  RIDN: { peaks: 0.33, walls: 0.3, church: "spire", houses: ["plaster", 5] },
  MAD: { peaks: 0.05, tower: "lookout", houses: ["yellow", 3] },
  SJU: { peaks: 0.12, open: 0.3, houses: ["dark", 9] },
  PRE: { peaks: 0.06, open: 0.6, barn: true, houses: ["yellow", 3] },
  IDR: { peaks: 0.14, open: 0.4, lift: true, houses: ["red", 6] },
  ARB: { frosty: true, peaks: 0.1, tower: "domes", houses: ["plaster", 3] },
  BRZO: { peaks: 0.2, church: "wood", houses: ["log", 5] },
  OBR: { peaks: 0.35, walls: 0.4, church: "spire", houses: ["dark", 9] },
  GOM: { peaks: 0.37, walls: 0.25, open: 0.6, church: "spire", houses: ["dark", 6] },
  JAK: { frosty: true, peaks: 0.12, tower: "lookout", houses: ["log", 4] },
  IMA: { peaks: 0.04, open: 0.5, houses: ["yellow", 10] },
};
/** `id` as in the calendar, with or without a course of the player's own at the end. */
export const placeOf = (id: string): Place => PLACES[id.split("+")[0]] ?? {};
/** The light of a day: a blue sky, glaring sun, the low sun of the afternoon, dusk with the lamps on, or no sun at all. */
export type Mood = "clear" | "bright" | "late" | "dusk" | "flat" | "snow" | "fog" | "night";
/** The same all day long for a race; `day`: which one it is. */
export function moodOf(id: string, day: string, snow: number): Mood {
  const { night, fog } = placeOf(id), x = hash(`${id} ${day}`);
  return night ? "night" : fog ? "fog" : snow >= 0.3 ? "snow" : x < 0.24 ? "late" : x < 0.4 ? "dusk" : x < 0.6 ? "bright" : x < 0.72 ? "flat" : "clear";
}
/** Another day every season, and in every quick race. */
export const dayOf = (race: RaceInfo | null, more = ""): string => race ? `${raceKey(race)} ${app.career?.season ?? ""}` : more;
export const dayHere = (): string => dayOf(now.career, `${now.venue_id} ${luck}`);
/** Where the race on screen is. */
export const placeHere = (): Place => placeOf(now.venue_id);
