// What the player's athletes want from their season. Everyone has three objectives: a likely one, a
// good one, and a challenge that would be a very special season. They come from seasonOutlook()
// like the team's goals, and from the athlete's own past seasons. Every one reached cheers the
// athlete up. A challenge also earns the team money.
import { pickOne } from "../core/rng.ts";
import { count, groupBy, PLACE_LADDER, range, sortBy, sum, unique } from "../core/util.ts";
import { CHAMPS, champsName, JUNIOR } from "./calendar.ts";
import { expectedPlace } from "./comebacks.ts";
import { chanceOf, goalStatus, goalValues, seasonSoFar } from "./goals.ts";
import { careerHistory } from "./history.ts";
import { changeMood } from "./mood.ts";
import type { Season } from "./outlook.ts";
import { ownAthletes } from "./squads.ts";
import type { Career, Goal, Objective, ObjectiveLevel, Person, SeasonLine, Status } from "./types.ts";

interface Level {
  level: ObjectiveLevel;
  aim: number;
  low: number;
  high: number;
  mood: number;
  pay: number;
}
export const OBJECTIVES: Level[] = [
  { level: "steady", aim: 0.7, low: 0.55, high: 0.88, mood: 6, pay: 0 },
  { level: "good", aim: 0.42, low: 0.28, high: 0.55, mood: 12, pay: 0 },
  { level: "challenge", aim: 0.16, low: 0.08, high: 0.27, mood: 28, pay: 1 },
];
const levelOf = (level: ObjectiveLevel) => OBJECTIVES.find((o) => o.level === level)!;
const SHOT_LADDER = range(19).map((i) => 60 + 2 * i);
const PLACES = PLACE_LADDER.filter((p) => p !== 2);

const before = (past: SeasonLine[], series: string, column: string): (number | undefined)[] => past.map((s) => s[`${series === "IBU Cup" ? "ibu" : "wc"}_${column}`]);
const bestOf = (values: (number | undefined)[]) => Math.min(Infinity, ...values.filter((v) => v !== undefined));
/**
 * The best place someone may ask for: a share of their best so far, and the older they are, the closer to it. A young
 * 43rd asks for a top 20, not a top 10; at 34 the 25th of the overall asks for a top 20. 1 without a past to go by.
 */
function withinReach(past: SeasonLine[], series: string, age: number, what = "best"): number {
  const best = bestOf(before(past, series, what)), whole = what === "place"; // a whole season is harder to better than one race
  return Number.isFinite(best) ? best * (age < 24 ? 0.33 : age < 28 ? whole ? 0.5 : 0.33 : age < 31 ? whole ? 0.65 : 0.4 : whole ? 0.78 : 0.5) : 1;
}
const resultName = (f: number) => f === 1 ? "win" : f === 3 ? "podium" : `top ${f}`;
const several = (n: number, what: string) => n === 1 ? `A ${what}` : `${n} ${what}s`;

