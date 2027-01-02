// Running career races: who can start, the startlist, and storing the result.
import { terrainOf } from "../race/terrain.ts";
import { noteSkis } from "./wax.ts";
import type { Athlete, Gender, Starter } from "../core/types.ts";
import type { RaceType } from "../core/types.ts";
import { nationSpots } from "../core/data.ts";
import { groupBy, hash, mean, round, sortBy, sum, without } from "../core/util.ts";
import { fieldCap, isMassStart, isTeamRace, relayLegs } from "../race/formats.ts";
import { computeResults, type Result, type SoloResult, sprintTop60, type TeamResult } from "../race/results.ts";
import { type Race, runRace, type SeedLine } from "../race/simulate.ts";
import {
  buildField, buildRelayStartlist, IBU_SPOTS, massStartField, type PastResults, pursuitRoster, seasonWorth, seedStartlist, selectionScore, setRelayTeam, worldCupAthletes, worldCupTeam,
} from "../race/startlists.ts";
import { applyVenue } from "../race/venues.ts";
import { settleGroups, useStartGroups } from "../race/weather.ts";
import { CHAMPS, ensureWeather, JUNIOR, juniorWeek, juniorWorldsWeek, nextPendingRace, pendingRaces, raceInfo, raceKey, raceWeather, seasonWeeks, SERIES } from "./calendar.ts";
import { coachGroups, runsJob } from "./coach_jobs.ts";
import { experienceOf, stakesOf } from "./experience.ts";
import { seasonLines } from "./history.ts";
import { HOST_PLACES, isHost } from "./hosting.ts";
import { raceComebacks } from "./comebacks.ts";
import { awayNow, raceMoods, relayPromise } from "./mood.ts";
import { settleObjectives } from "./objectives.ts";
import { isUnseen, unknownLast } from "./potential.ts";
import { raceRivals, type Wish } from "./rivals.ts";
import { noteRecords, recordBook } from "./records.ts";
import { CHAMPS_SPOTS, champsSpots, GENDERS, isJunior, JUNIOR_SPOTS, juniorTeams, ownAthletes, ownSpots, ownTeam, skipsForChamps, squadFor, squadNames, squadOf, trialOf } from "./squads.ts";
import { addToStandings, eventPoints, raceMedals, soloOf, standingsKey, teamsOf } from "./standings.ts";
import { energyOf } from "./blocks.ts";
import { focusOf } from "./season_plan.ts";
import { champsAllowed, champsTeam } from "./champs_team.ts";
import { addEnergy, availableAthletes, currentAthletes, getDev, getPlan, raceEffects, raceField, RACE_ENERGY, tiredness } from "./training.ts";
import type { Career, Current, Dev, Entry, Plan, RaceInfo, SeasonLine, Squads, Standing } from "./types.ts";

export interface Pool {
  athletes: Current[];
  cap: number;
  default: string[];
}
export interface Pools {
  pools: Partial<Record<Gender, Pool>>;
  seed: SeedLine[] | null;
}
const sprintOf = (st: Career, info: RaceInfo) => st.history.results[raceKey(info, "SP")] as SoloResult[] | undefined;
const bestFirst = <T extends Athlete>(from: T[]) => sortBy(from, (a) => -a.overall_rating, (a) => a.fullName);
export const teamSize = (info: RaceInfo): number => sum(relayLegs(info.race_type).map(([, n]) => n));

