// What an athlete has done this season in the Ultimate league.
import { clamp, mean, round } from "../core/util.ts";
import type { Result } from "../race/results.ts";
import { legsOf } from "./legs.ts";
import type { Ultimate } from "./types.ts";

/** Share of the field they beat on their legs, and hit rates. `fresh`: races that aren't booked yet. */
export function ultimateStats(st: Ultimate, name: string, fresh: { results: Result[] }[] = []): { ski: number | null; prone: number | null; stand: number | null } {
  const hits = { prone: 0, stand: 0 }, shots = { prone: 0, stand: 0 }, ahead: number[] = [];
  for (const { results } of [...st.races, ...fresh]) {
    const me = legsOf(results).find((l) => l.name === name);
    if (!me) continue;
    if (me.of > 1) ahead.push((me.of - me.place) / (me.of - 1));
    me.stages.forEach(({ loops, spares }, i) => {
      const s = i % 2 ? "stand" : "prone";
      hits[s] += 5 - loops;
      shots[s] += 5 + spares;
    });
  }
  const share = (s: "prone" | "stand") => shots[s] ? hits[s] / shots[s] : null;
  return { ski: ahead.length ? clamp(round(100 * mean(ahead)), 1, 99) : null, prone: share("prone"), stand: share("stand") };
}
