// The shot everybody holds their breath for: the last one of the race for somebody who can still win something.
import { count } from "../core/util.ts";
import type { RaceEvent } from "./simulate.ts";

const IN_IT = 6; // places
const KNOWN = 15; // with a start one by one, so many have to be through before a place means anything
const TARGETS = 5, ROUNDS = 8;

/** Whether `e` is the last shooting of somebody who comes to it among the best. `together`: the first across the line wins. */
export function decides(events: readonly RaceEvent[], e: RaceEvent, together: boolean): boolean {
  if (e.lapped || events.some((x) => x.id === e.id && x.checkpointType === "SHOOT" && x.checkpointIndex > e.checkpointIndex)) return false;
  const before = events.filter((x) => x.checkpointIndex === e.checkpointIndex - 1), own = before.find((x) => x.id === e.id), there = before.filter((x) => x.id !== e.id && x.tEnd <= e.tStart);
  return !!own && (together || there.length >= KNOWN) && count(there, (x) => x.raceTime < own.raceTime) < IN_IT;
}
/** One shot is left; with spare rounds one target, or the last round. */
export const lastShotNext = (hits: readonly boolean[], spares: boolean): boolean => spares ? count(hits, (h) => h) === TARGETS - 1 && hits.length < ROUNDS || hits.length === ROUNDS - 1 : hits.length === TARGETS - 1;
