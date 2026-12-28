// The moment that decided who won: the shot that cost the win, a pass on the last lap, or a sprint
// to the line. Many races don't have one.
import { sortBy, sum } from "../core/util.ts";
import { FORMATS } from "./formats.ts";
import type { Race, RaceEvent } from "./simulate.ts";

export interface TurningPoint {
  kind: "shot" | "pass" | "sprint";
  /** Whom it is about, and in a pass the one who was passed. */
  name: string;
  other?: string;
  /** Race time. */
  at: number;
  /** The shooting, and which of its shots it was. */
  checkpoint?: number;
  shot?: number;
}
const CLOSE = 1.2; // seconds between the first two that make it a sprint...
const CLOSE_CLOCK = 0.8; // ...and in a race against the clock
const NEAR = 8; // so many were in it
const HEARD = 0.85; // a loop is a little quicker for some

/** `wins`: the first across the line wins. */
export function turningPoint({ events, engine }: Race, wins: boolean): TurningPoint | null {
  const { penalty } = FORMATS[engine.draws[0]!.raceType], end = Math.max(...events.map((e) => e.checkpointIndex));
  const home = sortBy(events.filter((e) => e.checkpointIndex === end && e.isFinish && !e.lapped), (e) => e.raceTime), [first, second] = home;
  if (!first || !second) return null;
  const gap = second.raceTime - first.raceTime, lastShots = (id: string) => events.findLast((e) => e.id === id && e.checkpointType === "SHOOT" && !e.lapped);
  if (wins && gap < CLOSE) return { kind: "sprint", name: first.fullName, other: second.fullName, at: first.tEnd };

  // Whoever would have won without the last misses, by the most
  const lost = home.slice(1, NEAR).flatMap((e) => { const s = lastShots(e.id); return s?.misses ? [{ s, by: HEARD * penalty * s.misses - (e.raceTime - first.raceTime) }] : []; }).filter((x) => x.by > 0);
  const [worst] = sortBy(lost, (x) => -x.by);
  if (worst) {
    const { s } = worst, shot = s.shotHits!.lastIndexOf(false);
    return { kind: "shot", name: s.fullName, at: s.tStart + sum(s.shotTimes!.slice(0, shot + 1)), checkpoint: s.checkpointIndex, shot };
  }
  if (!wins) return gap < CLOSE_CLOCK ? { kind: "sprint", name: (first.tEnd > second.tEnd ? first : second).fullName, at: Math.max(first.tEnd, second.tEnd) } : null;

  // The last time the winner took the lead from somebody on the way home
  const from = lastShots(first.id)?.checkpointIndex ?? 0, way = (id: string) => events.filter((e) => e.id === id && e.checkpointIndex >= from), own = way(first.id);
  const passes = home.slice(1, 4).flatMap((x) => {
    const theirs = new Map(way(x.id).map((e): [number, RaceEvent] => [e.checkpointIndex, e]));
    return own.slice(1).flatMap((e, i) => {
      const before = theirs.get(own[i].checkpointIndex), after = theirs.get(e.checkpointIndex);
      if (!before || !after) return [];
      const behind = own[i].tEnd - before.tEnd, ahead = after.tEnd - e.tEnd;
      return behind > 0.2 && ahead > 0 ? [{ other: x.fullName, at: e.tStart + e.segmentSeconds * behind / (behind + ahead) }] : [];
    });
  });
  const [last] = sortBy(passes, (p) => -p.at);
  return last ? { kind: "pass", name: first.fullName, ...last } : null;
}
