// Season goals. Different people want something from the player: the federation, the fans at a home
// race, coaches and a rival nation. What the athletes want is in objectives.ts. Every goal is
// picked at a level the team would reach in about a quarter of all seasons without any help, going
// by seasonOutlook(). So it takes a good season to get them all. The federation wants more of a
// team that has grown since the start of the career.
//
// Kinds of goals:
//   "finishes"  at least `target` finishes that fit series, round, race_type, gender, names,
//               finish (this place or better), clean (no miss); `athletes`: count athletes instead
//   "overall"   the best (or `nth` best) place in the overall of a series
//   "rival"     more World Cup points than nation `rival`
//   "nations"   a place in the Nations Cup; there is always one of these
//   "shooting"  percentage of targets hit in a series
import type { RaceType } from "../core/types.ts";
import { pickOne } from "../core/rng.ts";
import { best, clamp, count, groupBy, mean, ordinal, PLACE_LADDER, range, sortBy, top, unique } from "../core/util.ts";
import { FORMATS } from "../race/formats.ts";
import { venue } from "../race/venues.ts";
import { GOAL_PAY } from "./budget.ts";
import { CHAMPS, CHAMPS_ROUND, champsName, JUNIOR, nextRaceNo } from "./calendar.ts";
import { isHost, ownWorldCup } from "./hosting.ts";
import { hopedMedals, onWarning, standingOf, warningGoal } from "./job.ts";
import { makeObjectives } from "./objectives.ts";
import { type Finish, type Season, seasonOutlook } from "./outlook.ts";
import { GENDERS, ownAthletes } from "./squads.ts";
import { nationsCup, racesOf } from "./standings.ts";
import { findSponsors } from "./sponsors.ts";
import type { Career, Goal, Status } from "./types.ts";

export const GOAL_AIM = 0.27; // chance to reach a goal without any help
const GOAL_RANGE: [number, number] = [0.15, 0.42];
const YOUNG_AGE = 22;
const GROWTH_AIM = 0.015; // less chance for every point the team has grown...
const LOWEST_AIM = 0.12; // ...but never below this
const SHOTS_NEEDED = 60;
const HOST_AIM = 0.2, HOST_PAY = 3;
const HOST_LIMITS: [number, number] = [0.08, 0.35];

// ---- Measuring ---------------------------------------------------------------

/** The season so far, as a single run. The team has no goals in the junior races, only the juniors themselves. */
export function seasonSoFar(st: Career, juniors = false): Season {
  const finishes = racesOf(st.history).filter((r) => juniors || r.series !== JUNIOR).flatMap(({ series, round, race_type, gender, results }) =>
    results.filter((r) => r.nation === st.nation).map((r): Finish => (
      { run: 0, series, round, race_type, gender, rank: r.rank, ..."fullName" in r ? { fullName: r.fullName, misses: r.total_misses } : { fullName: null, misses: null } }
    )));
  const overall = (["World Cup", "IBU Cup"] as const).flatMap((series) => GENDERS.flatMap((gender) =>
    (st.standings[`${series === "World Cup" ? "world_cup" : "ibu_cup"}_${gender.toLowerCase()}`] ?? []).filter((s) => s.nation === st.nation && s.points > 0)
      .map(({ fullName, rank }) => ({ run: 0, series, gender, fullName, rank }))));
  const nations = new Map<string, number[]>();
  for (const s of [...st.standings.world_cup_m ?? [], ...st.standings.world_cup_w ?? []]) nations.set(s.nation, [(nations.get(s.nation)?.[0] ?? 0) + s.points]);
  return { runs: 1, finishes, overall, nations, cup: [nationsCup(st.history).find((n) => n.nation === st.nation)?.rank ?? Infinity] };
}

