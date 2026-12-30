// Lets players of different kinds ski the big climb at every level: what it wins and what it costs.
//   deno run -A tools/check_climb.ts
import { uniform } from "../src/core/rng.ts";
import { mean } from "../src/core/util.ts";
import { type Level, LEVEL_KEYS } from "../src/race/aiming.ts";
import { type Climb, climbOn, climbResult, climbRival, CREST, newClimb, rivalAhead, steepAt, toLane } from "../src/race/climb.ts";
import { type Hill, terrainOf } from "../src/race/terrain.ts";
import { venues } from "../src/race/venues.ts";

const DT = 1 / 30, SLOW = 0.25; // seconds until a player reacts
/** Whether it is as steep as it gets around here. */
const wall = (c: Climb) => steepAt(c.shape, c.done / c.all) > 0.6, near = (c: Climb) => c.done / c.all > CREST - 0.02;
/** They push until `most`, then ease off until `least`. */
const between = (c: Climb, most: number, least: number) => c.push ? c.heart < most : c.heart < least;
/** Whether they push now. */
const PLAYERS: Record<string, (c: Climb) => boolean> = {
  "never": () => false,
  "always": () => true,
  "careful": (c) => between(c, 0.6, 0.4),
  "flutters": (c) => between(c, 0.92, 0.85),
  "steep only": (c) => near(c) || (wall(c) && between(c, 0.9, 0.7)),
  "sits behind": (c) => near(c) || (!c.behind && between(c, 0.85, 0.6)),
  "straight on": (c) => near(c) || (wall(c) && between(c, 0.9, 0.7)),
  "good": (c) => near(c) ? c.heart < 0.97 : c.done / c.all > CREST - 0.13 ? c.heart < 0.5 : c.rivals.some((r) => !r.mate && r.dropped === null && r.left < 0.3 && Math.abs(rivalAhead(c, r)) < 1.6) ? between(c, 0.93, 0.8) : wall(c) || !c.shape.some((s) => s < 0.3) ? between(c, 0.9, 0.68) : c.heart < 0.3,
};
/** Around whoever is in the way, and in behind somebody to rest. */
function steering(c: Climb): number {
  if (c.blocked && c.push) return c.want === c.lane ? c.lane === 0 ? (c.rivals.some((r) => r.lane === 1 && Math.abs(rivalAhead(c, r)) < 0.9) ? -1 : 1) : 0 : c.want;
  if (c.push || c.behind) return c.want;
  return c.rivals.find((r) => { const by = rivalAhead(c, r); return by > 0.45 && by < 1.3 && r.dropped === null; })?.lane ?? c.want;
}
for (const level of LEVEL_KEYS as Level[]) {
  for (const [name, plan] of Object.entries(PLAYERS)) {
    const all = venues.flatMap((v) => [0, 1, 3].flatMap((rivals) => Array.from({ length: 12 }, () => {
      const { seconds, kind } = terrainOf(v.venue_id).climb, c = newClimb(v.venue_id, seconds, 0.6, 0, level, Array.from({ length: rivals }, () => climbRival(uniform(-1.5, 2.5), uniform(-1.5, 2.5), 0, false, seconds)));
      let wants = 0, turns = 0;
      for (;;) {
        const lane = steering(c);
        turns = name !== "straight on" && lane !== c.want ? turns + DT : 0;
        if (turns > SLOW) toLane(c, lane);
        wants = plan(c) !== c.push ? wants + DT : 0;
        if (wants > SLOW) { c.push = !c.push; wants = 0; }
        if (climbOn(c, DT)) return { ...climbResult(c), dropped: c.rivals.filter((r) => r.dropped !== null).length, rivals, kind, blows: c.blows };
      }
    })));
    const of = (what: "gain" | "aim" | "legs" | "dropped" | "blows", some = all) => mean(some.map((x) => x[what])), gains = all.map((x) => x.gain);
    console.log(level.padEnd(13), name.padEnd(11), ...[0, 1, 3].map((n) => { const some = all.filter((x) => x.rivals === n); return `| ${n}: ${of("gain", some).toFixed(1).padStart(4)} s, ${of("dropped", some).toFixed(1)} dropped `; }),
      ...(["wall", "steps", "grind"] as Hill[]).map((k) => `| ${k} ${of("gain", all.filter((x) => x.kind === k)).toFixed(1).padStart(4)} `), `| aim ${of("aim").toFixed(2)}  legs ${(100 * of("legs")).toFixed(1)}%  blown ${of("blows").toFixed(1)}  ${Math.min(...gains).toFixed(1)} to ${Math.max(...gains).toFixed(1)}`);
  }
}