/** World Cup single mixed relays are also for countries with World Cup places for only one gender; the other one comes from the IBU Cup. */
const halfTeams = (info: RaceInfo): boolean => info.series === "World Cup" && info.race_type === "SMX";
export const sendsSecond = (st: Career, info: RaceInfo, g: Gender): boolean => halfTeams(info) && !isHost(st, info) && ownSpots(st, g) === 0 && GENDERS.some((x) => ownSpots(st, x) > 0);
/** Who can't be in this relay any more: nobody is in one of both series in the same week. */
function relayedElsewhere(st: Career, info: RaceInfo): Set<string> {
  if (!halfTeams(info) && !(info.series === "IBU Cup" && isTeamRace(info.race_type))) return new Set();
  return new Set(st.history.races.filter((r) => r.week === st.week && r.series !== info.series && (r.series === "IBU Cup" || halfTeams(r))).flatMap((r) => teamsOf(st.history.results[r.key] ?? []).flatMap((t) => t.legs.map((l) => l.fullName))));
}
/** Only the squads of a series race in it. If they are too few for a relay, the others help out, those of the best squad first. */
function entitled(squads: Squads, from: Current[], squad: string[], need: number): Current[] {
  let out = from.filter((a) => squad.includes(a.fullName));
  for (const key of ["wc", "ibu", "junior", "practice"] as const) if (out.length < need) out = from.filter((a) => out.includes(a) || squads[key].includes(a.fullName));
  return out;
}
/**
 * Who the player can pick for a race, with one pool per gender. Null if a pursuit's sprint hasn't
 * been run. `open`: treat a mass start as if everyone could enter it. `team`: the player's
 * athletes today.
 */
export function careerPools(st: Career, info: RaceInfo, open = false, team = ownTeam(st)): Pools | null {
  let seed: SeedLine[] | null = null;
  if (info.race_type === "PU") {
    const sprint = sprintOf(st, info);
    if (!sprint) return null;
    seed = sprintTop60(sprint);
  }
  const relay = isTeamRace(info.race_type), legs = relay ? relayLegs(info.race_type, info.gender === "X" ? "M" : info.gender) : null;
  const genders = info.gender === "X" ? legs!.map(([g]) => g) : [info.gender], resting = info.series === CHAMPS && champsTeam(st) ? [] : squadOf(st, "practice"), gone = [...awayNow(st), ...relay ? relayedElsewhere(st, info) : []], series = squadFor(info.series);
  const qualified = isMassStart(info.race_type) && !open ? new Set(massStartQualifiers(st, info).map((a) => a.fullName)) : null, best = bestFirst(team);

  const pools: Pools["pools"] = {};
  for (const g of genders) {
    const key = sendsSecond(st, info, g) ? "ibu" : series;
    let athletes = best.filter((a) => a.gender === g && !a.out && !gone.includes(a.fullName) && (info.series !== JUNIOR || isJunior(a)));
    const named = info.series === CHAMPS ? champsAllowed(st, g, athletes) : null;
    if (named) athletes = athletes.filter((a) => named.has(a.fullName));
    const holder = info.series === "World Cup" && !isHost(st, info) && trialOf(st, g);
    if (holder) athletes = athletes.filter((a) => a.fullName === holder);
    if (seed) {
      athletes = athletes.filter((a) => seed!.some((s) => s.fullName === a.fullName));
      pools[g] = { athletes, cap: athletes.length, default: without(athletes.map((a) => a.fullName), ...resting) };
      continue;
    }
    const second = relay && info.series === "IBU Cup", young = st.squads[g].junior;
    if (second && juniorWorldsWeek(st)) athletes = athletes.filter((a) => !young.includes(a.fullName));
    // Everyone who isn't in the practice squad can be picked for the championships, best first
    const need = legs?.find(([x]) => x === g)![1] ?? 0, host = isHost(st, info), squad = host ? [...st.squads[g].wc, ...st.squads[g].ibu] : key ? st.squads[g][key] : without(athletes.map((a) => a.fullName), ...resting);
    if (key) athletes = entitled(st.squads[g], athletes, [...squad, ...second ? young : []], need);
    const names = athletes.map((a) => a.fullName);
    // Places in a mass start belong to athletes, not nations
    if (qualified) {
      athletes = athletes.filter((a) => qualified.has(a.fullName));
      pools[g] = { athletes, cap: athletes.length, default: athletes.map((a) => a.fullName).filter((n) => squad.includes(n)) };
      continue;
    }
    let spots = !key ? champsSpots(ownSpots(st, g)) : key === "wc" ? ownSpots(st, g) : key === "junior" ? JUNIOR_SPOTS : IBU_SPOTS;
    // The host is never alone at the start
    if (host) spots = Math.max(spots, HOST_PLACES);
    // A single World Cup place is for one athlete, not a relay team
    if (key === "wc" && relay && spots === 1 && !halfTeams(info)) spots = 0;
    let cap = spots === 0 ? 0 : relay ? need : spots;
    // A relay needs a full team; otherwise enter as many as are available
    if (relay && athletes.length < cap) cap = 0;
    pools[g] = { athletes, cap: Math.min(cap, athletes.length), default: relay ? [] : squad.filter((n) => names.includes(n)).slice(0, cap) };
  }
  // A relay team is all or nothing
  if (relay && Object.values(pools).some((p) => p.cap === 0)) for (const p of Object.values(pools)) p.cap = 0;
  return { pools, seed };
}

