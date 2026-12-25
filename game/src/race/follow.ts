// Following someone: a part of the lap at a time, as fast as it takes to be right behind
// them, within limits. Behind others the legs last longer.
import { clamp } from "../core/util.ts";
import type { PlanPart, RaceEvent } from "./simulate.ts";

export const GROUP_GAP = 3; // skiing together, seconds

/** How much slower or faster than their own pace they go for it. */
export const FOLLOW: Record<string, { low: number; high: number }> = {
  "Catch": { low: 0, high: 0.026 },
  "Stay with": { low: 0.004, high: 0.018 }, // company pulls them along, and past somebody who slows down
  "Hang on": { low: -0.03, high: 0.05 },
  "Wait for": { low: -0.01, high: 0.014 },
};
export const PUSH_DRAIN = 93; // what each unit of speed costs
export const PUSH_AIM = 4;
export const DRAFT = -1;
export const SHELTER_AIM = 0.2; // behind somebody they come to the range calmer
export const MOST_SAVED = -0.75; // legs last longer, but never come back on the way
export const STRAIN = 0.017; // a pace this much above their own hurts

/** `rest`: the parts of the lap still to come, as positions in `ski`, the athlete's events out on the course. */
export function followPlan(events: readonly RaceEvent[], ski: RaceEvent[], rest: number[], tactic: string, target: string, now: number): PlanPart[] {
  const there = new Map(events.filter((e) => e.id === target && !e.lapped).map((e) => [e.checkpointIndex, e.tEnd]));
  const limit = FOLLOW[tactic];
  let clock = now;
  return rest.map((part, i) => {
    const e = ski[part] as RaceEvent | undefined;
    if (!e) return { part, speed: 0, drain: 0, aim: 0, need: 0 };
    let own = e.segmentSeconds * (1 + e.effort!); // at their own pace
    if (i === 0) own *= Math.min(1, (e.tEnd - now) / e.segmentSeconds);
    const them = there.get(e.checkpointIndex), time = them === undefined ? null : them + 1 - clock;
    const need = time === null ? 0 : time <= 0 ? 1 : own / time - 1;
    const speed = clamp(need, limit.low, limit.high);
    clock += own / (1 + speed);
    const together = them !== undefined && Math.abs(clock - them) <= GROUP_GAP;
    return { part, speed, drain: Math.max(MOST_SAVED, PUSH_DRAIN * speed + (together ? DRAFT : 0)), aim: PUSH_AIM * speed - (together ? SHELTER_AIM : 0), need };
  });
}
