// Somebody to chase in a race against the clock: how far the leader, a place or a rival had come
// after the same time. Whoever started earlier is shown as they really skied. For a place, and for
// a rival who is still behind, it is what the coach thinks it will take, and the player's own
// athletes don't count for it.
import { clamp, hash, mean, range, sortBy, sum } from "../core/util.ts";
import type { RaceFormat } from "./formats.ts";
import { RANGE_EXIT_SEC, type RaceEvent } from "./simulate.ts";
import type { Mishap } from "./trouble.ts";

export type Goal = "win" | "flowers" | "points" | "rival";
/** The last place that is good enough. */
export const GOAL_PLACE: Record<Exclude<Goal, "rival">, number> = { win: 1, flowers: 6, points: 40 };
export interface Pace {
  /** Changes when it is somebody else. */
  id: string;
  /** The real athlete it shows, if it is one. */
  who: string | null;
  nation: string;
  /** Their race as if they had started together with the one who chases. */
  events: RaceEvent[];
}
export const PACE_NAME = "\u2191 pace"; // nobody is called that

const ENOUGH = 5; // so many must have been there before there is a leader to chase
const GUESS = 0.004; // how far off the coach is, as a share of the time, before anyone has finished
const AROUND = 4; // athletes on each side whose races show what a place takes

/** As if they had started at the same time as `own`. */
function together(theirs: RaceEvent[], start: number): RaceEvent[] {
  const by = start - theirs[0].startOffset, on = (m: Mishap): Mishap => ({ ...m, t: m.t + by });
  return theirs.map((e) => ({ ...e, id: PACE_NAME, fullName: PACE_NAME, startOffset: start, tStart: e.tStart + by, tEnd: e.tEnd + by, ...e.mishap && { mishap: on(e.mishap) } }));
}
/** A race made of what these athletes do on average, that takes `total` seconds. */
function usual(own: RaceEvent[], group: RaceEvent[][], total: number, { penalty }: RaceFormat): RaceEvent[] {
  const same = own.map((e) => group.flatMap((g) => g.find((x) => x.checkpointIndex === e.checkpointIndex) ?? []));
  let missed = 0, given = 0;
  // Whole misses, spread as theirs are
  const parts = own.map((e, i) => {
    if (e.checkpointType !== "SHOOT") return { seconds: mean(same[i].map((x) => x.segmentSeconds)), misses: 0, times: null };
    missed += mean(same[i].map((x) => x.misses!));
    const misses = Math.max(0, Math.round(missed) - given), times = range(5).map((k) => mean(same[i].map((x) => x.shotTimes![k])));
    given += misses;
    return { seconds: sum(times) + RANGE_EXIT_SEC + penalty * misses, misses, times };
  });
  const atRange = sum(parts.map((p) => p.times ? p.seconds : 0)), faster = (total - atRange) / sum(parts.map((p) => p.times ? 0 : p.seconds));
  let clock = own[0].startOffset;
  return own.map((e, i) => {
    const { seconds, misses, times } = parts[i], segmentSeconds = times ? seconds : seconds * faster, tStart = clock;
    clock += segmentSeconds;
    return { ...e, id: PACE_NAME, fullName: PACE_NAME, nation: "", segmentSeconds, tStart, tEnd: clock, raceTime: clock - e.startOffset, effort: e.effort === null ? null : 0, aim: 0, nerves: 0, mishap: undefined, lapped: false,
      ...times && { misses, shotTimes: times, shotHits: range(5).map((k) => k >= misses), shotX: null, shotY: null } };
  });
}

/** Whom `name` skis against at `now`; null when there is nobody like that. `rating`: what is known about them all before the race. */
export function paceFor(events: readonly RaceEvent[], format: RaceFormat, name: string, goal: Goal, now: number, rival: string, rating: (name: string) => number): Pace | null {
  const all = new Map<string, RaceEvent[]>();
  for (const e of events) { const of = all.get(e.fullName); if (of) of.push(e); else all.set(e.fullName, [e]); }
  const own = all.get(name);
  if (!own) return null;
  const start = own[0].startOffset, shown = (who: string): Pace => ({ id: who, who, nation: all.get(who)![0].nation, events: together(all.get(who)!, start) });
  const others = [...all].filter(([n, e]) => n !== name && e[0].nation !== own[0].nation && e[e.length - 1].isFinish), time = (e: RaceEvent[]) => e[e.length - 1].raceTime;
  if (goal === "rival") {
    const them = all.get(rival);
    if (!them) return null;
    if (them[0].startOffset <= start) return shown(rival);
    const like = sortBy(others.filter(([n]) => n !== rival), ([n]) => Math.abs(rating(n) - rating(rival))).slice(0, 2 * AROUND + 1).map(([, e]) => e);
    return like.length < 3 ? null : { id: `${rival} before the start`, who: rival, nation: them[0].nation, events: usual(own, like, mean(like.map(time)), format) };
  }
  if (goal === "win") {
    // Whoever led where they were last, or at the first checkpoint
    const last = own.findLast((e) => e.tEnd <= now), k = (last ?? own[0]).checkpointIndex, seen = last ? last.tEnd : start;
    const there = [...all].flatMap(([n, own]) => { const e = own.find((e) => e.checkpointIndex === k); return n !== name && e && own[0].startOffset <= start && e.tEnd <= seen ? [{ n, time: e.raceTime }] : []; });
    if (there.length >= ENOUGH) return shown(sortBy(there, (x) => x.time)[0].n);
  }
  const place = GOAL_PLACE[goal], order = sortBy(others.map(([, e]) => e), time);
  if (order.length < place + 2) return null;
  const home = order.filter((e) => e[e.length - 1].tEnd <= now).length / order.length, off = GUESS * 2 * (hash(`${order[0][0].fullName} ${Math.round(time(order[0]))} ${goal}`) - 0.5) * (1 - Math.round(5 * home) / 5);
  const like = order.slice(Math.max(0, place - 1 - AROUND), place + AROUND);
  return { id: goal, who: null, nation: "", events: usual(own, like, time(order[place - 1]) * (1 + off), format) };
}
/** What somebody would chase without being told: what is in reach for them. */
export function usualGoal(place: number, field: number): Goal {
  return place <= 4 ? "win" : place <= 18 || field < GOAL_PLACE.points + 5 ? "flowers" : "points";
}
/** Seconds the pace is ahead at the checkpoint they passed last. */
export function aheadAt(own: RaceEvent[], pace: Pace, now: number): number | null {
  const last = own.findLast((e) => e.tEnd <= now), then = last && pace.events.find((e) => e.checkpointIndex === last.checkpointIndex);
  return then ? clamp(last.raceTime - then.raceTime, -3600, 3600) : null;
}