/** Everyone who already raced in the other series this week. */
export const busyAthletes = (st: Career, info: RaceInfo): string[] => racedThisWeek(st, info, (series) => series !== info.series);
const racedThisWeek = (st: Career, info: RaceInfo, where: (series: string) => boolean): string[] =>
  st.history.races.filter((r) => r.week === st.week && where(r.series) && r.gender === info.gender).flatMap((r) => soloOf(st.history.results[r.key]).map((x) => x.fullName));

/**
 * The team when the player lets the week run by itself: the best of the squad for this series,
 * topped up with others if a relay needs them. Tired and ill athletes count for less and the
 * practice squad never races. Form is left out on purpose: the choice can then be predicted,
 * which is what makes projectedEnergy() right.
 */
export function autoPicks(st: Career, info: RaceInfo, pools: Pools["pools"]): Current[] {
  const busy = new Set(busyAthletes(st, info)), named = info.series === CHAMPS && !!champsTeam(st), relay = isTeamRace(info.race_type), key = squadFor(info.series), second = relay && info.series === "IBU Cup";
  // Juniors can help out in a relay and still race with the others of their age
  const here = new Set(second ? st.history.races.filter((r) => r.week === st.week && r.series === "World Cup").flatMap((r) => soloOf(st.history.results[r.key]).map((x) => x.fullName)) : busy);
  const spared = relay ? relayPromise(st, info, "no_relay") : undefined, anchor = relay ? relayPromise(st, info, "anchor") : undefined;
  return (Object.entries(pools) as [Gender, Pool][]).flatMap(([g, pool]) => {
    const inSquad = (a: Current) => key === null || st.squads[g][key].includes(a.fullName) || (isHost(st, info) && st.squads[g].ibu.includes(a.fullName));
    const entry = pool.athletes.filter((a) => (named || !st.squads[g].practice.includes(a.fullName)) && (info.race_type === "PU" || (!here.has(a.fullName) && (relay || inSquad(a)))));
    const shape = (a: Current) => round(a.overall_rating) - 8 * tiredness(a.energy) - 1.5 * (a.setback?.cost ?? 0), is = (yes: boolean) => yes ? 0 : 1;
    const team = sortBy(entry, (a) => is(a.fullName !== spared), (a) => is(a.fullName === anchor), (a) => is(inSquad(a)), (a) => is(!second || st.squads[g].junior.includes(a.fullName)), (a) => -shape(a), (a) => a.fullName).slice(0, pool.cap);
    return sortBy(team, (a) => a.fullName === anchor ? 1 : 0);
  });
}

// ---- Looking ahead -----------------------------------------------------------

/**
 * Energy of the player's athletes after the races left this week, this week's training and all of
 * next week's races. It plays the weeks through on a copy, without running any race.
 */
