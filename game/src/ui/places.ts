// What makes the big stops look like themselves. Only for the eyes and ears: a race goes the same way without it.
import { now } from "./race_state.ts";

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
  ANT: { peaks: 0.35, walls: 1 },
  OST: { night: true },
  KON: { night: true },
  OSL: { jump: true, peaks: 0.09 },
  OBE: { fog: 175 },
  RUH: { loud: true },
  NMS: { loud: true },
  HOC: { peaks: 0.34, walls: 0.35 },
  LGB: { peaks: 0.3, chalets: true },
  POK: { frosty: true },
};
/** `id` as in the calendar, with or without a course of the player's own at the end. */
export const placeOf = (id: string): Place => PLACES[id.split("+")[0]] ?? {};
/** Where the race on screen is. */
export const placeHere = (): Place => placeOf(now.venue_id);
