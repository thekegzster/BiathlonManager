// What each athlete did in a relay: their own leg against everybody else who had the same one.
import { groupBy, sortBy, sum } from "../core/util.ts";
import type { Result, TeamResult } from "../race/results.ts";

export interface Leg {
  name: string;
  nation: string;
  /** Place on the leg, and how many skied it. */
  place: number;
  of: number;
  /** Seconds lost to the front on the leg; null for those who were lapped. */
  lost: number | null;
  /** Shooting stage by stage: misses that were left, and spare rounds. */
  stages: { loops: number; spares: number }[];
}
/** "+1:02.5" as seconds; the first has a time instead of a gap. */
export function secondsOf(gap: string): number | null {
  if (gap === "LAP") return null;
  const m = gap.match(/^\+(?:(\d+):)?(\d+(?:\.\d+)?)/);
  return m ? 60 * +(m[1] ?? 0) + +m[2] : 0;
}
export const teamsOf = (results: Result[]): TeamResult[] => results.filter((r): r is TeamResult => "legs" in r);
export function legsOf(results: Result[]): Leg[] {
  const all = teamsOf(results).flatMap((r) => {
    const gaps = r.legs.map((l) => secondsOf(l.gap)), names = [...new Set(r.legs.map((l) => l.fullName))];
    return names.map((name, turn) => {
      const own = r.legs.flatMap((l, i) => l.fullName === name ? [i] : []), lost = own.map((i) => gaps[i] === null ? null : gaps[i]! - (i ? gaps[i - 1] ?? 0 : 0));
      return { name, nation: r.nation, turn, lost: lost.includes(null) ? null : sum(lost as number[]), stages: own.flatMap((i) => r.legs[i].shooting.split(/\s+/).filter(Boolean).map((s) => { const [loops, spares] = s.split("+").map(Number); return { loops, spares }; })) };
    });
  });
  return [...groupBy(all, (l) => String(l.turn)).values()].flatMap((same) => sortBy(same, (l) => l.lost ?? Infinity).map(({ turn: _, ...l }, i) => ({ ...l, place: i + 1, of: same.length })));
}
export const isClean = (l: Leg): boolean => l.stages.length > 1 && l.stages.every((s) => s.loops === 0 && s.spares === 0);