export function projectedEnergy(st: Career, plan: (name: string) => Plan = (n) => getPlan(st, n)): Record<string, number> {
  const mine = squadNames(st), own = ownAthletes(st);
  const devs: Record<string, Dev> = Object.fromEntries([...new Set([...mine, ...own.map((a) => a.fullName)])].map((n) => [n, structuredClone(getDev(st, n))]));
  const copy: Career = { ...st, world: { ...st.world, athletes: own }, devs, history: { races: [...st.history.races], results: { ...st.history.results } } };
  raceThrough(copy);
  if (copy.week < seasonWeeks(copy)) {
    for (const n of mine) {
      const d = devs[n];
      addEnergy(copy, n, energyOf(plan(n), focusOf(st, n)));
      if (d.setback && --d.setback.weeks <= 0) d.setback = null;
    }
    copy.week++;
    raceThrough(copy);
  }
  return Object.fromEntries(mine.map((n) => [n, devs[n].energy]));
}
/** Takes the energy of every race left this week from the athletes expected to start. */
function raceThrough(st: Career): void {
  for (const row of SERIES.flatMap((s) => pendingRaces(st, s, st.week))) {
    const info = raceInfo(row), race = careerPools(st, info, true);
    if (!race) continue;
    const picks = autoPicks(st, info, race.pools), relay = isTeamRace(info.race_type);
    if (relay && picks.length < teamSize(info)) continue;
    if (halfTeams(info)) noteRelay(st, info, picks);
    for (const n of [...picks.map((a) => a.fullName), ...(info.race_type === "PU" ? missedPursuit(st, info) : [])]) addEnergy(st, n, RACE_ENERGY);
    if (relay) continue;
    // Later races look at who started. That everyone makes the pursuit and the mass start is fine
    // here: missing them costs the same energy.
    const key = raceKey(info);
    st.history.results[key] = picks.map((a, i): SoloResult => (
      { rank: i + 1, fullName: a.fullName, nation: a.nation, shooting: "", total_misses: 0, gap: "", race_seconds: 0, ski_seconds: 0 }
    ));
    st.history.races.push({ ...info, week: st.week, key });
  }
}

/** Looking ahead: whoever is in this one isn't in the others. */
function noteRelay(st: Career, info: RaceInfo, picks: Current[]): void {
  const key = raceKey(info);
  st.history.results[key] = [{ rank: 1, nation: st.nation, shooting: "", penalty_loops: 0, extra_rounds: 0, gap: "", finish_time_abs: null, legs: picks.map((a) => ({ fullName: a.fullName }) as TeamResult["legs"][number]) }];
  st.history.races.push({ ...info, week: st.week, key });
}
/** Athletes who raced the sprint but didn't make its pursuit. They train that day instead, which costs them as much energy as the race. */
const missedPursuit = (st: Career, info: RaceInfo): string[] => without((sprintOf(st, info) ?? []).filter((r) => r.rank > 60).map((r) => r.fullName), ...squadOf(st, "practice"));
/** The same for a mass start: who would have started if everyone could. */
function missedMassStart(st: Career, info: RaceInfo): string[] {
  const open = autoPicks(st, info, careerPools(st, info, true)!.pools);
  return without(open.map((a) => a.fullName), ...massStartQualifiers(st, info).map((a) => a.fullName));
}

// ---- Fields ------------------------------------------------------------------

/**
 * The field of a mass start, best first: the top of the overall standings, then the best of this
 * week's event. The same rules for every nation, the player's too. `athletes`: everyone who could
 * start.
 */
export function massStartQualifiers(st: Career, info: RaceInfo, athletes = availableAthletes(st)): Current[] {
  const key = standingsKey(info), overall = (st.standings[key]?.length ? st.standings[key] : st.previous_standings[key] ?? []).filter((s) => s.points > 0);
  const points = eventPoints(st, info), busy = new Set(busyAthletes(st, info)), place = new Map(overall.map((s) => [s.fullName, s.rank]));
  // Without points or a race this week, only athletes from the right series can fill up the field
  const able = athletes.filter((a) => a.gender === info.gender && !busy.has(a.fullName) &&
    (place.has(a.fullName) || points?.has(a.fullName) || info.series === "IBU Cup" || nationSpots(a.nation, a.gender, st.world.nations) > 0));
  const ranked = sortBy(able, (a) => place.get(a.fullName), (a) => points?.has(a.fullName) ? 0 : 1, (a) => -a.overall_rating);
  return massStartField(ranked, fieldCap(info.race_type), ranked.map((a) => points?.get(a.fullName) ?? 0), info.series === CHAMPS ? CHAMPS_SPOTS : Infinity);
}

/** This season's races so far, for choosing teams. */
const pastResults = (st: Career): PastResults => sortBy(st.history.races, (r) => r.week, (r) => r.round).map((r) => soloOf(st.history.results[r.key])).filter((r) => r.length);
const bothTables = (standings: Record<string, Standing[]>, g: Gender) => [...standings[`world_cup_${g.toLowerCase()}`] ?? [], ...standings[`ibu_cup_${g.toLowerCase()}`] ?? []];