type Idea = Omit<Goal, "topic" | "from" | "label" | "pay" | "target" | "chance">;
/** How far a goal is in every run: a number of finishes, a place or a lead in points. */
export function goalValues(goal: Idea, season: Season, nation: string): number[] {
  const { runs } = season, { series, round, race_type, gender, names } = goal;
  if (goal.kind === "nations") return season.cup;
  if (goal.kind === "rival") {
    const points = (n: string) => season.nations.get(n) ?? Array<number>(runs).fill(0), own = points(nation), theirs = points(goal.rival!);
    return own.map((p, i) => p - theirs[i]);
  }
  if (goal.kind === "overall") {
    const places = range(runs).map((): number[] => []);
    for (const p of season.overall) if ((!series || p.series === series) && (!gender || p.gender === gender) && (!names || names.includes(p.fullName))) places[p.run].push(p.rank);
    return places.map((p) => p.sort((a, b) => a - b)[(goal.nth ?? 1) - 1] ?? Infinity);
  }
  const fits = (f: Finish) => (!series || f.series === series) && (round === undefined || f.round === round) && (!race_type || f.race_type === race_type) &&
    (!gender || f.gender === gender) && (!names || (f.fullName !== null && names.includes(f.fullName)));
  if (goal.kind === "shooting") {
    const missed = Array<number>(runs).fill(0), shots = Array<number>(runs).fill(0);
    for (const f of season.finishes) {
      if (f.misses === null || !fits(f)) continue;
      missed[f.run] += f.misses;
      shots[f.run] += 5 * FORMATS[f.race_type as RaceType].shoots.length;
    }
    // Not after one lucky race
    return shots.map((n, i) => n >= SHOTS_NEEDED ? 100 * (1 - missed[i] / n) : 0);
  }
  const found = season.finishes.filter((f) => f.rank <= (goal.finish ?? Infinity) && fits(f) && (!goal.clean || f.misses === 0) &&
    (goal.relay === "too" || (f.fullName === null) === (goal.relay === "only")));
  const out = Array<number>(runs).fill(0);
  if (goal.athletes) {
    const seen = new Set<string>();
    for (const f of found) {
      const key = `${f.run}|${f.fullName}`;
      if (!seen.has(key)) out[f.run]++;
      seen.add(key);
    }
  } else for (const f of found) out[f.run]++;
  return out;
}
export const goalReached = (kind: Goal["kind"], target: number, value: number): boolean =>
  kind === "rival" ? value > 0 : kind === "overall" || kind === "nations" ? value <= target : value >= target;
/** How often this target is reached. */
export const chanceOf = (kind: Goal["kind"], target: number, values: number[]): number => count(values, (v) => goalReached(kind, target, v)) / values.length;

// ---- Expectations ------------------------------------------------------------

/** Rating of the best four men and women. */
export function teamStrength(st: Career): number {
  const own = ownAthletes(st);
  return mean(GENDERS.flatMap((g) => top(own.filter((a) => a.gender === g), 4, (a) => a.overall_rating).map((a) => a.overall_rating)));
}
const federationAim = (st: Career): number => clamp(GOAL_AIM - GROWTH_AIM * (teamStrength(st) - (st.first_strength ?? teamStrength(st))), LOWEST_AIM, GOAL_AIM);

// ---- Choosing ----------------------------------------------------------------

const COUNT_LADDER = [...range(12, 1), 14, 16, 18, 20, 25, 30, 35, 40, 50, 60];
const finishWord = (f: number) => f === 1 ? "win" : f === 3 ? "podium" : `top ${f}`;
const counted = (n: number, one: string, many: string) => n === 1 ? one : `${n} ${many}`;