interface Idea {
  goal: Omit<Goal, "from" | "label" | "pay" | "target" | "chance">;
  targets: number[];
  label: (n: number) => string;
  /** Would this be a first time, or better than ever? */
  own?: (n: number) => boolean;
}
/** Everything that could be asked of one athlete. */
function objectiveIdeas(mine: Season, past: SeasonLine[], champs: string, age: number): Idea[] {
  const raced = new Set(mine.finishes.map((f) => f.series));
  return ["World Cup", "IBU Cup", CHAMPS].filter((s) => raced.has(s)).flatMap((s): Idea[] => {
    const where = s === CHAMPS ? `at the ${champs}` : `in the ${s}`, reach = withinReach(past, s, age), within = (fs: number[]) => fs.filter((f) => f >= reach);
    if (s === CHAMPS) {
      return within([1, 3, 10, 20, 40]).map((f) => ({
        goal: { topic: "champs", kind: "finishes", series: s, finish: f }, targets: [1, 2],
        label: (n) => `${several(n, f === 1 ? "gold medal" : f === 3 ? "medal" : `top ${f}`)} ${where}`,
      }));
    }
    const counts = within([1, 3, 10, 20, 40, 60]).map((f): Idea => {
      const column = { 1: "wins", 3: "podiums", 10: "top10" }[f as 1], all = column ? before(past, s, column) : null, first = all && !sum(all.map((x) => x ?? 0)), last = all?.[0] ?? 0;
      return {
        goal: { topic: "results", kind: "finishes", series: s, finish: f }, targets: [...range(10, 1), 12, 15],
        label: (n) => n === 1 && first ? `First ${s} ${resultName(f)}` : last > 0 && n === last + 1 ? `${n} ${s} ${resultName(f)}s, one more than last season` : `${several(n, resultName(f))} ${where}`,
        own: (n) => (n === 1 && !!first) || (last > 0 && n === last + 1),
      };
    });
    const best = bestOf(before(past, s, "place")), highest = withinReach(past, s, age, "place");
    const place: Idea = {
      goal: { topic: "overall", kind: "overall", series: s }, targets: PLACES.filter((n) => n >= highest),
      label: (n) => n === 1 ? `Win the ${s} overall` : `Top ${n} in the ${s} overall${Number.isFinite(best) && n < best ? ", the best season yet" : ""}`,
      own: (n) => Number.isFinite(best) && n < best && n > best / 2,
    };
    const shots: Idea = { goal: { topic: "shooting", kind: "shooting", series: s }, targets: SHOT_LADDER, label: (n) => `Hit ${n}% of the targets ${where}` };
    const clean = within([10, 20, Infinity]).map((f): Idea => ({
      goal: { topic: "shooting", kind: "finishes", series: s, finish: Number.isFinite(f) ? f : null, clean: true }, targets: range(5, 1),
      label: (n) => `${several(n, Number.isFinite(f) ? resultName(f) : "race")} without a miss ${where}`,
    }));
    return [...counts, place, shots, ...clean];
  });
}

const objective = (name: string, level: ObjectiveLevel, goal: Omit<Goal, "from" | "pay">): Objective => (
  { ...goal, level, from: name, face: name, names: [name], pay: levelOf(level).pay, given: false }
);

/** Three objectives for one athlete, each on another topic if possible. */
function athleteObjectives(name: string, mine: Season, past: SeasonLine[], champs: string, nation: string, age: number): Objective[] {
  const fits = objectiveIdeas(mine, past, champs, age).flatMap((idea) => {
    const values = goalValues(idea.goal, mine, nation);
    return idea.targets.map((target) => ({ idea, target, chance: chanceOf(idea.goal.kind, target, values), topic: idea.goal.topic, own: idea.own?.(target) ?? false }));
  });
  // The hardest first, so that it gets the best choice
  const chosen: Objective[] = [];
  for (const { level, aim, low, high } of [...OBJECTIVES].reverse()) {
    const left = fits.filter((f) => !chosen.some((c) => c.topic === f.topic));
    let open = left.filter((f) => f.chance >= low && f.chance <= high);
    // Nothing that hard or easy: whatever comes closest
    if (!open.length) open = left.filter((f) => f.chance > 0.02 && f.chance < 0.92 && Math.abs(f.chance - aim) < 0.3);
    if (!open.length) continue;
    const pick = pickOne(open, open.map((f) => Math.exp(-6 * Math.abs(f.chance - aim)) * (f.own ? 5 : 1) * (level === "challenge" && f.topic === "shooting" ? 0.15 : 1) /
      count(open, (x) => x.topic === f.topic)));
    chosen.unshift(objective(name, level, { ...pick.idea.goal, target: pick.target, label: pick.idea.label(pick.target), chance: pick.chance }));
  }
  return chosen;
}