const SETTLED = 5; // rounds until only this season counts
/** What everybody's results are worth when the teams are chosen: last season's, and more and more this season's. */
function worthOf(st: Career, g: Gender): (name: string) => number {
  const places = (table: string) => new Map((st.standings[`${table}_${g.toLowerCase()}`] ?? []).filter((s) => s.points > 0).map((s) => [s.fullName, s.rank])), wc = places("world_cup"), ibu = places("ibu_cup");
  const share = Math.min(1, new Set(st.history.races.filter((r) => r.series === "World Cup" && r.gender === g).map((r) => r.round)).size / SETTLED);
  const [last, earlier] = [1, 2].map((n) => share < 1 ? seasonLines(st, st.season - n) : new Map<string, SeasonLine>());
  return (name) => {
    // Whoever missed a winter is judged by the one before
    const line = last.get(name) ?? earlier.get(name), past = seasonWorth(line?.wc_place, line?.ibu_place) * (last.has(name) || !line ? 1 : 0.9);
    return (1 - share) * past + share * seasonWorth(wc.get(name), ibu.get(name));
  };
}
/** Somebody is a little ahead of the others in the eyes of their coaches for a week. */
const luckOf = (st: Career) => (name: string): number => 0.05 * (hash(`${name} ${st.season} ${st.week}`) - 0.5);

export type CountryAthlete = Current & { squad: "wc" | "ibu"; place: number | null };
/**
 * The World Cup and IBU Cup teams of a country. For rivals: who started there this week, then
 * those with the best claim to the places left. The ill and injured who would be in it come on top.
 */
export function countryTeams(st: Career, nation: string): CountryAthlete[] {
  const team = currentAthletes(st, st.world.athletes.filter((a) => a.nation === nation)), standings = st.standings.world_cup_m || st.standings.world_cup_w ? st.standings : st.previous_standings;
  const started = (series: string) => st.history.races.filter((r) => r.week === st.week && r.series === series).flatMap((r) => soloOf(st.history.results[r.key]).map((x) => x.fullName));
  const races = pastResults(st), luck = luckOf(st);
  const rows = GENDERS.flatMap((g) => {
    const worth = worthOf(st, g);
    const pool = team.filter((a) => a.gender === g), own = st.world.nations.find((n) => n.nat === nation && n.gender === g);
    // Best claims first, up to the number of places among the healthy
    const choose = (series: string, n: number, taken: string[]) => {
      const free = pool.filter((a) => !taken.includes(a.fullName)), scores = selectionScore(free, bothTables(standings, g), races, series === "IBU Cup", worth), there = started(series);
      const order = sortBy(free.map((a, i) => ({ a, score: scores[i] })), (x) => series === "World Cup" && x.a.fullName === own?.holder ? 0 : 1, (x) => there.includes(x.a.fullName) ? 0 : 1, (x) => -x.score - luck(x.a.fullName)).map((x) => x.a), ready = new Set(series === "World Cup" ? worldCupTeam(order, Infinity, own?.holder) : order), out: string[] = [];
      let healthy = 0;
      for (const a of order) {
        if (healthy >= n) break;
        if (!ready.has(a) && !there.includes(a.fullName)) continue;
        out.push(a.fullName);
        if (!a.out) healthy++;
      }
      return out;
    };
    let { wc, ibu } = st.squads[g];
    if (nation !== st.nation) {
      wc = choose("World Cup", own?.wc_spots ?? 0, started("IBU Cup"));
      ibu = choose("IBU Cup", Math.min(IBU_SPOTS, own?.spots ?? 0), [...wc, ...started("World Cup")]);
    }
    return ([["wc", wc], ["ibu", ibu]] as const).flatMap(([squad, names]) => {
      const table = standings[`${squad === "wc" ? "world_cup" : "ibu_cup"}_${g.toLowerCase()}`] ?? [];
      return pool.filter((a) => names.includes(a.fullName)).map((a) => ({ ...a, squad, place: table.find((s) => s.fullName === a.fullName)?.rank ?? null }));
    });
  });
  return unknownLast(st, rows);
}