export interface Ideas {
  team: Goal[];
  champs: Goal[];
  home: Goal[];
  other: Goal[];
}
/** A few goals of each part of the season, all of about the same difficulty. `aim`: instead of what is usual. */
export function goalIdeas(st: Career, outlook: Season, limits = GOAL_RANGE, aim?: number): Ideas {
  const { nation } = st, inWc = outlook.overall.some((o) => o.series === "World Cup"), main = inWc ? "World Cup" : "IBU Cup", champs = champsName(st.season);
  const place = (id: string) => venue(id)!.name.replace(/\u2013.*/, ""), strict = federationAim(st);
  const genders = unique(outlook.finishes.filter((f) => f.series === main && f.fullName !== null).map((f) => f.gender)), sex: Record<string, string> = { M: "men's", W: "women's" };

  /** The target that is reached about as often as it should be; nothing if none comes close. */
  const goal = (topic: string, from: string, idea: Idea, targets: number[], label: (n: number) => string, flag = nation): Goal[] => {
    const values = goalValues(idea, outlook, nation), want = aim ?? (from === "Federation" ? strict : GOAL_AIM), scale = aim ? 1 : want / GOAL_AIM;
    const options = targets.map((target) => ({ target, chance: chanceOf(idea.kind, target, values) })), { target, chance } = best(options, (o) => -Math.abs(o.chance - want))!;
    return chance < limits[0] * scale || chance > limits[1] * scale ? [] : [{ topic, from, pay: GOAL_PAY, flag, ...idea, target, label: label(target), chance }];
  };
  const finishes = (finish: number, more: Partial<Idea> = {}): Idea => ({ kind: "finishes", finish, ...more });
  // "A win", "3 podiums", "2 top 10s"
  const results = (f: number, after: string) => (n: number) => `${counted(n, f === 1 ? "A win" : f === 3 ? "A podium" : `A top ${f}`, `${finishWord(f)}s`)} ${after}`;
  const up = range;

  const overall = (which: string) => (n: number) => n === 1 ? `Win the ${which} overall` : `Top ${n} in the ${which} overall`;
  const team = [
    ...goal("overall", "Federation", { kind: "overall", series: main }, PLACE_LADDER, overall(main)),
    ...genders.flatMap((g) => goal(`overall_${g}`, "Federation", { kind: "overall", series: main, gender: g }, PLACE_LADDER, overall(`${sex[g]} ${main}`))),
    ...goal("overall_two", "Federation", { kind: "overall", series: main, nth: 2 }, PLACE_LADDER.slice(1), (n) => `Two athletes in the top ${n} of the ${main} overall`),
    ...[1, 3, 10, 20].flatMap((f) => goal(`total_${f}`, "Federation", finishes(f, { series: main }), COUNT_LADDER.slice(1), results(f, `in the ${main}`))),
    ...inWc ? [] : [30, 40, 50, 60, 70, 80].flatMap((f) => goal("best", "Federation", finishes(f, { series: main }), up(5, 1), results(f, `in the ${main}`))),
  ];

  const wants = st.calendar.championships?.country === nation ? "Home fans" : "Federation";
  const big = st.calendar.championships ? [
    ...goal("medals", wants, finishes(3, { series: CHAMPS, relay: "too" }), up(15, 1), (n) => `${counted(n, "A medal", "medals")} at the ${champs}`),
    ...goal("gold", wants, finishes(1, { series: CHAMPS, relay: "too" }), up(6, 1), (n) => `${counted(n, "Gold", "gold medals")} at the ${champs}`),
    ...goal("relay_medal", "Relay team", finishes(3, { series: CHAMPS, relay: "only" }), up(3, 1), (n) => `${counted(n, "A relay medal", "relay medals")} at the ${champs}`),
    ...[5, 10, 15, 20, 30, 40, 50, 60, 70].flatMap((f) => goal("champs_place", wants, finishes(f, { series: CHAMPS }), up(3, 1), results(f, `at the ${champs}`))),
    ...[3, 10, 20].flatMap((f) => goal("champs_athletes", wants, finishes(f, { series: CHAMPS, athletes: true }), up(4, 2),
      (n) => `${n} different athletes ${f === 3 ? "on the podium" : `in the top ${f}`} at the ${champs}`)),
  ] : [];

  // Races at home, or else at one of the great venues of the sport
  const raced = new Set(outlook.finishes.map((f) => `${f.series}|${f.round}`));
  const events = [...st.calendar.world_cup_stops, ...st.calendar.ibu_cup_stops, ...st.calendar.junior_stops].filter((s) => raced.has(`${s.series}|${s.round}`));
  const at = ({ series, round, venue_id }: typeof events[number], topic: string, from: string, flag: string) => {
    const where = `at the ${series} in ${place(venue_id)}`;
    return [
      ...[1, 3, 5, 10, 15, 20, 30].flatMap((f) => goal(topic, from, finishes(f, { series, round }), up(3, 1), results(f, where), flag)),
      ...[1, 3, 5].flatMap((f) => goal(topic, from, finishes(f, { series, round, relay: "only" }), [1], () => `${f === 5 ? "A top 5" : f === 3 ? "A podium" : "A win"} in a relay ${where}`, flag)),
    ];
  };
  let home = events.filter((e) => e.country === nation);
  if (home.some((e) => isHost(st, e))) home = home.filter((e) => isHost(st, e));
  if (home.some((e) => e.series === main)) home = home.filter((e) => e.series === main);
  const classic = events.filter((e) => ["OSL", "ANT", "RUH", "OBE", "HOC"].includes(e.venue_id) && e.series === main && e.country !== nation);

  const young = ownAthletes(st).filter((a) => a.age !== null && a.age <= YOUNG_AGE).map((a) => a.fullName), rivals = inWc ? [...outlook.nations.keys()].filter((n) => n !== nation) : [];
  const types = { SP: "sprints", PU: "pursuits", IN: "individuals", MS: "mass starts", M6: "mass starts" };
  const other = [
    ...classic.flatMap((e) => at(e, "classic", `${place(e.venue_id)} classic`, e.country)),
    ...[10, 20, 40].flatMap((f) => goal("clean", "Shooting coach", finishes(f, { series: main, clean: true }), COUNT_LADDER, (n) => `${n === 1 ? `A top ${f}` : `${n} top ${f}s`} without a miss`)),
    ...Object.entries(types).flatMap(([t, what]) => [3, 10].flatMap((f) => goal("discipline", "Ski coach", finishes(f, { series: main, race_type: t }), up(10, 1), results(f, `in ${main} ${what}`)))),
    ...[1, 3, 5].flatMap((f) => goal("relays", "Relay team", finishes(f, { series: main, relay: "only" }), up(8, 1), results(f, `in ${main} relays`))),
    ...[3, 10, 20].flatMap((f) => goal("many", "Federation", finishes(f, { series: main, athletes: true }), up(9, 2),
      (n) => `${n} different athletes ${f === 3 ? "on" : "in"} ${inWc ? "a" : "an"} ${main} ${f === 3 ? "podium" : `top ${f}`}`)),
    ...young.length ? [3, 10, 20, 30, 40].flatMap((f) => goal("young", "Junior coach", finishes(f, { names: young }), up(6, 1), results(f, `by an athlete under ${YOUNG_AGE + 1}`))) : [],
    ...rivals.flatMap((r) => goal("rival", "Rivalry", { kind: "rival", rival: r }, [0], () => `More World Cup points than ${r}`, r)),
    ...inWc ? [1, 3].flatMap((f) => goal("ibu", "IBU Cup team", finishes(f, { series: "IBU Cup" }), up(14, 2), results(f, "in the IBU Cup"))) : [],
  ];
  return { team, champs: big, home: home.flatMap((e) => at(e, "home", "Home fans", nation)), other };
}

