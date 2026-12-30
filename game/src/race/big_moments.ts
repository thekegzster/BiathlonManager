// The moments a race is about, for those who neither watch all of it nor skip it: a shooting with a
// place to win or lose, the last climb with rivals around, a sprint to the line. Only what can be
// known at that point counts, and every race has at least one.
import { clamp, count, groupBy, sortBy, sum, top } from "../core/util.ts";
import type { Call } from "./live.ts";
import { climbTime } from "./climb.ts";
import type { Race, RaceEvent } from "./simulate.ts";

export interface BigMoment {
  key: string;
  kind: "shoot" | "climb" | "sprint";
  name: string;
  /** When it is shown from, when it happens and when it is over. */
  from: number;
  at: number;
  to: number;
  checkpoint: number;
  title: string;
  /** Their place when it begins; null against the clock, before enough others have come by. */
  place: number | null;
  /** From 0 to 1, and a little more. */
  weight: number;
}
const ENOUGH = 0.6; // what is worth stopping for
export const MOST = 4;
const LEAD = { shoot: 6, climb: 9, sprint: 7 }; // seconds to take it in; before a shooting they are seen coming in as well
const AFTER = 4;
const SEEN = 10; // against the clock a place means something once so many have come by
const WORTH: [number, number][] = [[1, 1], [3, 0.92], [6, 0.78], [10, 0.62], [20, 0.45], [30, 0.35], [40, 0.28], [Infinity, 0.15]];
const worth = (place: number) => WORTH.find(([p]) => place <= p)![1];

/** Everything still to come from `t` on. `calls`: climbs and sprints with somebody close by; `rating`: how strong everyone is. */
function ahead({ events, engine }: Race, nation: string, wins: boolean, calls: Call[], rating: (id: string) => number, t: number): BigMoment[] {
  const at = groupBy(events, (e) => e.checkpointIndex), final = events.reduce((m, e) => e.checkpointType === "SHOOT" ? Math.max(m, e.checkpointIndex) : m, 0), stages = sortBy([...new Set(events.filter((e) => e.checkpointType === "SHOOT").map((e) => e.checkpointIndex))], (k) => -k);
  const placeOf = (e: RaceEvent) => {
    const before = at.get(e.checkpointIndex - 1) ?? [], me = before.find((x) => x.id === e.id);
    if (!me) return { place: null, expected: Infinity };
    const there = wins ? before : before.filter((x) => x.tEnd <= me.tEnd), place = count(there, (x) => x.raceTime < me.raceTime) + 1;
    return { place: wins || there.length > SEEN ? place : null, expected: count(there, (x) => rating(x.id) > rating(e.id)) + 1 };
  };
  const mine = events.filter((e) => e.nation === nation && !e.lapped);
  const shootings = mine.filter((e) => e.checkpointType === "SHOOT" && e.tStart - LEAD.shoot > t).map((e): BigMoment => {
    const { place, expected } = placeOf(e), left = stages.indexOf(e.checkpointIndex), clean = sum(mine.filter((x) => x.fullName === e.fullName && x.checkpointType === "SHOOT" && x.tEnd <= e.tStart).map((x) => x.misses!)) === 0;
    // Better than anyone thought: that is a story, too
    const surprise = place === null ? 0 : clamp(0.02 * (expected - place), 0, 0.2);
    return {
      key: `shoot ${e.fullName} ${e.checkpointIndex}`, kind: "shoot", name: e.fullName, from: e.tStart - LEAD.shoot, at: e.tStart, to: e.tEnd + AFTER, checkpoint: e.checkpointIndex, place,
      title: `${e.checkpointIndex === final ? "Last" : e.checkpointLabel.includes("prone") ? "Prone" : "Standing"} shooting`,
      weight: (place === null ? 0.5 * worth(expected) : worth(place) + surprise + (clean && left === 0 ? 0.08 : 0)) * ([1, 0.72, 0.58][left] ?? 0.5),
    };
  });
  const others = calls.filter((c) => (c.kind === "climb" || c.kind === "sprint") && c.at - LEAD[c.kind] > t).flatMap((c): BigMoment[] => {
    const climb = c.kind === "climb", e = mine.find((x) => x.fullName === c.name && x.lap === c.lap && x.tStart <= c.at && x.tEnd > c.at);
    if (!e) return [];
    const { place } = placeOf(e), here = place ?? count(at.get(e.checkpointIndex)!, (x) => x.raceTime < e.raceTime) + 1;
    return [{
      key: `${c.kind} ${c.name} ${e.checkpointIndex}`, kind: climb ? "climb" : "sprint", name: c.name, from: c.at - LEAD[climb ? "climb" : "sprint"], at: c.at, to: (climb ? c.at + climbTime(e, engine.course).seconds : e.tEnd) + AFTER, checkpoint: e.checkpointIndex, place: here,
      title: climb ? c.slot === "last" ? "The last climb" : "The big climb" : "The final sprint", weight: worth(here) * (climb ? c.slot === "last" ? 0.85 : 0.6 : 0.98),
    }];
  });
  return [...shootings, ...others];
}

/** The next one after `t`, or null when nothing is left worth stopping for. `seen`: how many there were already. */
export function nextMoment(race: Race, nation: string, wins: boolean, calls: Call[], rating: (id: string) => number, t: number, seen: number): BigMoment | null {
  const all = ahead(race, nation, wins, calls, rating, t);
  // When teammates come to the range together, it is about one of them
  const alone = all.filter((m) => m.kind !== "shoot" || !all.some((o) => o !== m && o.kind === "shoot" && Math.abs(o.at - m.at) < 45 && (o.weight > m.weight || (o.weight === m.weight && o.at < m.at))));
  let chosen = top(alone.filter((m) => m.weight >= ENOUGH), MOST - seen, (m) => m.weight);
  if (!chosen.length && !seen) chosen = top(alone, 1, (m) => m.weight);
  return sortBy(chosen, (m) => m.from)[0] ?? null;
}
