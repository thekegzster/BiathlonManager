// Lets players of different kinds ski the big climb at every level: what it wins and what it costs.
//   deno run -A tools/check_climb.ts
import { uniform } from "../src/core/rng.ts";
import { mean } from "../src/core/util.ts";
import { type Level, LEVEL_KEYS } from "../src/race/aiming.ts";
import { attackNow, canDrop, type Climb, climbOn, climbResult, climbRival, freshNow, lookOf, newClimb, steepNow } from "../src/race/climb.ts";
import { venues } from "../src/race/venues.ts";

const DT = 1 / 30, SECONDS = 18, SLOW = 0.45; // seconds until a player reacts
const rested = (c: Climb) => freshNow(c) > 0.95, wall = (c: Climb) => steepNow(c) > 0.65, drop = (c: Climb) => c.rivals.some((r) => canDrop(c, r));
/** Whether they press the button now. */
const PLAYERS: Record<string, (c: Climb) => boolean> = {
  "never": () => false,
  "at once": () => true,
  "steep only": (c) => rested(c) && wall(c),
  "goes along": (c) => c.open !== null,
  "reads them": (c) => c.open !== null ? lookOf(c, c.rivals[c.open]) === "easy" : drop(c) || (rested(c) && wall(c) && c.left * 5 > c.all - c.done),
  "one attack": (c) => c.left === 3 && (c.open !== null ? lookOf(c, c.rivals[c.open]) === "easy" : drop(c)),
};
for (const level of LEVEL_KEYS as Level[]) {
  for (const [name, plan] of Object.entries(PLAYERS)) {
    const all = venues.flatMap((v) => [0, 1, 3].flatMap((rivals) => Array.from({ length: 12 }, () => {
      const c = newClimb(v.venue_id, SECONDS, 0.6, 0, level, Array.from({ length: rivals }, () => climbRival(uniform(-1.5, 2.5), uniform(-1.5, 2.5), 0, false, SECONDS)));
      let wants = 0;
      for (;;) {
        wants = plan(c) ? wants + DT : 0;
        if (wants > SLOW) { attackNow(c); wants = 0; }
        if (climbOn(c, DT)) return { ...climbResult(c), dropped: c.rivals.filter((r) => r.dropped !== null).length, rivals };
      }
    })));
    const of = (what: "gain" | "aim" | "legs" | "dropped", n: number) => mean(all.filter((x) => x.rivals === n).map((x) => x[what]));
    console.log(level.padEnd(13), name.padEnd(11), ...[0, 1, 3].map((n) => `| ${n} rivals  gain ${of("gain", n).toFixed(1)} s  aim ${of("aim", n).toFixed(2)}  legs ${(100 * of("legs", n)).toFixed(1)}%  dropped ${of("dropped", n).toFixed(1)} `));
  }
}