/** The federation always wants a place in the Nations Cup, whatever the chance comes to. */
function nationsGoal(st: Career, outlook: Season): Goal {
  const chance = (t: number) => count(outlook.cup, (c) => c <= t) / outlook.runs, aim = federationAim(st);
  let target = best(sortBy(unique(outlook.cup), (c) => c), (t) => -Math.abs(chance(t) - aim))!;
  if (chance(target) > 0.5 && target > 1) target--;
  const label = target === 1 ? "Win the Nations Cup" : target <= 3 ? `Top ${target} in the Nations Cup` : `${ordinal(target)} or better in the Nations Cup`;
  return { topic: "nations_cup", from: "Federation", flag: st.nation, pay: GOAL_PAY, kind: "nations", target, label, chance: chance(target) };
}

function quantile(xs: number[], p: number): number {
  const s = [...xs].sort((a, b) => a - b), at = (s.length - 1) * p, low = Math.floor(at);
  return s[low] + (at - low) * ((s[low + 1] ?? s[low]) - s[low]);
}
/**
 * Whatever good finish is within reach of the very smallest teams, by kind of race. Real fields
 * are smaller than in the outlook at that end, hence the 0.8.
 */
export function bestPlaces(st: Career, outlook: Season, aim = GOAL_AIM): Goal[] {
  const words: Record<string, string> = { SP: "sprint", PU: "pursuit", IN: "individual", MS: "mass start", M6: "mass start" };
  return [...groupBy(outlook.finishes.filter((f) => f.fullName !== null), (f) => `${f.series}|${f.race_type}`)].map(([, own]): Goal => {
    const { series, race_type } = own[0], first = [...groupBy(own, (f) => f.run).values()].map((x) => Math.min(...x.map((f) => f.rank)));
    const finish = 5 * Math.ceil(0.8 * quantile(first, aim) / 5), where = series === CHAMPS ? `${words[race_type]} at the ${champsName(st.season)}` : `${series} ${words[race_type]}`;
    return {
      topic: `best_${series}${race_type}`, from: "Federation", flag: st.nation, pay: GOAL_PAY, kind: "finishes", series, race_type, finish, target: 1,
      label: `Top ${finish} in ${/^i/i.test(where) ? "an" : "a"} ${where}`, chance: aim,
    };
  });
}