/** For an IBU Cup relay: countries leave their World Cup team at home. If they are short, juniors come along, unless it is the week of their championships. */
function secondTeams(st: Career, from: Current[], info: RaceInfo): Current[] {
  const legs = relayLegs(info.race_type as RaceType, info.gender === "X" ? "M" : info.gender as Gender);
  const worlds = juniorWorldsWeek(st), away = new Set(worlds ? legs.flatMap(([g]) => juniorTeams(st, from, g)) : []);
  return [...groupBy(from, (a) => a.nation)].flatMap(([nation, team]) => {
    if (nation === st.nation) return team;
    const squads = countryTeams(st, nation), [first, second] = (["wc", "ibu"] as const).map((s) => new Set(squads.filter((a) => a.squad === s).map((a) => a.fullName)));
    return legs.flatMap(([g, n]) => {
      const turn = (a: Current) => first.has(a.fullName) ? 2 : isJunior(a) && !second.has(a.fullName) ? 1 : 0;
      return sortBy(team.filter((a) => a.gender === g && !(worlds && (turn(a) === 1 || away.has(a.fullName)))), turn, (a) => turn(a) === 2 ? a.overall_rating : -a.overall_rating).filter((a, i) => i < n || turn(a) === 0);
    });
  });
}
/** The startlist that is out already, as long as everybody of the player's on it can race. */
export function listOut(st: Career, info: RaceInfo): Entry["list"] {
  const entry = st.entries?.[raceKey(info)], pools = entry?.list && careerPools(st, info)?.pools;
  return pools && Object.entries(entry!.picks).every(([g, names]) => names.every((n) => pools[g as Gender]?.athletes.some((a) => a.fullName === n))) ? entry!.list : undefined;
}
/** Relay teams in the order of their bibs: by this season's relay standings, and by strength before the first relay. Nobody talks about juniors they haven't seen race. */
export function teamsInOrder(st: Career, info: RaceInfo, starters: readonly { fullName: string; nation: string }[], ratings = new Map([...availableAthletes(st), ...ownTeam(st)].map((a) => [a.fullName, a.overall_rating]))): { nation: string; rating: number | null }[] {
  const teams = [...groupBy(starters, (s) => s.nation)].map(([nation, team]) => {
    const known = team.flatMap((a) => isUnseen(st, a.fullName) ? [] : ratings.get(a.fullName) ?? []);
    return { nation, rating: known.length ? mean(known) : null };
  });
  const place = new Map((st.standings[standingsKey(info)] ?? []).map((s) => [s.nation, s.rank]));
  return sortBy(teams, (t) => place.get(t.nation) ?? Infinity, (t) => -(t.rating ?? 0), (t) => t.nation);
}
/** The relay teams of the others with their bibs. Once the player has looked at the race they stay as they are. */
export function relayTeams(st: Career, info: RaceInfo, athletes = availableAthletes(st)): Starter[] {
  const seen = st.entries?.[raceKey(info)]?.teams;
  if (seen) return structuredClone(seen);
  const { nations } = st.world, standings = (info.round !== 1 ? st.standings : st.previous_standings)[standingsKey(info)] ?? [];
  if (info.series === "World Cup") { const skip = skipsForChamps(st, athletes); athletes = athletes.filter((a) => !skip.has(a.fullName)); }
  const gone = relayedElsewhere(st, info), some = new Set(nations.filter((n) => n.wc_spots > 0).map((n) => n.nat));
  athletes = athletes.filter((a) => !gone.has(a.fullName));
  return buildRelayStartlist(info.series === "IBU Cup" ? secondTeams(st, athletes, info) : halfTeams(info) ? athletes.filter((a) => some.has(a.nation)) : worldCupAthletes(athletes, nations.filter((n) => n.wc_spots > 1)), info.race_type as RaceType, info.gender as Gender, standings);
}
type Pick = { fullName: string; nation: string; gender: Gender };
/** Startlist for a career race: the one that is out, or the player's picks plus the other nations' teams. `groups`: when the picks start. */
export function careerStartlist(st: Career, info: RaceInfo, picks: Pick[], seed: SeedLine[] | null = null, groups = settleGroups(picks.map((p) => p.fullName))): Starter[] {
  const out = listOut(st, info);
  if (out) return structuredClone(out.roster);
  const { nation } = st, type = info.race_type as RaceType, g = info.gender as Gender, { nations } = st.world, chosen = new Set(picks.map((p) => p.fullName));
  if (isTeamRace(type)) {
    const roster = relayTeams(st, info);
    const all = picks.length === teamSize(info) ? setRelayTeam(roster, nation, picks) : roster.filter((s) => s.nation !== nation), bib = new Map(teamsInOrder(st, info, all).map((t, i) => [t.nation, i + 1]));
    return sortBy(all.map((s) => ({ ...s, team_order: bib.get(s.nation)! })), (s) => s.team_order, (s) => s.leg).map((s, i) => ({ ...s, order: i + 1 }));
  }
  let athletes = availableAthletes(st);
  if (info.series === "World Cup" && type !== "PU") {
    const skip = skipsForChamps(st, athletes);
    athletes = athletes.filter((a) => !skip.has(a.fullName));
  }
  // In round 1 last season's standings still count
  const all = info.round !== 1 ? st.standings : st.previous_standings, standings = all[standingsKey(info)] ?? [];

  if (type === "PU") {
    const fit = new Set(athletes.map((a) => a.fullName));
    return pursuitRoster(seed!, st.world.athletes).filter((s) => fit.has(s.fullName) && (s.nation !== nation || chosen.has(s.fullName)));
  }
  if (isMassStart(type)) {
    return massStartQualifiers(st, info, athletes.filter((a) => a.nation !== nation || chosen.has(a.fullName)))
      .map(({ fullName, nation, gender }, i) => ({ fullName, nation, gender, order: i + 1 }));
  }
  const inGroups = (roster: Starter[]) => useStartGroups(roster, groups, raceWeather(st, info), nation), busy = busyAthletes(st, info);
  if (info.series === JUNIOR) {
    const team = new Set(without(juniorTeams(st, athletes, g), ...busy));
    return inGroups(seedStartlist([...athletes.filter((a) => team.has(a.fullName)), ...picks], type, { athletes: st.world.athletes }));
  }
  const isIbu = info.series === "IBU Cup";
  if (isIbu && juniorWeek(st)) {
    const away = new Set(juniorTeams(st, athletes, g));
    athletes = athletes.filter((a) => !away.has(a.fullName));
  }
  const field = buildField(athletes, nations, g, {
    standings: bothTables(all, g), races: pastResults(st), cap: info.series === "World Cup" ? Infinity : isIbu ? IBU_SPOTS : CHAMPS_SPOTS,
    isIbu, anybody: info.series === CHAMPS, playerNation: nation, playerWorldCup: st.squads[g].wc, busy, started: racedThisWeek(st, info, (series) => series === info.series), worth: worthOf(st, g), luck: luckOf(st),
  }).filter((p) => p.nation !== nation);
  return inGroups(seedStartlist([...field, ...picks], type, { standings, athletes: st.world.athletes }));
}

