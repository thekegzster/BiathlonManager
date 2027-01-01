// What the player's athletes want from their season. Everyone has three objectives: a likely one, a
// good one, and a challenge that would be a very special season. They come from seasonOutlook()
// like the team's goals, and from the athlete's own past seasons. Every one reached cheers the
// athlete up and makes them a little better for good, a challenge also earns the team money. What the athlete gets isn't shown.
import { pickOne } from "../core/rng.ts";
import { count, groupBy, PLACE_LADDER, range, sortBy, sum, unique } from "../core/util.ts";
import { isTeamRace } from "../race/formats.ts";
import { CHAMPS, champsName, JUNIOR, pendingRaces } from "./calendar.ts";
import { expectedPlace } from "./comebacks.ts";
import { chanceOf, goalStatus, goalValues, seasonSoFar } from "./goals.ts";
import { careerHistory } from "./history.ts";
import { changeMood } from "./mood.ts";
import { tell } from "./inbox.ts";
import { type Season, seasonOutlook } from "./outlook.ts";
import { focusOf } from "./season_plan.ts";
import { ownAthletes, squadKeyOf, trialOf } from "./squads.ts";
import { soloOf } from "./standings.ts";
import { getDev } from "./training.ts";
import type { Career, Goal, Objective, ObjectiveLevel, Person, SeasonLine, Status } from "./types.ts";

interface Level {
  level: ObjectiveLevel;
  aim: number;
  low: number;
  high: number;
  /** At least so many places, so that it takes more than a good week. */
  few: number;
  mood: number;
  /** Rating points for good. */
  skill: number;
  pay: number;
}
export const OBJECTIVES: Level[] = [
  { level: "steady", aim: 0.5, low: 0.38, high: 0.62, few: 5, mood: 10, skill: 0.4, pay: 0 },
  { level: "good", aim: 0.28, low: 0.18, high: 0.38, few: 4, mood: 12, skill: 0.7, pay: 0 },
  { level: "challenge", aim: 0.16, low: 0.08, high: 0.27, few: 1, mood: 28, skill: 0.7, pay: 1 },
];
const levelOf = (level: ObjectiveLevel) => OBJECTIVES.find((o) => o.level === level)!;
/** Cheers the athlete up and makes them better at what they train for this season. Goals about shooting are all for the shooting. */
function reward(st: Career, name: string, { level, topic }: Objective): void {
  const { mood, skill } = levelOf(level), focus = topic === "shooting" ? "shoot" : focusOf(st, name), { base } = getDev(st, name), share = focus === "both" ? skill / 2 : skill;
  changeMood(st, name, mood);
  if (focus !== "shoot") base.ski += share;
  if (focus !== "ski") for (const s of ["prone", "stand"] as const) base[s] += share;
}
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

const shotsLabel = (n: number) => `Hit ${n}% of the targets this season`;
const cleanLabel = (n: number) => `${several(n, "race")} without a miss this season`;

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
  // How they shoot is about the whole season, wherever they race
  const shots: Idea = { goal: { topic: "shooting", kind: "shooting" }, targets: SHOT_LADDER, label: shotsLabel };
  const clean: Idea = { goal: { topic: "shooting", kind: "finishes", finish: null, clean: true }, targets: range(5, 1), label: cleanLabel };
  return [shots, clean, ...["World Cup", "IBU Cup", CHAMPS].filter((s) => raced.has(s)).flatMap((s): Idea[] => {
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
      label: (n) => n === 1 ? `Win the ${s} overall` : `Top ${n} in the ${s} overall`,
      own: (n) => Number.isFinite(best) && n < best && n > best / 2,
    };
    const clean = within([10, 20]).map((f): Idea => ({
      goal: { topic: "shooting", kind: "finishes", series: s, finish: f, clean: true }, targets: range(5, 1),
      label: (n) => `${several(n, resultName(f))} without a miss ${where}`,
    }));
    return [...counts, place, ...clean];
  })];
}

const objective = (name: string, level: ObjectiveLevel, goal: Omit<Goal, "from" | "pay">): Objective => (
  { ...goal, level, from: name, face: name, names: [name], pay: levelOf(level).pay, given: false }
);

