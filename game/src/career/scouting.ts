// Scouting: the young biathletes of the player's country. Every region of the map has its own, and
// most weeks its own race. Only a few of them start each time, so there is more to see on a second
// visit. A scout sent there brings home the results and an idea of what somebody could become
// (potential.ts); nobody ever sees a prospect's ratings. After a season prospects can be signed
// (team_day.ts). Those who aren't race on until they stop.
import type { Gender } from "../core/types.ts";
import { athletes as real } from "../core/data.ts";
import { binomial, chance, exponential, normal, pickOne, pickSome, shuffle, uniform } from "../core/rng.ts";
import { quicker, SPEED_OVERALL } from "../core/ratings.ts";
import { clamp, count, groupBy, interpolate, mapValues, mean, range, round, sortBy, sum, sumBy, unique } from "../core/util.ts";
import regionsJson from "../../data/regions.json" with { type: "json" };
import type { Athlete } from "../core/types.ts";
import { FALLBACK_SHOT_SEC, FIRST_SHOT_SEC } from "../race/simulate.ts";
import { support } from "./budget.ts";
import { atLevel, skillLevel } from "./staff.ts";
import { runsJob, scoutWeek } from "./coach_jobs.ts";
import { seasonWeeks } from "./calendar.ts";
import { juniorName } from "./names.ts";
import { growAge, growthDrawn, growthLeft, growthShare, lookAt, TRYOUT_LOOKS } from "./potential.ts";
import { skierWaits, updateSkier } from "./recruits.ts";
import { GENDERS, isJunior, ownTeam, realSize } from "./squads.ts";
import { getDev, HIT_PER_POINT, OVR_WEIGHTS, SKILLS, SPEED_PER_POINT } from "./training.ts";
import { drawTraits } from "./traits.ts";
import { coolDown, setKeen, triedOut } from "./wooing.ts";
import type { Career, Coach, LocalRace, LocalResult, Person, Prospect, Scouting, Skills } from "./types.ts";

export interface Region {
  nation: string;
  region: string;
  /** 1-3: how many athletes come from there. */
  weight: number;
  x: number;
  y: number;
  width: number;
  height: number;
  path: string;
}
const REGIONS = regionsJson as Region[];
export const regionMap = (nation: string): Region[] => REGIONS.filter((r) => r.nation === nation);
export const hasRegions = (nation: string): boolean => REGIONS.some((r) => r.nation === nation);

const AGES = range(9, 17);
const AGE_SHARE = [17, 18, 18, 17, 14, 7, 4, 3, 2]; // of the prospects in a country
export const AGE_NEW = [60, 13, 8, 6, 5, 3, 2, 2, 1]; // of those who start each year
const AGE_STOPS = [0.05, 0.06, 0.08, 0.14, 0.4, 0.4, 0.4, 0.5, 1]; // who stop after a year at that age
const PROSPECT_SPREAD = 6, PEAK_SPREAD = 7;
const PEAK_USUAL = 84; // and few will be much better than this one day
const PROSPECT_BEST = 70; // hardly any prospect starts out better than this
export const NATIONAL_FINAL = "National Final";
export const TRYOUT_KM = 3;
const SCOUT_TRIPS = [1, 1, 2, 2, 3]; // a week, by level of the scouting department
const SCOUT_TRYOUTS = [3, 4, 5, 7, 9]; // a season
const TRYOUT_SHOWS = 0.75; // chance to see a trait there
const SLOWEST = { M: 19, W: 16.5 }; // km/h; a few of the real athletes they are made from only ever had one terrible race
const RACE_KM = { M: 7.5, W: 6 };
const IMPOSSIBLE_SEC = 25; // nobody shoots ten times that fast
const DAY_FORM = { local: 0.013, final: 0.028 }; // how much their skiing differs from race to race; nerves at the final
const FINAL_ABSENT = 0.13; // chance to miss the national final
const FINAL_WILDCARDS = 7; // the best in the country also start, whatever their region
const HARDER: Record<string, number> = { Calm: 0, Breezy: 0.04, Windy: 0.1 };

export const tripsFor = (scout?: Coach): number => round(atLevel(SCOUT_TRIPS, skillLevel(scout, "network")));
export const tryoutsFor = (scout?: Coach): number => round(atLevel(SCOUT_TRYOUTS, skillLevel(scout, "network"))) + (scout?.trait === "tester" ? 2 : 0);
export const scoutTrips = (st: Career): number => tripsFor(st.staff.juniors);
export const scoutTryouts = (st: Career): number => tryoutsFor(st.staff.juniors);