/** One of these goals: first a topic, new ones before last season's, then a goal on it. */
export function pickGoal(ideas: Goal[], avoid: string[] = []): Goal[] {
  // Counting to fifty isn't much fun, so big numbers are for when there is nothing else
  const small = ideas.filter((g) => g.kind !== "finishes" || g.target <= 12), from = small.length ? small : ideas;
  if (!from.length) return [];
  const topics = unique(from.map((g) => g.topic)), open = topics.filter((t) => !avoid.includes(t)), topic = pickOne(open.length ? open : topics);
  return [pickOne(from.filter((g) => g.topic === topic))];
}

export function makeGoals(st: Career): void {
  const outlook = seasonOutlook(st), last = st.last_topics;
  let ideas = goalIdeas(st, outlook);
  // Hardly anything fits the smallest teams, so theirs may be easier or harder
  if (Object.values(ideas).flat().length < 3) ideas = goalIdeas(st, outlook, [0.02, 0.95]);
  const other = [...ideas.other, ...ideas.team], topics = () => goals.map((g) => g.topic);
  let goals = [nationsGoal(st, outlook), ...pickGoal(ideas.champs, last)];
  // The home race always counts for something. Without one, somebody else has a wish
  goals.push(...pickGoal(ideas.home.length ? ideas.home : other, last));
  // The federation paid for a World Cup at home and wants to see something there
  if (ownWorldCup(st)) goals.push(...pickGoal(goalIdeas(st, outlook, HOST_LIMITS, HOST_AIM).home.filter((g) => isHost(st, { series: g.series!, round: g.round! }) && !goals.some((x) => x.label === g.label))).map((g) => ({ ...g, topic: "host", from: "Federation", pay: HOST_PAY })));
  // Small teams may have too few ideas of the right difficulty in one part
  const all = [...ideas.team, ...ideas.champs, ...ideas.home, ...ideas.other, ...ideas.team, ...goals.length < 3 ? bestPlaces(st, outlook) : []];
  while (goals.length < 3) {
    const rest = all.filter((g) => !topics().includes(g.topic));
    if (!rest.length) break;
    goals.push(...pickGoal(rest, last));
  }
  // Now and then a fourth goal comes on top
  if (ideas.home.length && other.length) goals.push(...pickGoal(other, [...last, ...topics()]));
  if (onWarning(st)) goals = [...warningGoal(st, outlook), ...goals];
  st.goals = goals;
  st.job.hoped = hopedMedals(outlook);
  st.job.strict = standingOf(st, st.nation) >= 90;
  makeObjectives(st, outlook);
  findSponsors(st, outlook);
}

// ---- Following ---------------------------------------------------------------

/** Only new sponsors, for careers from before there were any. */
export const makeSponsors = (st: Career): void => findSponsors(st, seasonOutlook(st));

/** Has the event a goal is about been held? */
function goalOver(goal: Goal, st: Career): boolean {
  const round = goal.round ?? (goal.series === CHAMPS ? CHAMPS_ROUND : undefined);
  if (round === undefined) return false;
  const races = st.calendar.races.filter((r) => r.series === goal.series && r.round === round);
  return races.length > 0 && st.week >= Math.max(...races.map((r) => r.week)) && nextRaceNo(st, goal.series!, round) === null;
}
/** Where a goal stands. */
export function goalStatus<T extends Goal>(goal: T, st: Career, season = seasonSoFar(st)): T & Status {
  const value = goalValues(goal, season, st.nation)[0], done = goalReached(goal.kind, goal.target, value);
  const now = goal.kind === "rival" ? value === 0 ? "\u2013" : `${value > 0 ? "+" : "\u2212"}${Math.abs(value)}`
    : goal.kind === "overall" || goal.kind === "nations" ? Number.isFinite(value) ? ordinal(value) : "\u2013"
    : goal.kind === "shooting" ? value > 0 ? `${Math.floor(value)}%` : "\u2013"
    : goal.target === 1 ? "" : `${Math.min(value, goal.target)} / ${goal.target}`;
  return { ...goal, now, done, missed: !done && goalOver(goal, st) };
}
export function goalsStatus(st: Career): (Goal & Status)[] {
  const season = seasonSoFar(st);
  return (st.goals ?? []).map((g) => goalStatus(g, st, season));
}
/** Goals decided at this event. */
export const eventGoals = (st: Career, series: string, round?: number): (Goal & Status)[] =>
  goalsStatus(st).filter((g) => g.series === series && (series === CHAMPS || g.round === round));
