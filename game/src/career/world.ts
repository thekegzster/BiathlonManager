// The athletes and nations of one career, and what happens to them between two seasons: athletes
// age, retire and are replaced by juniors.
import type { Athlete, Gender, Nation } from "../core/types.ts";
import { athletes as real, nationSpots } from "../core/data.ts";
import { chance, normal } from "../core/rng.ts";
import { count, groupBy, interpolate, mapValues, mean, sortBy, sum, top } from "../core/util.ts";
import { seasonBudgets, support } from "./budget.ts";
import { newCalendar } from "./calendar.ts";
import { hasDecided } from "./farewell.ts";
import { openHosting } from "./hosting.ts";
import { MOOD_START, moodRetirement, newTeamLife } from "./mood.ts";
import { newPeaks } from "./peaks.ts";
import { newPlan } from "./season_plan.ts";
import { growAge, growthShare, lateBloom, lookAt, markUnseen, raisedPotential, withinReach } from "./potential.ts";
import { fillFields, worldCupTeam } from "../race/startlists.ts";
import { SUMMER_WEEKS, rebuildWeeks } from "./rebuild.ts";
import { ensureRoots, findGuest, findInvite } from "./recruits.ts";
import { rivalTeams, wantAthlete } from "./rival_teams.ts";
import { growProspects, leaveSport, nameProspects, shiftRatings } from "./scouting.ts";
import { rememberAlumni, staffSummer } from "./staff.ts";
import { forNews, openTeamDay, retirementChance, rivalTeamDay, talkedRound, yearsTalkedRound } from "./team_day.ts";
import { OVR_WEIGHTS } from "../core/ratings.ts";
import { ownNation } from "./squads.ts";
import { getDev, SHOOTING_YEARS } from "./training.ts";
import { type NationLine, nationsCup } from "./standings.ts";
import type { Career, Dev, Person, Prospect, Skill, Skills, Standings } from "./types.ts";

// A nation outside the World Cup earns one place, for men or women, if an athlete finishes this
// high in the IBU Cup overall. About the level where World Cup points are within reach. It keeps
// that single place with a finish in the World Cup overall, or by reaching the IBU Cup line again.
export const PROMOTION_PLACE = 40;
export const KEEP_PLACE = 100;
const WORLD_CUP_MIN_RATING = 70;
const LEADER_SPOTS = 6;

/** Best overall place of a nation, Infinity without points. */
export const bestOverall = (standings: Standings, series: string, { nat, gender }: Nation): number =>
  Math.min(Infinity, ...(standings[`${series}_${gender.toLowerCase()}`] ?? []).filter((s) => s.nation === nat && s.points > 0).map((s) => s.rank));

/** World Cup places follow the Nations Cup points of the season, of the men and of the women, but move by at most one a season; only the best nation
 * gets a sixth at once. Nations with one place or none have to earn it in the overall standings. */
export function updateNations(nations: Nation[], athletes: Person[], standings: Standings, cup: NationLine[]): Nation[] {
  const lines = new Map(cup.map((l) => [l.nation, l])), points = (n: Nation) => lines.get(n.nat)?.[n.gender === "M" ? "men" : "women"] ?? 0, leaders = new Set<Nation>();
  const teams = groupBy(athletes, (a) => a.nation + a.gender), team = (n: Nation) => teams.get(n.nat + n.gender) ?? [];
  const strength = new Map(nations.map((n) => [n, sum(top(team(n), 4, (a) => a.overall_rating).map((a) => a.overall_rating))])), earned = new Map<Nation, number>();
  for (const same of groupBy(nations, (n) => n.gender).values()) {
    const spots = same.map((n) => n.spots).sort((a, b) => b - a);
    const order = sortBy(same, (n) => -points(n), (n) => -strength.get(n)!);
    order.forEach((n, i) => earned.set(n, spots[i]));
    leaders.add(order[0]);
  }
  return secondPlaces(fillFields(nations.map((n) => {
    const spots = leaders.has(n) ? LEADER_SPOTS : Math.min(LEADER_SPOTS - 1, Math.max(n.spots - 1, Math.min(n.spots + 1, earned.get(n)!))), good = count(team(n), (a) => a.overall_rating >= WORLD_CUP_MIN_RATING);
    // A place that still has to be defended isn't one yet
    const had = n.trial ? 0 : n.wc_spots;
    const promoted = bestOverall(standings, "ibu_cup", n) <= PROMOTION_PLACE, placed = bestOverall(standings, "world_cup", n) <= KEEP_PLACE, kept = had === 1 && (placed || !!n.holds);
    // Those with two or more have one last season to defend it. A single place becomes two once there is a second athlete for it
    const wc_spots = had >= 2 ? placed ? spots : 1 : kept && good >= 2 ? 2 : promoted || kept ? 1 : 0;
    return { nat: n.nat, gender: n.gender, spots, wc_spots };
  }), athletes, points), team, points, (n) => lines.get(n.nat)?.points ?? 0);
}
/** Of the nations with a single place, the better half by points can send a second athlete. The weakest of those with five has one less for it; level on points, the one that is behind in the Nations Cup (`whole`). */
function secondPlaces(nations: Nation[], team: (n: Nation) => Person[], points: (n: Nation) => number, whole: (n: Nation) => number): Nation[] {
  const more = new Set([...groupBy(nations.filter((n) => n.wc_spots === 1), (n) => n.gender).values()].flatMap((ones) =>
    top(ones.filter((n) => worldCupTeam(team(n), 2).length === 2), Math.ceil(ones.length / 2), points)));
  const [less] = more.size ? sortBy(nations.filter((n) => n.wc_spots === LEADER_SPOTS - 1), points, whole) : [];
  const give = (n: Nation, wc_spots: number, spots: number): Nation => ({ ...n, wc_spots, spots });
  return nations.map((n) => more.has(n) ? give(n, 2, Math.max(2, n.spots)) : n === less ? give(n, n.wc_spots - 1, n.wc_spots - 1) : n);
}
/** The place in the overall that wins the player's men or women a World Cup place, or keeps their only one; null where it isn't about that. */
export function spotLine(st: Career, g: Gender, series: string): number | null {
  const n = ownNation(st, g), spots = n?.trial ? 0 : n?.wc_spots ?? 0;
  return series === "IBU Cup" ? spots === 0 ? PROMOTION_PLACE : null : series === "World Cup" && spots === 1 && !n!.holds ? KEEP_PLACE : null;
}
/** What the nations would get for the next season if this one ended now. */
export const placesNext = (st: Career): Nation[] => updateNations(st.world.nations, st.world.athletes, st.standings, nationsCup(st.history));