export const newScouting = (): Scouting => (
  { prospects: [], season: null, week: null, events: {}, trips: 0, tryouts: 0, races: [], tests: {}, starred: [], tips: [], skier: null, skier_season: null, notes: {}, keen: {} }
);

/**
 * Another scout, or none, in the preseason: other trips and tryouts. What was used can't be given
 * back any more, so that is false, unless there is no choice.
 */
export function changeScout(st: Career, scout: Coach | undefined, gone = false): boolean {
  const s = st.scouting;
  if (s.season !== st.season) return true;
  const trips = s.trips + scoutTrips(st) - tripsFor(scout), tryouts = s.tryouts + scoutTryouts(st) - tryoutsFor(scout);
  if (!gone && Math.min(trips, tryouts) < 0) return false;
  s.trips = Math.max(0, trips);
  s.tryouts = Math.max(0, tryouts);
  return true;
}

// ---- Prospects ---------------------------------------------------------------

/** Changes ratings and the speed and hit rates behind them, by rating points. `quick`: shooting speed. */
export function shiftRatings<T extends Person>(a: T, points: Skills, quick = 0): T {
  const limit = (x: number) => clamp(x, 1, 99), faster = limit(a.shoot_speed_rating + quick) - a.shoot_speed_rating, by = mapValues(points, (p, s) => limit(a[`${s}_rating`] + p) - a[`${s}_rating`]);
  return {
    ...a, ski_rating: a.ski_rating + by.ski, prone_rating: a.prone_rating + by.prone, stand_rating: a.stand_rating + by.stand,
    shoot_accuracy_rating: limit(a.shoot_accuracy_rating + (by.prone + by.stand) / 2),
    overall_rating: limit(a.overall_rating + sum(SKILLS.map((s) => OVR_WEIGHTS[s] * by[s])) + SPEED_OVERALL * faster),
    shoot_speed_rating: a.shoot_speed_rating + faster, prone_shots: quicker(a.prone_shots, faster), stand_shots: quicker(a.stand_shots, faster),
    skiSpeedKPH: a.skiSpeedKPH * (1 + by.ski * SPEED_PER_POINT),
    prone: clamp(a.prone + by.prone * HIT_PER_POINT, 0.2, 0.99), stand: clamp(a.stand + by.stand * HIT_PER_POINT, 0.2, 0.99),
  };
}

const levels = mapValues(Object.fromEntries(groupBy(real, (a) => `${a.nation}|${a.gender}`)), (own) => 0.48 * mean(own.map((a) => a.overall_rating)) + 15);
/** How good a nation's 19 year olds are on average, going by its real team of 2026. */
export const juniorLevel = (nation: string, g: Gender): number => levels[`${nation}|${g}`] ?? 35;
const byGender = { M: real.filter((a) => a.gender === "M"), W: real.filter((a) => a.gender === "W") };

/**
 * Prospects of one nation and gender, one for each age, without names yet. Built from real athletes
 * of about the right level, so their shooting rhythm is believable.
 */
export function makeProspects(nation: string, g: Gender, ages: number[], boost: number | number[] = 0): Person[] {
  return ages.map((age, i) => {
    // Some came to the sport late. They are behind now, and grow for longer
    const late = chance(age >= 21 ? 0.4 : 0.08) ? uniform(1, 4) : 0, young = age - late;
    const usual = juniorLevel(nation, g) + (Array.isArray(boost) ? boost[i] : boost) + interpolate([17, 19, 21, 25], [-6, 0, 4.5, 7], young);
    const drawn = usual + normal(0, PROSPECT_SPREAD), target = Math.max(18, drawn > PROSPECT_BEST ? PROSPECT_BEST + (drawn - PROSPECT_BEST) * 0.35 : drawn);
    // Being good early says only a little about how good someone will be
    const peak = target + growthDrawn(Math.max(1, 0.45 * (usual - target) + growthLeft(young) + normal(0, PEAK_SPREAD)));
    const potential = Math.min(98, Math.max(target + exponential(1 / 2), peak > PEAK_USUAL ? PEAK_USUAL + (peak - PEAK_USUAL) * 0.6 : peak));
    const born = pickOne(sortBy(byGender[g], (a) => Math.abs(a.overall_rating - target)).slice(0, 8));
    const points = { ski: normal(0, 3), prone: normal(0, 4), stand: normal(0, 4) };
    const off = (target - born.overall_rating - sum(SKILLS.map((s) => points[s] * OVR_WEIGHTS[s]))) / sum(Object.values(OVR_WEIGHTS));
    const person: Person = { ...born, fullName: "", nation, level: "Junior", age, late, potential, guess: normal() };
    return shiftRatings(person, mapValues(points, (p) => p + off));
  });
}

