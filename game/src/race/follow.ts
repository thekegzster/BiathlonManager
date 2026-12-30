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
const TOW = 0.03; // behind somebody it feels so much slower than it is
export const MOST_SAVED = -0.6; // legs last longer, but never come back on the way
export const STRAIN = 0.017; // a pace this much above their own hurts
/**
 * What a pace costs. A little faster than their own is paid for on the range: they come in out of
 * breath. Only much faster empties the legs so that they have to slow down later.
 */
export const drainOf = (speed: number, together: boolean): number => { const x = speed - (together ? TOW : 0); return Math.max(MOST_SAVED, (x > 0 ? 25 : 45) * x + 190 * Math.max(0, x - STRAIN)); };
export const breathless = (speed: number, together: boolean): number => { const x = speed - (together ? 0.6 * TOW : 0); return x > 0 ? Math.min(1.2, 13 * x + 560 * x ** 2) : Math.max(-0.2, 8 * x); };

/** `power`: how much of the fastest pace the legs still allow; `rest`: the parts of the lap still to come, as positions in `ski`, the athlete's events out on the course. */
export function followPlan(events: readonly RaceEvent[], ski: RaceEvent[], rest: number[], tactic: string, target: string, now: number, power = 1): PlanPart[] {
  const there = new Map(events.filter((e) => e.id === target && !e.lapped).map((e) => [e.checkpointIndex, e.tEnd]));
  const limit = FOLLOW[tactic];
  let clock = now;
  return rest.map((part, i) => {
    const e = ski[part] as RaceEvent | undefined;
    if (!e) return { part, speed: 0, drain: 0, aim: 0, need: 0 };
    let own = e.alone! * (1 + e.effort!); // at their own pace
    if (i === 0) own *= Math.min(1, (e.tEnd - now) / e.segmentSeconds);
    const them = there.get(e.checkpointIndex), time = them === undefined ? null : them + 1 - clock;
    const need = time === null ? 0 : time <= 0 ? 1 : own / time - 1;
    const speed = clamp(need, limit.low, limit.high * power);
    clock += own / (1 + speed);
    const together = them !== undefined && Math.abs(clock - them) <= GROUP_GAP;
    return { part, speed, drain: drainOf(speed, together), aim: breathless(speed, together), need };
  });
}
