// What makes the big stops look like themselves. Only for the eyes and ears: a race goes the same way without it.
import { raceKey } from "../career/calendar.ts";
import type { RaceInfo } from "../career/types.ts";
import { hash } from "../core/util.ts";
import { snowAt } from "../race/weather.ts";
import { app } from "./app.ts";
import { luck, now } from "./race_state.ts";

export interface Place {
  /** They race in the dark, under floodlights. */
  night?: boolean;
  /** Metres until everything is lost in the fog. */
  fog?: number;
  /** How high the mountains are, and how much they stand up like walls (0 to 1). */
  peaks?: number;
  walls?: number;
  /** The big hill behind the range. */
  jump?: boolean;
  /** Full, loud stands. */
  loud?: boolean;
  /** Wooden houses behind the stands. */
  chalets?: boolean;
  /** The woods are white. */
  frosty?: boolean;
}
const PLACES: Record<string, Place> = {
  ANT: { peaks: 0.36, walls: 0.55 },
  OST: { night: true },
  KON: { night: true },
  OSL: { jump: true, peaks: 0.09 },
  OBE: { fog: 175 },
  RUH: { loud: true },
  NMS: { loud: true },
  HOC: { peaks: 0.34, walls: 0.2 },
  LGB: { peaks: 0.3, chalets: true },
  POK: { frosty: true },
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
let flakes = 0;
/** For a practice, which has no race around it. */
export const snowing = (snow: number): void => { flakes = snow; };
export const dayHere = (): string => dayOf(now.career, `${now.venue_id} ${luck}`);
export const moodHere = (snow = now.race ? snowAt(now.race.engine, now.time) : flakes): Mood => moodOf(now.venue_id, dayHere(), snow);
/** Where the race on screen is. */
export const placeHere = (): Place => placeOf(now.venue_id);