/** Three objectives for one athlete, each on another topic if possible. `kept`: those that stay as they are. A challenge goes by `strong`, where the IBU Cup has full teams. */
function athleteObjectives(name: string, mine: Season, strong: Season, past: SeasonLine[], champs: string, nation: string, age: number, kept: Objective[]): Objective[] {
  const fitting = (season: Season) => objectiveIdeas(season, past, champs, age).flatMap((idea) => {
    const values = goalValues(idea.goal, season, nation);
    return idea.targets.map((target) => ({ idea, target, chance: chanceOf(idea.goal.kind, target, values), topic: idea.goal.topic, own: idea.own?.(target) ?? false }));
  });
  const fits = fitting(mine), hopes = fitting(strong);
  // The hardest first, so that it gets the best choice
  const chosen = [...kept];
  for (const { level, aim, low, high, few } of [...OBJECTIVES].reverse()) {
    if (chosen.some((c) => c.level === level)) continue;
    // Without a miss it takes half as many
    const enough = ({ idea: { goal }, target }: typeof fits[number]) => goal.kind !== "finishes" || goal.topic === "champs" || target >= (goal.clean ? few / 2 : few);
    const left = (level === "challenge" ? hopes : fits).filter((f) => enough(f) && !chosen.some((c) => c.topic === f.topic));
    let open = left.filter((f) => f.chance >= low && f.chance <= high);
    // Nothing that hard or easy: whatever comes closest
    if (!open.length) open = left.filter((f) => f.chance > 0.02 && Math.abs(f.chance - aim) < 0.25);
    if (!open.length) continue;
    const pick = pickOne(open, open.map((f) => Math.exp(-6 * Math.abs(f.chance - aim)) * (f.own ? 5 : 1) * (level === "challenge" && f.topic === "shooting" ? 0.15 : 1) /
      count(open, (x) => x.topic === f.topic)));
    chosen.unshift(objective(name, level, { ...pick.idea.goal, target: pick.target, label: pick.idea.label(pick.target), chance: pick.chance }));
  }
  return chosen;
}

/** For those who won't race the World Cup or IBU Cup if things go as planned: the juniors want something from their own cup, the others want to race at all. */
function reserveObjectives(st: Career, a: Person, past: SeasonLine[]): Objective[] {
  const junior = st.squads[a.gender].junior.includes(a.fullName), series = junior ? JUNIOR : "IBU Cup", place = expectedPlace(st, a, series), full = expectedPlace(st, a, series, true), reach = junior ? 1 : withinReach(past, series, a.age ?? 27);
  const step = (share: number, from = place) => PLACES.find((p) => p >= Math.max(share * from, reach)) ?? 80;
  const goal = (level: ObjectiveLevel, finish: number | null, n = 1) => objective(a.fullName, level, {
    topic: "results", kind: "finishes", series, finish, target: n, chance: levelOf(level).aim, label: finish === null ? `${n} ${series} races` : `${several(n, resultName(finish))} in the ${series}`,
  });
  return [junior ? goal("steady", step(1), 4) : goal("steady", null, 8), goal("good", step(0.7), 3), goal("challenge", step(junior ? 0.42 : 0.3, full), junior ? 1 : 2)];
}

