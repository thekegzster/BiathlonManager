// Which plan is worth what on which course: seconds against the usual plan, with the same luck.
//   deno run -A tools/check_plans.ts [seed] [race type]
import { athletes } from "../src/core/data.ts";
import { setSeed } from "../src/core/rng.ts";
import type { RaceType } from "../src/core/types.ts";
import { mean, sum } from "../src/core/util.ts";
import { followThePlan, type Plan, type Pace, usualPlan } from "../src/race/plan.ts";
import { leaveAlone, orderAthlete, type Race, runRace, zeroShots } from "../src/race/simulate.ts";
import { terrainOf, traits } from "../src/race/terrain.ts";

const seed = +(Deno.args[0] ?? 1), type = (Deno.args[1] ?? "SP") as RaceType, RUNS = 40;
const PACE: Record<string, Pace> = { e: "Save", n: "Steady", h: "Push" };
/** "nnh": laps; "nnh c,f": and shootings. */
function planFrom(usual: Plan, text: string): Plan {
  const [ski, shoot = ""] = text.split(" "); let i = 0, k = 0;
  return usual.map((s) => s.kind === "ski" ? { ...s, pace: PACE[ski[i++]] } : { ...s, style: { c: -1, f: 1 }[shoot[k++]] ?? 0 });
}
const long = type === "IN" || type === "PU" || type === "MS";
const TRY = long ? ["ennhh", "hnnnh", "nnnnn", "hhhhh", "eeeeh", "hhnnn", "nnnnh cccc", "nnnnh ffff"] : ["ehh", "hnh", "nnn", "hhh", "eeh", "hhn", "nnh cc", "nnh ff"]; // the first two are the race styles
const PLACES = ["OST", "HOC", "LGB", "OBE", "RUH", "NMS", "ANT", "OSL", "KON", "POK"];
setSeed(seed);
console.log("".padEnd(5), TRY.map((t) => t.padStart(10)).join(""), "  misses plan/alone, legs");
for (const id of PLACES) {
  const course = terrainOf(id), won = TRY.map(() => [] as number[]), misses: number[][] = [[], [], []], legs: number[] = [];
  const time = (r: Race, n: string) => sum(r.events.filter((e) => e.fullName === n).map((e) => e.segmentSeconds)), missed = (r: Race, n: string) => sum(r.events.filter((e) => e.fullName === n).map((e) => e.misses ?? 0));
  for (let i = 0; i < RUNS; i++) {
    const nation = ["NOR", "FRA", "EST", "USA", "CZE", "SUI", "ITA"][i % 7], field = athletes.filter((a) => a.gender === (i % 2 ? "M" : "W") && a.nation === nation).slice(0, 8);
    const race = runRace(field, type, field.map((a, j) => ({ fullName: a.fullName, nation, order: j + 1 })) as never, { coached: nation, course });
    for (const { fullName: n } of field) {
      const z = zeroShots(race.engine, n), zeroed = orderAthlete(race, n, { clickX: -Math.round(mean(z.x) / 0.2), clickY: -Math.round(mean(z.y) / 0.2) }, 0), usual = usualPlan(race, n), base = followThePlan(zeroed, n, usual, 0), t = time(base, n);
      TRY.forEach((text, k) => won[k].push(t - time(followThePlan(zeroed, n, planFrom(usual, text), 0), n)));
      misses[0].push(missed(base, n)); misses[1].push(missed(followThePlan(race, n, usual, 0), n)); misses[2].push(missed(leaveAlone(race, n, true, -1), n));
      legs.push(base.events.findLast((e) => e.fullName === n)!.legs);
    }
  }
  console.log(id.padEnd(5), won.map((w) => mean(w).toFixed(1).padStart(10)).join(""), " ", misses.map((m) => mean(m).toFixed(2)).join(" "), mean(legs).toFixed(2), traits(course).map((x) => x.label).join(", "));
}
