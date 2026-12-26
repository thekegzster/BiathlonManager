// How often a race with plans stops for the player, against being asked every lap.
//   deno run -A tools/count_stops.ts [seed]
import { athletes } from "../src/core/data.ts";
import { setSeed } from "../src/core/rng.ts";
import type { RaceType } from "../src/core/types.ts";
import { mean, sortBy } from "../src/core/util.ts";
import { bigMoment, usualPlaces } from "../src/race/big_moments.ts";
import { situation } from "../src/race/coaching.ts";
import { climbCalls, coachCalls, sprintCalls } from "../src/race/live.ts";
import { followThePlan, usualPlan } from "../src/race/plan.ts";
import { athleteFeeling, runRace, type SeedLine } from "../src/race/simulate.ts";
import { quickStartlist } from "../src/race/startlists.ts";
import { terrainOf } from "../src/race/terrain.ts";
import { applyVenue, venues } from "../src/race/venues.ts";

setSeed(+(Deno.args[0] ?? 1));
const rating = new Map(athletes.map((a) => [a.fullName, a.overall_rating]));
for (const type of ["SP", "IN", "PU", "MS", "RL", "SMX"] as RaceType[]) for (const nation of ["NOR", "AUT", "EST"]) {
  const stops: number[] = [], before: number[] = [], seen: Record<string, number> = {};
  for (let i = 0; i < 14; i++) {
    const g = type === "SMX" ? "X" : i % 2 ? "M" : "W", venueId = venues[i % 10].venue_id, { roster, seed } = quickStartlist(type, g, nation, { venueId });
    if (!roster.some((s) => s.nation === nation)) continue;
    let race = runRace(applyVenue(athletes, venueId), type, roster, { seed: seed as SeedLine[] | undefined, coached: nation, course: terrainOf(venueId) });
    for (const n of new Set(roster.filter((s) => s.nation === nation).map((s) => s.fullName))) race = followThePlan(race, n, usualPlan(race, n), 0);
    const wins = !["SP", "IN"].includes(type), usual = usualPlaces(race.events, (n) => rating.get(n) ?? 60), slots = new Set<string>();
    const calls = sortBy([...coachCalls(race, nation), ...sprintCalls(race, nation, wins), ...climbCalls(race, nation, wins, new Set())], (c) => c.at);
    let asked = 0, last = -99;
    for (const c of calls) {
      if (c.slot && slots.has(c.slot)) continue;
      let here = null;
      if (!["shoot", "sprint", "climb"].includes(c.kind)) { try { here = situation(race.events, c.name, c.at, wins, c.kind, c.target, athleteFeeling(race, c.name, c.at).spare); } catch { continue; } }
      const why = bigMoment(race, c, { usual, firstWins: wins, asked }, here, false);
      if (!why) continue;
      if (c.slot) slots.add(c.slot);
      seen[c.kind] = (seen[c.kind] ?? 0) + 1;
      if (c.at - last > 5) asked++;
      last = c.at;
    }
    stops.push(asked);
    before.push(new Set(calls.map((c) => Math.round(c.at / 20))).size);
  }
  if (stops.length) console.log(type.padEnd(4), nation, "stops", mean(stops).toFixed(1), `(${Math.min(...stops)}-${Math.max(...stops)})`, "before ~", mean(before).toFixed(0), JSON.stringify(seen));
}