// ---- Racing ------------------------------------------------------------------

/** Simulates a race in one go. `coached`: the player will give orders. */
export function simulateCareerRace(st: Career, info: RaceInfo, picks: Pick[], seed: SeedLine[] | null = null, groups?: Map<string, number>, coached = ""): { race: Race; results: Result[] } {
  ensureWeather(st, info);
  const roster = careerStartlist(st, info, picks, seed, groups);
  const race = runRace(applyVenue(raceField(st, info), info.venue_id), info.race_type as RaceType, roster, { seed, weather: raceWeather(st, info), coached, course: terrainOf(info.venue_id), stakes: stakesOf(info), experience: experienceOf(st) });
  return { race, results: computeResults(race, info.race_type, !!seed) };
}

/** Stores a finished race: standings, calendar progress, history, and its effect on the athletes who started. */
export function recordRace(st: Career, results: Result[], info: RaceInfo, starters: string[], wishes: ReadonlyMap<string, Wish> = new Map()): void {
  const book = info.series === "World Cup" || info.series === CHAMPS ? recordBook(st) : null;
  const missed = info.race_type === "PU" ? missedPursuit(st, info) : isMassStart(info.race_type) ? missedMassStart(st, info) : [];
  raceEffects(st, results, starters);
  raceMoods(st, results, info, starters);
  raceRivals(st, results, info, wishes);
  raceComebacks(st, results, info, starters);
  for (const n of without(missed, ...starters)) addEnergy(st, n, RACE_ENERGY);
  if (info.series === CHAMPS) st.medals.push(...raceMedals(st, results, info));
  else if (info.series !== JUNIOR) {
    const key = standingsKey(info);
    st.standings[key] = addToStandings(st.standings[key], results);
  }

  const same = st.calendar.races.filter((r) => r.series === info.series && r.round === info.round), now = same.find((r) => r.race_type === info.race_type && r.gender === info.gender)!;
  const left = same.map((r) => r.race_no).filter((n) => n > now.race_no);
  (st.calendar.progress[info.series] ??= {})[info.round] = left.length ? Math.min(...left) : null;

  const key = raceKey(info);
  st.history.races.push({ ...raceInfo(info), week: st.week, key });
  st.history.results[key] = results;
  delete st.entries?.[key];
  if (book) noteRecords(st, book);
  const { moment } = st.team_life;
  if (moment?.reply !== undefined && results.some((r) => r.nation === st.nation)) moment.over = true;
  settleObjectives(st, starters);
  noteSkis(st, info, results.some((r) => r.nation === st.nation));
}

