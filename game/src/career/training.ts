// How athletes develop. Everyone in the world, on the player's team or not, has:
//   - a baseline: small changes to their ratings that build up over the season, driven by age,
//     training, potential and results
//   - form in each skill, in rating points: moves week to week and drops when ill
//   - energy (0-100): spent on training and racing, restored by rest
//   - now and then an illness or injury
// Nothing here is explained on screen; players find out by playing.
import { rivalEdge } from "./rival_teams.ts";
import { traitCost, traitGain, traitKnack, traitPoints } from "./traits.ts";
import type { Athlete } from "../core/types.ts";
import { chance, exponential, normal, pickOne, random, uniform } from "../core/rng.ts";
import { overallAfter, quicker } from "../core/ratings.ts";
import { clamp, interpolate, mapValues, unique } from "../core/util.ts";
import { draftBlock, energyOf, restBelow, shapeAfter, teamBlock, workOf } from "./blocks.ts";
import { teamLevels } from "./budget.ts";
import { weeksToChamps } from "./calendar.ts";
import { MOOD_START, moodPush } from "./mood.ts";
import { dayForm } from "./peaks.ts";
import { countStarts, growAge, growthShare } from "./potential.ts";
import { contenders, squadNames } from "./squads.ts";
import { type Care, careOf, levelCare } from "./staff.ts";
import type { Career, Current, Dev, Focus, Person, Plan, Setback, Skill, Skills } from "./types.ts";
import type { RaceInfo } from "./types.ts";
import { prepareSkis } from "./wax.ts";
import type { Result } from "../race/results.ts";

export const SKILLS: Skill[] = ["ski", "prone", "stand"];
export const RACE_ENERGY = -4;
export const TIRED_BELOW = 60; // at or above this, athletes race at full speed
export const WORN_OUT = TIRED_BELOW / 2; // below this their energy is in the red
const MAX_SLOWDOWN = 0.04; // share of ski speed lost at zero energy
const MAX_FORM = 6;

// What one rating point is worth, measured from the athlete data
export const SPEED_PER_POINT = 0.0025; // share of ski speed
export const HIT_PER_POINT = 0.005; // hit probability

// Chance per athlete per week, before tiredness
const P_ILLNESS = 0.027, P_INJURY = 0.010;
// level, chance, cost, weeks from-to, names
type Kind = [number, number, number, number, number, string[]];
const ILLNESSES: Kind[] = [
  [1, 0.66, 2, 1, 1, ["Cold", "Sore throat"]], [2, 0.26, 7, 1, 2, ["Flu", "Stomach bug"]], [3, 0.08, 0, 2, 3, ["Chest infection", "High fever"]],
];
const INJURIES: Kind[] = [
  [1, 0.50, 2, 1, 2, ["Sore back", "Sore knee"]], [2, 0.30, 7, 2, 3, ["Calf strain", "Shoulder strain"]],
  [3, 0.15, 0, 3, 5, ["Stress fracture", "Torn muscle"]], [3, 0.05, 0, 8, 12, ["Torn ligament", "Broken wrist"]],
];

export const limitForm = (x: number): number => clamp(x, -MAX_FORM, MAX_FORM);
const skills = (value: (s: Skill) => number): Skills => ({ ski: value("ski"), prone: value("prone"), stand: value("stand") });

// ---- An athlete's state ------------------------------------------------------

export const newDev = (): Dev => ({ base: skills(() => 0), form: skills(() => 0), energy: 100, setback: null });
export const getDev = (st: Career, name: string): Dev => st.devs[name] ??= newDev();
export const isOut = (d: Dev): boolean => d.setback?.level === 3;
/** They can't train: ill, injured or empty. */
export function mustRest(st: Career, name: string): boolean {
  const d = getDev(st, name);
  return !!d.setback || d.energy < restBelow(teamBlock(st));
}
/** What they do this week: what the team does, or rest. */
export const getPlan = (st: Career, name: string): Plan => st.plans[name] ?? (mustRest(st, name) ? "rest" : teamBlock(st));
export function addEnergy(st: Career, name: string, by: number): void {
  const d = getDev(st, name);
  d.energy = clamp(d.energy + by, 0, 100);
}

/** Ratings and condition as they are today. */
export function currentAthletes(st: Career, athletes: readonly Person[]): Current[] {
  const peak = dayForm(st), top = (x: number) => Math.min(99, x);
  return athletes.map((a) => {
    const d = st.devs[a.fullName] ?? newDev(), { base, quick = 0 } = d, extra = peak(a.nation), form = skills((s) => d.form[s] + extra);
    const now = { ski_rating: a.ski_rating + base.ski, prone_rating: a.prone_rating + base.prone, stand_rating: a.stand_rating + base.stand, shoot_speed_rating: a.shoot_speed_rating + quick };
    return {
      ...a, ski_rating: top(now.ski_rating), prone_rating: top(now.prone_rating), stand_rating: top(now.stand_rating),
      shoot_accuracy_rating: top(a.shoot_accuracy_rating + (base.prone + base.stand) / 2),
      overall_rating: top(overallAfter(a, now)), shoot_speed_rating: top(now.shoot_speed_rating),
      ski_form: form.ski, prone_form: form.prone, stand_form: form.stand, form: (form.ski * 2 + form.prone + form.stand) / 4,
      energy: d.energy, setback: d.setback, mood: d.mood ?? MOOD_START, out: isOut(d),
    };
  });
}