/** Gives them names: never one in `taken`, and if possible easy to tell apart from `team`. */
export function nameProspects<T extends Person>(prospects: T[], taken: Set<string>, team: string[] = []): T[] {
  team = [...team];
  return prospects.map((p) => {
    const fullName = juniorName(p.nation, p.gender, taken, team);
    taken.add(fullName);
    team.push(fullName);
    return { ...p, fullName };
  });
}

// How big the sport is in a country (0-1), going by its real athletes of 2026. The bigger, the
// more young people race there, and the more races there are.
const totals = [...groupBy(real, (a) => a.nation)].map(([nation, own]) => ({ nation, total: sumBy(own, (a) => a.overall_rating) }));
const sizes = new Map(totals.map((t) => [t.nation, count(totals, (x) => x.total < t.total) / (totals.length - 1)]));
export const nationSize = (nation: string): number => sizes.get(nation) ?? 0;
/** Men, and as many women, in a local race. */
const regionStarters = (nation: string): number => round(3 + 7 * nationSize(nation) ** 1.3);
const regionRaces = (nation: string, regions: number): number => clamp(round(regions * (0.2 + 0.5 * nationSize(nation))), 1, regions);
/** Prospects per region and gender, clearly more than start in a race. */
const regionCrowd = (nation: string, g: Gender, weight: number): number =>
  realSize(nation, g) === 0 ? 0 : Math.ceil(1.7 * regionStarters(nation)) + Math.max(0, round(weight) - 1);
export const sampleAges = (n: number, share = AGE_SHARE): number[] => range(n).map(() => pickOne(AGES, share));

/** Those who still race for their region next year. Being on the shortlist helps. */
export const leaveSport = (s: Scouting): Prospect[] =>
  s.prospects.filter((p) => !chance((AGE_STOPS[p.age! - AGES[0]] ?? 1) * (p.age! < AGES[8] && s.starred.includes(p.fullName) ? 0.3 : 1)));

/** Fills every region up to its usual number. `share`: AGE_NEW for the newcomers of a year. */
export function fillRegions(st: Career, share = AGE_SHARE): void {
  const now = st.scouting.prospects, boost = support(st, st.nation, "juniors"), map = regionMap(st.nation);
  const fresh = GENDERS.flatMap((g) => {
    const where = map.flatMap((r) => range(regionCrowd(st.nation, g, r.weight) - count(now, (p) => p.region === r.region && p.gender === g)).map(() => r));
    return makeProspects(st.nation, g, sampleAges(where.length, share), where.map((r) => boost + 2 * (r.weight - 2))).map((p, i): Prospect => ({ ...p, region: where[i].region }));
  });
  const everyone = [...st.world.athletes, ...real, ...now].map((a) => a.fullName), team = [...st.world.athletes.filter((a) => a.nation === st.nation), ...now].map((a) => a.fullName);
  st.scouting.prospects = [...now, ...nameProspects(fresh, new Set(everyone), team)];
  meetProspects(st);
}

/** Traits, and what they think of the team, for everyone new; the others are forgotten. */
export function meetProspects(st: Career): void {
  const s = st.scouting, here = new Set(s.prospects.map((p) => p.fullName)), only = <T>(from: Record<string, T>) => Object.fromEntries(Object.entries(from).filter(([n]) => here.has(n)));
  s.prospects = s.prospects.map((p) => ({ ...p, traits: p.traits ?? drawTraits(), skiSpeedKPH: Math.max(SLOWEST[p.gender], p.skiSpeedKPH) }));
  s.notes = only(s.notes ?? {});
  s.keen = only(s.keen ?? {});
  // Everybody gets a new year to think it over
  for (const k of Object.values(s.keen)) if (k.answer || k.promised) { delete k.answer; delete k.promised; }
  setKeen(st, s.prospects);
}