/** The best 60, and as many as there were real athletes. */
function levels(from: { gender: Gender; overall_rating: number }[], g: Gender): { top: number; all: number } {
  const own = top(from.filter((a) => a.gender === g), count(real, (a) => a.gender === g), (a) => a.overall_rating).map((a) => a.overall_rating);
  return { top: mean(own.slice(0, 60)), all: mean(own) };
}
/**
 * Overall ratings drift a little every season. This puts the best 60 and the average back where the
 * sport started, so 90 always means the same thing. `team`: those who count for the average (not
 * the prospects).
 */
function steadyLevel(team: Person[]): <T extends Person>(a: T) => T {
  const changes = Object.fromEntries((["M", "W"] as Gender[]).map((g) => {
    const now = levels(team, g), goal = levels(real, g), stretch = (goal.top - goal.all) / (now.top - now.all);
    const quick = (from: Athlete[]) => mean(from.filter((a) => a.gender === g).map((a) => a.shoot_speed_rating));
    return [g, { by: (rating: number) => (goal.all + (rating - now.all) * stretch - rating) / sum(Object.values(OVR_WEIGHTS)), quick: quick(real) - quick(team) }];
  }));
  return (a) => {
    const { by: change, quick } = changes[a.gender], by = change(a.overall_rating), out = shiftRatings(a, { ski: by, prone: by, stand: by }, quick);
    // What somebody can become stays the same, until they are too old to get there
    return { ...out, potential: withinReach(out) };
  };
}

/** Rating points from a summer of training, or lost to age. */
function summerPoints(a: Person, skill: Skill): number {
  const age = growAge(a), points = interpolate([18, 22, 26, 30, 34, 38], [1.5, 1, 0.2, -0.6, -1.4, -2.4], age - (skill === "ski" ? 0 : SHOOTING_YEARS));
  return (points > 0 ? points * growthShare(a, age) : points) + (skill === "ski" ? lateBloom(a) : 0);
}