// ---- Weekly progress ---------------------------------------------------------

export const SHOOTING_YEARS = 3; // shooting can be learned a few years longer

/** Average rating points gained from one session: the young learn fastest, and there is less left to gain near the top. */
function sessionGain(age: number, rating: number, skill: Skill): number {
  const byAge = interpolate([18, 22, 26, 30, 34, 38], [0.38, 0.30, 0.18, 0.08, 0.03, 0.01], age - (skill === "ski" ? 0 : SHOOTING_YEARS));
  return byAge * clamp((99 - rating) / 25, 0.15, 1.2);
}
/** Rating points gained or lost per week just from getting older. Shooting holds up better than skiing. */
function ageDrift(age: number, skill: Skill): number {
  const drift = interpolate([18, 24, 28, 32, 36, 40], [0.09, 0.05, 0.01, -0.03, -0.09, -0.15], age);
  return skill !== "ski" && drift < 0 ? drift / 3 : drift;
}
/** 0 when rested, 1 when completely empty. */
export const tiredness = (energy: number): number => Math.max(0, TIRED_BELOW - energy) / TIRED_BELOW;

/** Maybe a setback. Tired athletes are up to three times as likely to get one. */
function rollSetback(energy: number, care: number): Setback | null {
  const risk = (1 + 2 * tiredness(energy)) * care, roll = random();
  const kinds = roll < P_ILLNESS * risk ? ILLNESSES : roll < (P_ILLNESS + P_INJURY) * risk ? INJURIES : null;
  if (!kinds) return null;
  const [level, , cost, from, to, names] = pickOne(kinds, kinds.map((k) => k[1]));
  return { name: pickOne(names), level, cost, weeks: from + Math.floor(random() * (to - from + 1)) };
}

/** One week for one athlete. `care`: what their nation's staff does for them; `focus`: for those of the player. */
function developAthlete(d: Dev, plan: Plan, a: Person, care: Care, focus?: Focus): void {
  const growing = growAge(a), share = growthShare(a, growing), ill = d.setback, tired = tiredness(d.energy);
  const work = workOf(plan, focus), shape = shapeAfter(plan, d.load ?? 0, focus), energy = energyOf(plan, focus), weak: Skill = a.prone_rating < a.stand_rating ? "prone" : "stand";
  // Most sessions give a little, a few click; tired athletes gain less
  const session = (rating: number, skill: Skill) => ill ? 0 : traitGain(a) * exponential() * sessionGain(growing, rating, skill) * (1 - 0.7 * tired) * share * care.gain(skill, a);
  for (const skill of SKILLS) {
    // On the range they work on what they are worse at first
    const amount = skill === "ski" ? work.ski : work.shoot * (skill === weak ? 1.25 : 0.75), drift = ageDrift(growing, skill);
    let change = drift * (drift > 0 ? share : 1) + normal(0, 0.04);
    if (amount) change += amount * session(a[`${skill}_rating`], skill);
    d.base[skill] += change;
    d.form[skill] = limitForm(d.form[skill] * 0.8 + normal(0, 0.6) - 1.5 * tired + moodPush(d.mood) + (skill === "ski" ? shape.ski : shape.shoot) + (amount ? normal(0, 0.8) : 0) - (ill ? ill.level * 0.7 : 0));
  }
  if (work.speed) d.quick = (d.quick ?? 0) + work.speed * session(a.shoot_speed_rating, "stand");
  d.load = shape.load;
  d.energy = clamp(d.energy + energy * (energy < 0 ? traitCost(a) : 1), 0, 100);

  if (ill) {
    // Training through it can make it drag on; rest sometimes clears it early
    ill.weeks -= 1;
    if (plan === "rest" ? chance(0.2 + care.recovery) : false) ill.weeks -= 1;
    if (plan !== "rest" && chance(0.4)) ill.weeks += 1;
    if (ill.weeks <= 0) d.setback = null;
  } else d.setback = rollSetback(d.energy, care.risk);
}

/**
 * What rival coaches choose: rest when ill or low on energy, otherwise what their nation has planned,
 * or something of their own. Medal contenders rest before the championships. `toChamps`: weeks from the next races to them.
 */
function rivalPlans(st: Career, athletes: Current[], toChamps: number): Plan[] {
  const best = toChamps >= -1 && toChamps <= 2 ? contenders(athletes, st.world.nations) : new Set();
  const plans = new Map(unique(athletes.map((a) => a.nation)).map((n) => [n, draftBlock(st, n, st.week)]));
  return athletes.map((a) => {
    const below = best.has(a.fullName) ? toChamps > 0 ? 85 : 72 : uniform(45, 80);
    if (a.setback || a.energy < below) return "rest";
    return chance(0.2) ? pickOne(["ski", "range", "sharp"] as Plan[]) : plans.get(a.nation)!;
  });
}

