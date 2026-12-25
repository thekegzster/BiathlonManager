// Lets players of different kinds ski the big climb at every level: what it wins and what it costs.
//   deno run -A tools/check_climb.ts
import { mean } from "../src/core/util.ts";
import { type Level, LEVEL_KEYS } from "../src/race/aiming.ts";
import { type Climb, climbOn, climbResult, newClimb, steepNow } from "../src/race/climb.ts";
import { venues } from "../src/race/venues.ts";

const DT = 1 / 30;
/** Whether they push, from what they see a moment late. */
const PLAYERS: Record<string, (c: Climb, was: boolean) => boolean> = {
  "never": () => false,
  "always": () => true,
  "careless": (c, was) => c.heart < (was ? 1 : 0.7),
  "careful": (c, was) => c.heart < (was ? 0.6 : 0.45),
  "good": (c, was) => c.heart < (was ? 0.93 : 0.8),
  "clever": (c, was) => { const left = 1 - c.done / c.all, top = 0.95 - 0.25 * left; return c.heart < (was ? top : top - 0.12) && (steepNow(c) > 0.45 || left < 0.12 || c.heart < 0.35); },
  "fresh hands": (c, was) => { const left = 1 - c.done / c.all; return left > 0.3 && c.heart < (was ? 0.9 : 0.75) && steepNow(c) > 0.45; },
};
for (const level of LEVEL_KEYS as Level[]) {
  for (const [name, plan] of Object.entries(PLAYERS)) {
    const all = venues.flatMap((v) => [false, true].map((shelter) => {
      const c = newClimb(v.venue_id, 40, 0.6, 0, level), late: boolean[] = [];
      let push = false;
      for (;;) {
        late.push(push = plan(c, push));
        if (climbOn(c, DT, late[Math.max(0, late.length - 8)], shelter)) return { ...climbResult(c), cracks: c.cracks, shelter };
      }
    }));
    const of = (what: "gain" | "aim" | "legs" | "cracks", shelter: boolean) => mean(all.filter((x) => x.shelter === shelter).map((x) => x[what]));
    console.log(level.padEnd(13), name.padEnd(12), ...[false, true].flatMap((s) => [s ? " | behind somebody" : "alone", `gain ${of("gain", s).toFixed(1)} s  aim ${of("aim", s).toFixed(2)}  legs ${(100 * of("legs", s)).toFixed(1)}%  cracks ${of("cracks", s).toFixed(1)}`]));
  }
}