/** `keep`: the objectives that stay, for a season that has begun. */
export function makeObjectives(st: Career, outlook: Season, keep: (o: Objective) => boolean = () => false): void {
  const finishes = groupBy(outlook.finishes, (f) => f.fullName), overall = groupBy(outlook.overall, (o) => o.fullName), champs = champsName(st.season);
  const before = st.objectives;
  const full = outlook.full ?? outlook, others = (all: { series: string }) => all.series !== "IBU Cup", ibu = (all: { series: string }) => !others(all);
  const strong = (name: string): Season => { const own = (x: { fullName: string | null }) => x.fullName === name; return { ...outlook, finishes: [...outlook.finishes.filter(others), ...full.finishes.filter(ibu)].filter(own), overall: [...outlook.overall.filter(others), ...full.overall.filter(ibu)].filter(own) }; };
  st.objectives = Object.fromEntries(ownAthletes(st).map((a) => {
    const name = a.fullName, past = careerHistory(st, name), own = finishes.get(name), kept = (before[name] ?? []).filter(keep), reserve = () => [...kept, ...reserveObjectives(st, a, past).filter((r) => !kept.some((k) => k.level === r.level))];
    const inOrder = (all: Objective[]) => sortBy(all, (g) => OBJECTIVES.findIndex((o) => o.level === g.level));
    if (!own) return [name, inOrder(reserve())];
    const goals = athleteObjectives(name, { ...outlook, finishes: own, overall: overall.get(name) ?? [] }, strong(name), past, champs, st.nation, a.age ?? 27, kept);
    const all = goals.length === 3 ? goals : [...goals, ...reserve().filter((r) => !goals.some((g) => g.level === r.level))];
    return [name, inOrder(all)];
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
  }
}

/** Goals about shooting were once about one series, and some said that it would be the best season yet. */
export function seasonShooting(st: Career): void {
  for (const g of Object.values(st.objectives ?? {}).flat()) {
    g.label = g.label.replace(", the best season yet", "");
    if (!g.series || g.given || !(g.kind === "shooting" || (g.clean && g.finish === null))) continue;
    delete g.series;
    g.label = g.kind === "shooting" ? shotsLabel(g.target) : cleanLabel(g.target);
  }
}

// ---- During the season ---------------------------------------------------------

const MOVE_RUNS = 60;
const SETTLED = 3; // weekends in the other series before the goals follow
/** A goal for what is left of the season in one series, counting what they have done there already. */
function goalNow(st: Career, name: string, series: string, level: ObjectiveLevel, topics: string[]): Objective | null {
  const a = st.world.athletes.find((a) => a.fullName === name)!, { nation } = st, ours = (x: { gender: string; nation: string }) => x.nation === nation && x.gender === a.gender;
  const races = pendingRaces(st, series).filter((r) => r.week >= st.week && r.gender === a.gender && !isTeamRace(r.race_type));
  if (!races.length) return null;
  // On their own in the team, so that they surely race there
  const nations = st.world.nations.map((n) => ours({ nation: n.nat, gender: n.gender }) ? { ...n, holder: undefined, wc_spots: series === "World Cup" ? 1 : 0 } : n);
  const ahead = seasonOutlook({ ...st, calendar: { ...st.calendar, races }, world: { athletes: st.world.athletes.filter((x) => x === a || !ours(x)), nations } }, MOVE_RUNS);
  const own = (f: { fullName: string | null; series: string }) => f.fullName === name && f.series === series, soFar = seasonSoFar(st).finishes.filter(own);
  const season: Season = { ...ahead, finishes: [...ahead.finishes.filter(own), ...range(MOVE_RUNS).flatMap((run) => soFar.map((f) => ({ ...f, run })))], overall: [] };
  const open = objectiveIdeas(season, careerHistory(st, name), champsName(st.season), a.age ?? 27).filter((i) => i.goal.series === series && i.goal.kind === "finishes" && !topics.includes(i.goal.topic)).flatMap((idea) => {
    const values = goalValues(idea.goal, season, nation), done = goalValues(idea.goal, { ...season, runs: 1, finishes: soFar.map((f) => ({ ...f, run: 0 })) }, nation)[0];
    return idea.targets.filter((t) => t > done).map((target) => ({ idea, target, chance: chanceOf("finishes", target, values) }));
  });
  const { aim } = levelOf(level), close = open.filter((o) => o.chance > 0.02 && Math.abs(o.chance - aim) < 0.25);
  if (!close.length) return null;
  // Rather a better place than one more of the same
  const { idea, target, chance } = pickOne(close, close.map((o) => Math.exp(-25 * Math.abs(o.chance - aim)) / o.target));
  return objective(name, level, { ...idea.goal, target, label: idea.label(target), chance });
}
/** Their nation has kept the World Cup place they won: the IBU Cup is done, and something new waits. */
export function movedUp(st: Career, name: string): void {
  const all = st.objectives[name];
  if (!all) return;
  for (const g of all) if (g.series === "IBU Cup" && !g.given) {
    g.given = true;
    reward(st, name, g);
  }
  const next = goalNow(st, name, "World Cup", "good", []);
  if (!next) return;
  all.unshift(next);
  tell(st, { kind: "aim", goal: next });
}
/** Whoever has raced in the other series for some weeks wants something there instead. */
export function followSquads(st: Career): void {
  for (const a of ownAthletes(st)) {
    const name = a.fullName, squad = squadKeyOf(st, name), all = st.objectives[name] ?? [], series = squad === "wc" ? "World Cup" : squad === "ibu" ? "IBU Cup" : null, other = series === "World Cup" ? "IBU Cup" : "World Cup";
    if (!series || trialOf(st, a.gender) === name || !all.some((g) => g.series === other && !g.given)) continue;
    const weeks = new Map<number, Set<string>>();
    for (const r of st.history.races) if (r.series === series || r.series === other) if (soloOf(st.history.results[r.key]).some((x) => x.fullName === name)) weeks.set(r.week, (weeks.get(r.week) ?? new Set()).add(r.series));
    const last = [...weeks].sort(([x], [y]) => y - x).slice(0, SETTLED);
    if (last.length < SETTLED || last.some(([, where]) => where.has(other))) continue;
    all.forEach((g, i) => {
      if (g.series !== other || g.given) return;
      const next = goalNow(st, name, series, g.level, all.filter((x) => x !== g && !x.given && x.topic !== "results").map((x) => x.topic));
      if (!next || all.some((x) => x.label === next.label)) return;
      all[i] = next;
      tell(st, { kind: "aim", goal: next });
    });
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
      reward(st, name, goal);
    });
  }
}
export const givenObjectives = (st: Career): Objective[] => Object.values(st.objectives).flat().filter((g) => g.given);
export const challengePay = (st: Career): number => sum(givenObjectives(st).map((g) => g.pay));