/** Everyone trains for a week. */
export function trainingWeek(st: Career): void {
  const mine = new Set(squadNames(st)), athletes = currentAthletes(st, st.world.athletes), plans = rivalPlans(st, athletes, weeksToChamps(st, st.week + 1)), ours = careOf(st);
  athletes.forEach((a, i) => {
    const own = mine.has(a.fullName);
    developAthlete(getDev(st, a.fullName), own ? getPlan(st, a.fullName) : plans[i], a, own ? ours : levelCare(teamLevels(st, a.nation)), own ? st.season_plan.focus[a.fullName] ?? "both" : undefined);
  });
}

// ---- Racing ------------------------------------------------------------------

/**
 * Everyone fit to race, for choosing teams. Tired, ill and out-of-form athletes look weaker to
 * their coach than their rating says.
 */
export const availableAthletes = (st: Career): (Current & { rated: number })[] =>
  currentAthletes(st, st.world.athletes).filter((a) => !a.out)
    .map((a) => ({ ...a, rated: a.overall_rating, overall_rating: a.overall_rating + a.form - 8 * tiredness(a.energy) - 1.5 * (a.setback?.cost ?? 0) }));

/** Race field with every athlete at their current level, on the skis their nation has prepared. In summer they are on roller skis, the same for all. */
export function raceField(st: Career, info: RaceInfo): Athlete[] {
  const peak = dayForm(st), skis = info.series !== "Summer" ? prepareSkis(st, info) : new Map<string, number>(), edges = rivalEdge(st, info);
  return st.world.athletes.map((a) => {
    const d = st.devs[a.fullName] ?? newDev(), extra = peak(a.nation), edge = edges.get(a.nation), trait = traitPoints(st, a, info);
    // Racing while ill usually costs something, but now and then it doesn't
    const cost = !d.setback || chance(0.25) ? 0 : d.setback.cost * uniform(0.5, 1.3);
    const points = skills((s) => d.base[s] + d.form[s] + extra + (edge?.[s === "ski" ? "ski" : "shoot"] ?? 0) + trait[s === "ski" ? "ski" : "shoot"] - cost * (s === "ski" ? 1 : 0.5));
    return {
      ...a, knack: traitKnack(a), skiSpeedKPH: a.skiSpeedKPH * (1 + points.ski * SPEED_PER_POINT + (skis.get(a.nation) ?? 0)) * (1 - tiredness(d.energy) * MAX_SLOWDOWN),
      prone: clamp(a.prone + points.prone * HIT_PER_POINT, 0, 1), stand: clamp(a.stand + points.stand * HIT_PER_POINT, 0, 1),
      ...d.quick && { shoot_speed_rating: Math.min(99, a.shoot_speed_rating + d.quick), prone_shots: quicker(a.prone_shots, d.quick), stand_shots: quicker(a.stand_shots, d.quick) },
    };
  });
}

/** Places the athletes in a race could expect, going by their ratings. */
export function expectedRanks(st: Career, names: string[]): number[] {
  const overall = new Map(st.world.athletes.map((a) => [a.fullName, a.overall_rating])), ratings = names.map((n) => overall.get(n) ?? 60);
  return ratings.map((r) => ratings.reduce((n, x) => n + (x > r ? 1 : x === r ? 0.5 : 0), 0.5));
}

/**
 * What a race does to the athletes who started it: it costs energy, a result better or worse than
 * their rating moves form and baseline, and racing through illness can make it worse.
 */
export function raceEffects(st: Career, results: Result[], starters: string[]): void {
  const solo = results.flatMap((r) => "fullName" in r ? [r] : []), expected = expectedRanks(st, solo.map((r) => r.fullName));
  const people = new Map(st.world.athletes.map((a) => [a.fullName, a]));
  const surprise = new Map(solo.map((r, i) => [r.fullName, (expected[i] - r.rank) / solo.length]));
  for (const name of starters) {
    const d = getDev(st, name), s = surprise.get(name);
    d.energy = clamp(d.energy + RACE_ENERGY * traitCost(people.get(name)), 0, 100);
    if (s !== undefined) {
      d.luck = [(d.luck?.[0] ?? 0) + 1, (d.luck?.[1] ?? 0) + s];
      for (const skill of SKILLS) {
        d.base[skill] += clamp(s * 0.2, -0.1, 0.1);
        d.form[skill] = limitForm(d.form[skill] + clamp(s * 2, -0.8, 0.8));
      }
    }
    if (d.setback && chance(0.65)) {
      const lost = uniform(0.3, 1.2);
      d.form = mapValues(d.form, (f) => limitForm(f - lost));
      if (chance(0.35)) d.setback.weeks += 1;
    }
  }
  countStarts(st, starters);
}
