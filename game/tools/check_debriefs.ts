// What the debrief says about simulated races: how often each headline comes, some examples, and
// what other choices would have been worth.
//   deno run -A tools/check_debriefs.ts [seed]
import { athletes } from "../src/core/data.ts";
import { setSeed } from "../src/core/rng.ts";
import type { RaceType } from "../src/core/types.ts";
import { mean, round, sortBy, unique } from "../src/core/util.ts";
import { choiceOf, debrief, whatIf } from "../src/race/debrief.ts";
import { followThePlan, usualPlan } from "../src/race/plan.ts";
import { usualPlaces } from "../src/race/big_moments.ts";
import { runRace } from "../src/race/simulate.ts";
import { quickStartlist } from "../src/race/startlists.ts";
import { terrainOf } from "../src/race/terrain.ts";

setSeed(+(Deno.args[0] ?? 1));
const heads = new Map<string, number>(), found = new Map(athletes.map((a) => [a.fullName, a.overall_rating])), changed: number[] = [], ms: number[] = [];
const until = performance.now() + 20000;
for (let i = 0; performance.now() < until; i++) {
  const type = (["SP", "IN", "MS", "RL", "MX", "SMX"] as RaceType[])[i % 6], nation = ["NOR", "FRA", "ITA", "USA", "EST", "SUI", "CZE"][i % 7], venue = ["HOC", "OSL", "ANT", "OBE"][i % 4], g = type === "MX" || type === "SMX" ? "X" : i % 2 ? "M" : "W";
  const roster = quickStartlist(type, g as never, nation).roster;
  let race = runRace(athletes, type, roster, { coached: nation, course: terrainOf(venue) });
  const team = ["RL", "MX", "SMX"].includes(type), first = team || type === "MS";
  for (const n of unique(race.events.filter((e) => e.nation === nation).map((e) => e.fullName))) race = followThePlan(race, n, usualPlan(race, n), 0);
  const usual = usualPlaces(race.events, (n) => found.get(n) ?? 60);
  for (const id of unique(race.events.filter((e) => e.nation === nation).map((e) => e.id))) {
    const t0 = performance.now(), d = debrief(race, type, id, first, usual.get(id));
    if (!d) { console.log("nothing for", type, id); continue; }
    ms.push(performance.now() - t0);
    const key = d.headline.replace(/\d+(st|nd|rd|th)?/g, "#").replace(/ (at|on|until) .*/, " $1 …").replace(/^(One|Two|Three|Four|Five) (miss|pen)/, "N $2");
    heads.set(key, (heads.get(key) ?? 0) + 1);
    if (/undefined|NaN|Infinity/.test(JSON.stringify(d.turns) + d.headline) || d.line.some((p) => !Number.isFinite(p.ahead))) console.log("BAD", type, id, d.headline, d.turns);
    if (i < 6) console.log(type.padEnd(4), String(d.rank).padStart(3), id.padEnd(24), `"${d.headline}"`, `vs ${d.against.rank} ${d.against.name} |`, d.turns.map((t) => `${t.text} ${round(t.seconds)} (${t.from}>${t.to})`).join(" | "));
    const same = whatIf(race, d.steps, new Map(d.steps.flatMap((s, k) => s.kind === "shoot" && !s.hand ? [[k, choiceOf(s)] as const] : [])));
    const end = (r: typeof race) => r.events.findLast((e) => e.id === id)!.tEnd;
    if (Math.abs(end(same) - end(race)) > 0.001) console.log("NOT THE SAME", type, id, end(same) - end(race));
    changed.push(end(race) - end(whatIf(race, d.steps, new Map([[0, 0]]))));
  }
}
const all = [...heads.values()].reduce((a, b) => a + b, 0);
console.log(all, "debriefs,", mean(ms).toFixed(1), "ms each; an easy first lap would have been worth", mean(changed).toFixed(1), "s on average");
for (const [h, n] of sortBy([...heads], ([, n]) => -n)) console.log(`${(100 * n / all).toFixed(1).padStart(5)}%  ${h}`);