/** Does the player have anyone for this race? `open`: could they, if everyone qualifies? */
export function canEnter(st: Career, info: RaceInfo, team?: Current[], open = false): boolean {
  if (open && info.race_type === "PU") info = { ...info, race_type: "SP" };
  const genders = info.gender === "X" ? GENDERS : [info.gender];
  if (info.series === "World Cup" && !isHost(st, info) && genders.every((g) => ownSpots(st, g) === 0)) return false;
  if ((info.series === "IBU Cup" || info.series === JUNIOR) && !isTeamRace(info.race_type) && !st.squads[info.gender as Gender][squadFor(info.series)!].length) return false;
  return Object.values(careerPools(st, info, open, team)?.pools ?? {}).some((p) => p.cap > 0);
}
/** The next race this week with the player's athletes in it, or null. */
export function nextOwnRace(st: Career, series = SERIES): RaceInfo | null {
  const team = ownTeam(st);
  for (const row of series.flatMap((s) => pendingRaces(st, s, st.week))) if (canEnter(st, raceInfo(row), team)) return raceInfo(row);
  return null;
}

/** The race the week continues with: any of them, or those of the same series before `until`. */
function comingRace(st: Career, until: RaceInfo | null): RaceInfo | null {
  if (!until) return nextPendingRace(st);
  const next = pendingRaces(st, until.series, st.week)[0];
  return next && raceKey(raceInfo(next)) !== raceKey(until) ? raceInfo(next) : null;
}
/**
 * Runs races left this week with automatic teams: all of them, or only those of the same series
 * before `until`. After every race it gives the control back, so that a screen can show how far it
 * is: `for (const step of simulateWeek(...))`.
 */
export function* simulateWeek(st: Career, until: RaceInfo | null = null): Generator<{ share: number; info: RaceInfo }> {
  const total = sum((until ? [until.series] : SERIES).map((s) => pendingRaces(st, s, st.week).length));
  let done = 0;
  for (let info = comingRace(st, until); info; info = comingRace(st, until)) {
    yield { share: done / total, info };
    const pools = careerPools(st, info), picks = pools ? autoPicks(st, info, pools.pools) : [];
    ensureWeather(st, info);
    const wish = runsJob(st, "groups") ? coachGroups(st, info, picks) : new Map<string, number>();
    const { race, results } = simulateCareerRace(st, info, picks, pools?.seed, settleGroups(picks.map((p) => p.fullName), wish));
    recordRace(st, results, info, [...new Set(race.events.map((e) => e.fullName))]);
    done++;
  }
}