/** Everything that happens between two seasons. The news for the off-season screen is stored in `offseason`. */
export function startNewSeason(st: Career, goalPay: number, challengePay: number): void {
  ensureRoots(st);
  const { nation } = st, before = st.world.athletes, devs = new Map(before.map((a) => [a.fullName, getDev(st, a.fullName)])), names = before.map((a) => a.fullName);

  // The season's changes become permanent, plus a summer of training and ageing
  let athletes = before.map((a) => {
    const d = devs.get(a.fullName)!, ready = { ...a, potential: raisedPotential(st, a, d) };
    return { ...shiftRatings(ready, mapValues(d.base, (b, s) => b + summerPoints(ready, s) + normal(0, 0.9)) as Skills, d.quick), age: a.age === null ? null : a.age + 1 };
  });

  // Who stops. The player can still talk their own athletes round on team day, except those who
  // said goodbye during the season.
  const { staying, farewell } = st.team_life, undecided: string[] = [], retired: Person[] = [];
  athletes = athletes.filter((a) => {
    const mine = a.nation === nation, name = a.fullName, stays = staying.includes(name);
    let p = retirementChance(a) * (mine ? moodRetirement(devs.get(name)!.mood ?? MOOD_START) : 1);
    if (stays) p *= Math.min(1, 0.3 * 2 ** yearsTalkedRound(st, name));
    const leaves = hasDecided(st, name) ?? chance(p), gone = farewell.includes(name) || (leaves && !mine);
    if (stays && !leaves) talkedRound(st, name);
    if (mine && leaves && !farewell.includes(name)) undecided.push(name);
    if (gone) retired.push(a);
    return !gone;
  });

  // Team day of the other nations: every one signs juniors and lets others go for them
  const old = st.world.nations, others = athletes.filter((a) => a.nation !== nation), teams = groupBy(others, (a) => `${a.nation}|${a.gender}`);
  const days = [...new Set(before.filter((a) => a.nation !== nation).map((a) => `${a.nation}|${a.gender}`))].map((key) => {
    const [n, g] = key.split("|") as [string, Gender];
    return rivalTeamDay(teams.get(key) ?? [], n, g, nationSpots(n, g, old), support(st, n, "juniors"));
  });
  const stayed = days.flatMap((d) => d.team), rivals = rivalTeams(st).map((r) => r.nation), guest = findGuest(st, others, stayed) ?? findInvite(st, stayed, rivals);
  let prospects = leaveSport(st.scouting);
  const signed = nameProspects(days.flatMap((d) => d.signed), new Set([...names, ...real.map((a) => a.fullName), ...prospects.map((p) => p.fullName)]));
  athletes = [...athletes.filter((a) => a.nation === nation), ...stayed, ...signed];

  // The player's prospects had their summer, too
  prospects = growProspects(prospects, 1.2).map((p) => ({ ...p, age: p.age! + 1 }));
  const steady = steadyLevel(athletes);
  athletes = athletes.map(steady);
  if (guest) guest.athlete = athletes.find((a) => a.fullName === guest.athlete.fullName) ?? steady(guest.athlete);
  st.scouting.prospects = prospects.map((p): Prospect => steady(p));

  // The team is known a little better every year, and the new ones not at all
  lookAt(st, athletes.filter((a) => a.nation === nation).map((a) => a.fullName), 2);
  const here = new Set(athletes.map((a) => a.fullName)), known = new Set([...here, ...st.scouting.prospects.map((p) => p.fullName), ...guest ? [guest.athlete.fullName] : []]);
  const only = <T>(from: Record<string, T>, names: Set<string>) => Object.fromEntries(Object.entries(from).filter(([n]) => names.has(n)));
  st.looks = only(st.looks, known);
  st.unseen = only(st.unseen, here);
  markUnseen(st, signed.map((a) => a.fullName));

  // Everyone is rested; a little of last season's form carries over
  st.devs = Object.fromEntries([...devs].filter(([n]) => here.has(n)).map(([n, d]): [string, Dev] => [n, {
    base: { ski: 0, prone: 0, stand: 0 }, form: mapValues(d.form, (f) => f * 0.3), energy: 100, setback: null, ...(d.trust === undefined ? {} : { trust: d.trust }), ...(d.mood === undefined ? {} : { mood: (d.mood + MOOD_START) / 2 }),
  }]));

  const nations = updateNations(old, athletes.filter((a) => !undecided.includes(a.fullName)), st.standings, nationsCup(st.history)), best = (xs: Person[]) => sortBy(xs, (a) => -a.overall_rating).map(forNews);
  st.world = { athletes, nations };
  const moves = nations.flatMap((n, i) => (n.wc_spots > 0) === (old[i].wc_spots > 0) ? [] : [{ nation: n.nat, gender: n.gender, up: n.wc_spots > 0 }]);
  st.offseason = {
    moves: sortBy(moves, (m) => m.nation === nation ? 0 : 1, (m) => m.up ? 0 : 1, (m) => m.nation), places: nations.flatMap((n, i) => n.nat === nation && n.wc_spots > 0 ? [{ gender: n.gender, was: old[i].wc_spots, now: n.wc_spots }] : []), retired: best(retired.filter((a) => a.nation === nation)),
    stars: best(retired.filter((a) => a.nation !== nation && a.overall_rating >= 85)), juniors: [], team: null, coaches: {}, coach_offer: null, coach_left: [], sponsors: [],
  };

  rememberAlumni(st, retired);
  seasonBudgets(st, goalPay, challengePay, old, nations);
  staffSummer(st);
  Object.assign(st, { skis: { today: null, past: [] }, previous_standings: st.standings, standings: {}, history: { races: [], results: {} }, goals: null, week_goals: [], objectives: {}, season_plan: newPlan(), plans: {}, trains: [], entries: {}, team_life: newTeamLife(), peaks: {} });
  openTeamDay(st, undecided);
  st.offseason.team!.guest = guest;
  wantAthlete(st, undecided);
  st.week = 0;
  st.season++;
  st.calendar = newCalendar(st.season, st.hosting?.next?.venue_id);
  openHosting(st);
  newPeaks(st);
  rebuildWeeks(st, SUMMER_WEEKS);
}