/** Rating points prospects gain, more for the young and for those with much left. */
export const growProspects = (prospects: Prospect[], points: number): Prospect[] => prospects.map((p) => {
  const age = growAge(p), gain = points * interpolate([18, 22, 26], [1.1, 0.8, 0.35], age) * growthShare(p, age), by = () => gain + normal(0, points / 2);
  return shiftRatings(p, { ski: by(), prone: by(), stand: by() });
});

// ---- Every week --------------------------------------------------------------

/** The scouts are ready, with new races around the country every week. Does nothing if the week was set up already. */
export function ensureScouting(st: Career): void {
  if (!hasRegions(st.nation)) return;
  const s = st.scouting;
  if (!s.prospects.length) fillRegions(st);
  if (st.offseason?.team || (s.season === st.season && s.week === st.week)) return;
  if (s.season !== st.season) {
    s.tryouts = scoutTryouts(st);
    s.races = s.races.filter((r) => r.season >= st.season - 1);
  }
  if (st.week > 0) {
    s.prospects = growProspects(s.prospects, 0.18);
    coolDown(st);
  }
  s.season = st.season;
  s.week = st.week;
  s.trips = scoutTrips(st);
  const regions = regionMap(st.nation).map((r) => r.region);
  s.events = Object.fromEntries(pickSome(regions, regionRaces(st.nation, regions.length)).map((r) => [r, pickOne(Object.keys(HARDER), [0.45, 0.35, 0.2])]));
  if (runsJob(st, "scouting")) scoutWeek(st);
  updateSkier(st);
}

/**
 * Something to do on the Scouting tab: trips are for this week, tryouts for the season, so those
 * only call for attention when it is nearly over.
 */
export function scoutingWaits(st: Career): boolean {
  const s = st.scouting;
  if (s.season === null || st.offseason?.team) return false;
  if (skierWaits(st)) return true;
  if (runsJob(st, "scouting")) return false;
  return (s.trips > 0 && Object.keys(s.events).some((r) => !raceSeen(s, r))) || (s.tryouts > 0 && st.week >= seasonWeeks(st) - 2);
}

// ---- Local races -------------------------------------------------------------

/** A sprint among prospects, men and women. No two courses are alike, so times only compare within a race. */
/** Seconds of shooting. Some athletes come without times of their own. */
const rangeSec = (p: Athlete): number => sum((["prone", "stand"] as const).flatMap((stance) => range(5).map((k) => p[`${stance}_shots_sd`][k] > 0 ? p[`${stance}_shots`][k] : k ? FALLBACK_SHOT_SEC : FIRST_SHOT_SEC)));
/** Places and gaps, for each gender. */
export function ranked(lines: Omit<LocalResult, "rank" | "starters" | "behind" | "ski_behind">[]): LocalResult[] {
  return GENDERS.flatMap((g) => {
    const own = sortBy(lines.filter((l) => l.gender === g), (l) => l.time), fastest = Math.min(...own.map((l) => l.ski));
    return own.map((l, i) => ({ ...l, rank: i + 1, starters: own.length, behind: l.time - own[0].time, ski_behind: l.ski - fastest }));
  });
}
/** Races from when those without times needed none for shooting. */
export function mendRaces(s: Scouting): void {
  const usual = 2 * (FIRST_SHOT_SEC + 4 * FALLBACK_SHOT_SEC);
  for (const race of s.races) {
    if (race.results.some((r) => r.range < IMPOSSIBLE_SEC)) race.results = ranked(race.results.map((r) => r.range < IMPOSSIBLE_SEC ? { ...r, range: r.range + usual, time: r.time + usual } : r));
  }
}
function localRace(prospects: Prospect[], wind: string, form = DAY_FORM.local): LocalResult[] {
  const course = Math.exp(normal(0, 0.03));
  return ranked(prospects.map((p) => {
    const ski = 3600 * RACE_KM[p.gender] / p.skiSpeedKPH * course * (1 + normal(0, form)), range = rangeSec(p) + normal(0, 4);
    const misses_p = binomial(5, Math.min(0.95, 1 - p.prone + HARDER[wind] / 2)), misses_s = binomial(5, Math.min(0.95, 1 - p.stand + HARDER[wind]));
    return { gender: p.gender, fullName: p.fullName, age: p.age!, region: p.region, time: ski + range + 24 * (misses_p + misses_s), ski, misses_p, misses_s, range };
  }));
}

