// What an athlete has done this season in the Ultimate league.
import { stagesOf } from "../career/history.ts";
import { clamp, mean, round } from "../core/util.ts";
import { soloOf } from "./goals.ts";
import type { Ultimate } from "./types.ts";

/** Share of the field they out-skied, and hit rates in the races of one athlete each. */
export function ultimateStats(st: Ultimate, name: string): { ski: number | null; prone: number | null; stand: number | null } {
  const hits = { prone: 0, stand: 0 }, shots = { prone: 0, stand: 0 }, ski: number[] = [];
  for (const { results, type } of st.races) {
    const solo = soloOf(results), me = solo.find((r) => r.fullName === name);
    if (!me) continue;
    if (me.ski_seconds != null) ski.push(mean(solo.filter((r) => r !== me).map((r) => (r.ski_seconds ?? Infinity) > me.ski_seconds! ? 1 : 0)));
    for (const { misses, stance } of stagesOf(me.shooting, type)) {
      hits[stance] += 5 - misses;
      shots[stance] += 5;
    }
  }
  const share = (s: "prone" | "stand") => shots[s] ? hits[s] / shots[s] : null;
  return { ski: ski.length ? clamp(round(100 * mean(ski)), 1, 99) : null, prone: share("prone"), stand: share("stand") };
}
