// Where the first across the line wins, whoever the leader catches a lap down has to leave
// the race. Their last event is cut off where it happened (`lapped`); they, and a relay
// team's later legs, have no events after that and so no finish.
import { groupBy, sum } from "../core/util.ts";
import type { RaceEvent } from "./simulate.ts";
import { RANGE_AT } from "./formats.ts";
import { LAP_PARTS } from "./simulate.ts";

export function pullLapped(events: RaceEvent[]): RaceEvent[] {
  const legLaps: number[] = [];
  for (const e of events) if (e.leg) legLaps[e.leg - 1] = e.laps;
  const lapOf = (e: RaceEvent) => e.lap + (e.leg ? sum(legLaps.slice(0, e.leg - 1)) : 0);
  // The same points on every lap; the finish is another one than the range
  const pointOf = (e: RaceEvent) => e.checkpointType === "SHOOT" ? LAP_PARTS + 1 : e.part;
  // A lap that ends at the line goes on past the range: how much further they are than at the same point of another one
  const home = new Set(events.filter((e) => e.isFinish && e.checkpointType !== "SHOOT").map((e) => e.leg ?? 1));
  const further = (e: RaceEvent) => e.lap === e.laps && e.checkpointType !== "SHOOT" && home.has(e.leg ?? 1) ? (1 - RANGE_AT) * (e.part / LAP_PARTS) ** 2 : 0;
  const first = new Map<number, number>(), more = new Map<number, number>();
  let laps = 0;
  for (const e of events) {
    const key = lapOf(e) * 10 + pointOf(e);
    first.set(key, Math.min(first.get(key) ?? Infinity, e.tEnd));
    more.set(key, further(e));
    laps = Math.max(laps, lapOf(e));
  }
  /** How far the leader is behind them, a lap ahead. */
  const margin = (e: RaceEvent): number | null => {
    const lap = lapOf(e), point = pointOf(e), key = (lap + 1) * 10 + point, next = first.get(key);
    return next === undefined || (lap + 1 === laps && point === LAP_PARTS) ? null : next - e.tEnd + (further(e) - more.get(key)!) * LAP_PARTS * e.segmentSeconds;
  };

  const drop = new Set<RaceEvent>();
  for (const rows of groupBy(events, (e) => e.id).values()) {
    rows.sort((a, b) => a.checkpointIndex - b.checkpointIndex);
    const margins = rows.map(margin), at = margins.findIndex((m) => m !== null && m < 0);
    if (at < 0) continue;
    rows.slice(at + 1).forEach((e) => drop.add(e));
    const e = rows[at];
    // On the range they may finish shooting; out on the course they stop when caught
    if (e.checkpointType === "SHOOT") continue;
    const before = margins.slice(0, at).findLast((m) => m !== null);
    const share = before != null ? before / (before - margins[at]!) : 0.5;
    const cut = e.tStart + share * e.segmentSeconds;
    e.raceTime += cut - e.tEnd;
    e.tEnd = cut;
    e.lapped = true;
    e.isFinish = false;
  }
  return events.filter((e) => !drop.has(e));
}

// Asked for many times during a race
const known = new WeakMap<readonly RaceEvent[], Map<string, number>>();

/** Who was lapped, and when. */
export function lappedAt(events: readonly RaceEvent[]): Map<string, number> {
  let out = known.get(events);
  if (out) return out;
  let end = 0;
  for (const e of events) end = Math.max(end, e.checkpointIndex);
  const home = new Set(events.filter((e) => e.isFinish && e.checkpointIndex === end).map((e) => e.id));
  out = new Map();
  for (const e of events) if (!home.has(e.id)) out.set(e.id, Math.max(out.get(e.id) ?? 0, e.tEnd));
  known.set(events, out);
  return out;
}
export const lappedBy = (events: readonly RaceEvent[], t: number): Set<string> =>
  new Set([...lappedAt(events)].filter(([, at]) => at <= t).map(([id]) => id));