/** Who starts in a region this week, by chance. Those who raced when a scout was there last are more likely to sit this one out, and those on the shortlist to start. */
export function raceStarters(st: Career, region: string): Prospect[] {
  const s = st.scouting, seen = new Set(s.races.findLast((r) => r.region === region)?.results.map((r) => r.fullName));
  return GENDERS.flatMap((g) => {
    const here = s.prospects.filter((p) => p.region === region && p.gender === g);
    return pickSome(here, regionStarters(st.nation), here.map((p) => s.starred.includes(p.fullName) ? 3 : seen.has(p.fullName) ? 0.3 : 1));
  });
}

export function watchRace(st: Career, region: string): void {
  const s = st.scouting, wind = s.events[region];
  if (!wind || s.trips < 1 || raceSeen(s, region)) return;
  s.trips--;
  const results = localRace(raceStarters(st, region), wind);
  s.races.push({ season: s.season!, week: s.week, region, wind, results });
  lookAt(st, results.map((r) => r.fullName));
}
/** This week's race of a region, if a scout was there. */
export const raceSeen = (s: Scouting, region: string): LocalRace | undefined => s.races.find((r) => r.region === region && r.season === s.season && r.week === s.week);

/**
 * After the season two from every region and the next best in the country meet, and everyone can see
 * that. Most of the best are there, but a few can't come.
 */
export function nationalFinal(st: Career): void {
  const s = st.scouting;
  if (!s.prospects.length) return;
  const lately = s.prospects.map((p) => ({ p, now: p.overall_rating + normal(0, 3) }));
  const invited = GENDERS.flatMap((g) => {
    const all = sortBy(lately.filter((x) => x.p.gender === g), (x) => -x.now), home = [...groupBy(all, (x) => x.p.region).values()].flatMap((x) => x.slice(0, 2));
    const asked = shuffle(unique([...home, ...all.slice(0, FINAL_WILDCARDS)])), there = asked.map(() => chance(1 - FINAL_ABSENT));
    return asked.filter((_, i) => there[i] || i < 3).map((x) => x.p);
  });
  s.races.push({ season: s.season ?? st.season, week: null, region: NATIONAL_FINAL, wind: "Calm", results: localRace(invited, "Calm", DAY_FORM.final) });
  lookAt(st, invited.map((p) => p.fullName));
}

export type SeenResult = LocalResult & { race: string; season: number; week: number | null; wind: string };
/** Everything seen of the prospects still around, latest first. */
export function seenResults(s: Scouting): SeenResult[] {
  const here = new Set(s.prospects.map((p) => p.fullName));
  return [...s.races].reverse().flatMap((r) => r.results.filter((x) => here.has(x.fullName)).map((x) => ({ ...x, race: r.region, season: r.season, week: r.week, wind: r.wind })));
}

// ---- Tryouts -----------------------------------------------------------------

/**
 * A day with the team: 3 km on skis and ten shots each lying and standing, with up to four of the
 * player's athletes on the same course to compare with.
 */
export function holdTryout(st: Career, name: string): void {
  const s = st.scouting, skier = s.skier?.athlete.fullName === name ? s.skier : null, a = skier?.athlete ?? s.prospects.find((p) => p.fullName === name);
  if (!a || s.tryouts < 1) return;
  if (skier) skier.tried = true;
  const mates = sortBy(ownTeam(st).filter((m) => m.gender === a.gender && !m.out), (m) => isJunior(m) ? 0 : 1, (m) => m.overall_rating).slice(0, 4)
    // Not the ratings of today but the speed behind them
    .map((m) => ({ ...m, skiSpeedKPH: m.skiSpeedKPH * (1 + getDev(st, m.fullName).base.ski * SPEED_PER_POINT) }));
  const day = Math.exp(normal(0, 0.02));
  const result = [...mates, a].map((x) => ({
    fullName: x.fullName, mine: x !== a, ski: 3600 * TRYOUT_KM / x.skiSpeedKPH * day * (1 + normal(0, 0.007)), prone: binomial(10, x.prone), stand: binomial(10, x.stand),
  }));
  s.tryouts--;
  (s.tests[name] ??= []).push({ season: st.season, result: sortBy(result, (r) => r.ski) });
  lookAt(st, [name], TRYOUT_LOOKS);
  if (skier) return;
  triedOut(st, name);
  // A day with somebody shows more than ten races
  const known = s.notes[name] ??= { traits: [] };
  known.traits = unique([...known.traits, ...(a.traits ?? []).filter(() => chance(TRYOUT_SHOWS))]);
}