/** For those who won't race the World Cup or IBU Cup if things go as planned: the juniors want something from their own cup, the others want to race at all. */
function reserveObjectives(st: Career, a: Person, past: SeasonLine[]): Objective[] {
  const junior = st.squads[a.gender].junior.includes(a.fullName), series = junior ? JUNIOR : "IBU Cup", place = expectedPlace(st, a, series), reach = junior ? 1 : withinReach(past, series, a.age ?? 27);
  const step = (share: number) => PLACES.find((p) => p >= Math.max(share * place, reach)) ?? 80;
  const goal = (level: ObjectiveLevel, finish: number | null, n = 1) => objective(a.fullName, level, {
    topic: "results", kind: "finishes", series, finish, target: n, chance: levelOf(level).aim, label: finish === null ? `${n} ${series} races` : `${several(n, resultName(finish))} in the ${series}`,
  });
  return [junior ? goal("steady", step(1.3)) : goal("steady", null, 3), goal("good", step(junior ? 0.9 : 0.7)), goal("challenge", step(junior ? 0.42 : 0.3), junior ? 1 : 2)];
}

export function makeObjectives(st: Career, outlook: Season): void {
  const finishes = groupBy(outlook.finishes, (f) => f.fullName), overall = groupBy(outlook.overall, (o) => o.fullName), champs = champsName(st.season);
  st.objectives = Object.fromEntries(ownAthletes(st).map((a) => {
    const name = a.fullName, past = careerHistory(st, name), own = finishes.get(name), reserve = () => reserveObjectives(st, a, past);
    if (!own) return [name, reserve()];
    const goals = athleteObjectives(name, { ...outlook, finishes: own, overall: overall.get(name) ?? [] }, past, champs, st.nation, a.age ?? 27);
    const all = goals.length === 3 ? goals : [...goals, ...reserve().filter((r) => !goals.some((g) => g.level === r.level))];
    return [name, sortBy(all, (g) => OBJECTIVES.findIndex((o) => o.level === g.level))];
  }));
}

/** Goals of a season that is on: whoever wants more from the overall than they can reach takes the next one. */
export function easeObjectives(st: Career): void {
  for (const a of ownAthletes(st)) for (const g of st.objectives?.[a.fullName] ?? []) {
    if (g.kind !== "overall" || g.given || !g.series) continue;
    const past = careerHistory(st, a.fullName).filter((s) => s.season < st.season), reach = withinReach(past, g.series, a.age ?? 27, "place");
    if (g.target >= reach) continue;
    const target = PLACES.find((p) => p >= reach) ?? g.target;
    Object.assign(g, { target, label: g.label.replace(/^(Win|Top \d+ in) the/, `Top ${target} in the`) });
    if (target >= bestOf(before(past, g.series, "place"))) g.label = g.label.replace(", the best season yet", "");
  }
}

// ---- Following ---------------------------------------------------------------

/** An athlete's objectives with where they stand. */
export function objectivesStatus(st: Career, name: string, season = seasonSoFar(st, true)): (Objective & Status)[] {
  const own = { ...season, finishes: season.finishes.filter((f) => f.fullName === name), overall: season.overall.filter((o) => o.fullName === name) };
  return (st.objectives[name] ?? []).map((g) => g.given ? { ...g, now: "", done: true, missed: false } : goalStatus(g, st, own));
}
/** Rewards what was reached. Places and hit rates can still change, so they wait for the end. */
export function settleObjectives(st: Career, who = Object.keys(st.objectives), final = false): void {
  who = unique(who).filter((n) => n in st.objectives);
  if (!who.length) return;
  const season = seasonSoFar(st, true);
  for (const name of who) {
    objectivesStatus(st, name, season).forEach((status, i) => {
      const goal = st.objectives[name][i];
      if (goal.given || !status.done || !(final || goal.kind === "finishes")) return;
      goal.given = true;
      changeMood(st, name, levelOf(goal.level).mood);
    });
  }
}
export const givenObjectives = (st: Career): Objective[] => Object.values(st.objectives).flat().filter((g) => g.given);
export const challengePay = (st: Career): number => sum(givenObjectives(st).map((g) => g.pay));
