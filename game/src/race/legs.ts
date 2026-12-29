// What is left in the legs, and what it means. From halfway down they get heavier, little by
// little, and most of all uphill: whoever attacks early pays for it later. A move takes legs too,
// and works better against somebody who has less left.
import { clamp, last, mean } from "../core/util.ts";
import { GROUP_GAP } from "./follow.ts";
import type { RaceEvent } from "./simulate.ts";

const TIRED_FROM = 0.5; // below this they slow down...
const MOST_LOST = 0.13; // ...up to this share of their speed with nothing left
const BEND = 1.5; // hardly to be felt at first
const UPHILL = 1.45, ELSEWHERE = 0.85; // in the quarter of the lap with the big climb, and in the others

/** Share of the speed lost. */
export const heavyLegs = (legs: number, climb = false): number => (climb ? UPHILL : ELSEWHERE) * MOST_LOST * (Math.max(0, TIRED_FROM - legs) / TIRED_FROM) ** BEND;
/** The same in a word; nothing as long as it hardly shows. */
export const legsWord = (legs: number): "" | "Tiring" | "Heavy" | "Empty" => legs > 0.38 ? "" : legs > 0.24 ? "Tiring" : legs > 0.1 ? "Heavy" : "Empty";
/** How much of their fastest pace they can still go when they follow somebody. */
export const punch = (legs: number): number => clamp(0.4 + 2 * (legs - 0.1), 0.4, 1);

/** Legs left (0-1) at race time `t`, by athlete. */
export function legsAt(events: readonly RaceEvent[], t: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of events) if (e.tStart <= t) out.set(e.fullName, e.legsFrom + Math.min(1, (t - e.tStart) / e.segmentSeconds) * (e.legs - e.legsFrom));
  return out;
}

/** Moves that work or don't: how often with good legs and with nothing left, and the speed when they don't. */
export const GAMBLES: Record<string, { fresh: number; empty: number; fail: number }> = {
  "Go now": { fresh: 0.72, empty: 0.12, fail: -0.025 },
  "Wait for the sprint": { fresh: 0.72, empty: 0.25, fail: -0.008 },
};
/** How likely it is to work now, with the legs of those they are with in mind. */
export function moveChance(events: readonly RaceEvent[], name: string, move: string, t: number): number {
  const { fresh, empty } = GAMBLES[move], left = legsAt(events, t), legs = left.get(name) ?? 1, me = last(events.filter((e) => e.fullName === name && e.tEnd <= t));
  const others = me ? events.filter((e) => e.checkpointIndex === me.checkpointIndex && e.nation !== me.nation && !e.lapped && Math.abs(e.tEnd - me.tEnd) <= GROUP_GAP) : [];
  const edge = others.length ? clamp(legs - mean(others.map((e) => left.get(e.fullName) ?? legs)), -0.25, 0.25) : 0;
  return clamp(empty + (fresh - empty) * clamp((legs - 0.1) / 0.35, 0, 1) + 0.8 * edge, 0.05, 0.9);
}
