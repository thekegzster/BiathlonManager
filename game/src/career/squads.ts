// The four squads of a team, for men and women:
//   wc        as many as the nation has World Cup places
//   ibu       the IBU Cup team
//   junior    up to 23 years old, with their own races
//   practice  trains and doesn't race: juniors to develop, the tired, the long-term injured
// The places come with the "squad" department of the budget. Together they limit the size of the
// team, which only counts in the off-season, when athletes join.
import { athletes as real, nationSpots } from "../core/data.ts";
import type { Gender, Nation } from "../core/types.ts";
import { count, sortBy, sum, unique, without } from "../core/util.ts";
import { IBU_SPOTS, JUNIOR_AGE, worldCupTeam } from "../race/startlists.ts";
import { teamLevels } from "./budget.ts";
import { JUNIOR, nextPendingRace, weeksToChamps } from "./calendar.ts";
import { knownRating } from "./potential.ts";
import { currentAthletes } from "./training.ts";
import type { Career, Current, Person, Squad, Squads } from "./types.ts";
import { uniform } from "../core/rng.ts";

export const SQUADS: Record<Squad, string> = { wc: "World Cup", ibu: "IBU Cup", junior: "Juniors", practice: "Practice" };
export const SQUAD_KEYS = Object.keys(SQUADS) as Squad[];
export const GENDERS: Gender[] = ["M", "W"];
export const IBU_READY = 60; // a rating that beats a good part of an IBU Cup field
export const JUNIOR_SPOTS = 4;
export const CHAMPS_SPOTS = 4;
const EXTRA_JUNIORS = 3; // junior places of the player on top of the others
const IBU_PLACES = [3, 5, 5, 7, 7], JUNIOR_PLACES = [2, 2, 3, 3, 4]; // by budget level; as many to practise as juniors

export const isJunior = (a: { age: number | null }): boolean => (a.age ?? 27) <= JUNIOR_AGE;
export const noSquads = (): Squads => ({ wc: [], ibu: [], junior: [], practice: [] });
export const allOf = (squads: Squads): string[] => SQUAD_KEYS.flatMap((k) => squads[k]);
/** The squad that races a series; null for the championships, which are for all of them. */
export const squadFor = (series: string): Squad | null => series === "World Cup" ? "wc" : series === "IBU Cup" ? "ibu" : series === JUNIOR ? "junior" : null;

type Places = Record<Squad, number>;
/** A nation without World Cup places can fill an IBU Cup team. */
export const squadPlaces = (level: number, wcSpots: number): Places => (
  { wc: wcSpots, ibu: IBU_PLACES[level] + Math.max(0, 2 - wcSpots), junior: JUNIOR_PLACES[level], practice: JUNIOR_PLACES[level] }
);
const total = (p: Places) => sum(Object.values(p));

export const ownNation = (st: Career, g: Gender): Nation | undefined => st.world.nations.find((n) => n.nat === st.nation && n.gender === g);
/** Whose World Cup place it is while it has to be defended: nobody else's. */
export const trialOf = (st: Career, g: Gender): string | undefined => { const n = ownNation(st, g); return n?.trial && n.holder; };
export const ownSpots = (st: Career, g: Gender): number => nationSpots(st.nation, g, st.world.nations);
export function ownPlaces(st: Career, g: Gender): Places {
  const p = squadPlaces(teamLevels(st).squad, ownSpots(st, g));
  return { ...p, junior: p.junior + EXTRA_JUNIORS, practice: Infinity };
}
export const teamLimit = (st: Career, g: Gender, level = teamLevels(st).squad): number => total(squadPlaces(level, ownSpots(st, g))) + EXTRA_JUNIORS;
export const teamFits = (st: Career, g: Gender, squads: Squads): boolean => allOf(squads).length <= teamLimit(st, g);

/** How many athletes a nation really had in 2026. */
export const realSize = (nation: string, g: Gender): number => count(real, (a) => a.nation === nation && a.gender === g);
/** The budget level that fits the team a nation really had. */
export const SQUAD_LEVELS: Record<string, number> = Object.fromEntries(unique(real.map((a) => a.nation)).map((n) => {
  const fits = [0, 1, 2, 3, 4].find((l) => GENDERS.every((g) => total(squadPlaces(l, nationSpots(n, g))) >= realSize(n, g)));
  return [n, fits ?? 4];
}));

type Member = { fullName: string; age: number | null; overall_rating: number };
/**
 * Puts a team into its squads. `wanted`: names by squad, best claim first; whoever doesn't fit
 * there, or isn't named, gets a free place, the best athletes first. The IBU Cup is the better
 * series: juniors who can keep up there go there. Everyone else practises.
 */
export function arrangeSquads(wanted: Partial<Squads>, team: Member[], places: Places): Squads {
  team = sortBy(team, (a) => -a.overall_rating);
  const young = team.filter(isJunior).map((a) => a.fullName), all = team.map((a) => a.fullName), taken = new Set<string>(), out = noSquads();
  for (const key of SQUAD_KEYS) {
    const fit = unique(wanted[key] ?? []).filter((n) => (key === "junior" ? young : all).includes(n)).slice(0, places[key]);
    out[key] = fit.filter((n) => !taken.has(n));
    for (const n of fit) taken.add(n);
  }
  for (const a of team) {
    if (taken.has(a.fullName)) continue;
    const junior = isJunior(a), order: Squad[] = [...(!junior || a.overall_rating >= IBU_READY ? ["ibu"] : []) as Squad[], ...(junior ? ["junior"] : []) as Squad[], "ibu", "practice", "wc"];
    out[order.find((k) => out[k].length < places[k]) ?? "practice"].push(a.fullName);
  }
  return out;
}

export const ownAthletes = (st: Career): Person[] => st.world.athletes.filter((a) => a.nation === st.nation);
/** The player's athletes as they are today. */
export const ownTeam = (st: Career): Current[] => currentAthletes(st, ownAthletes(st));

/** Everyone on the player's team has a place in a squad, and nobody else does. */
export function settleSquads(st: Career): void {
  const team = ownTeam(st).map((a) => ({ ...a, overall_rating: knownRating(st, a) }));
  for (const g of GENDERS) {
    const own = team.filter((a) => a.gender === g), now = st.squads[g];
    // In a new team the best race the World Cup
    st.squads[g] = arrangeSquads(allOf(now).length ? now : { wc: sortBy(own, (a) => -a.overall_rating).map((a) => a.fullName) }, own, ownPlaces(st, g));
  }
}

const thisWeek = (st: Career) => `${st.season} ${st.week}`;
export const teamsConfirmed = (st: Career): boolean => st.teams_set === thisWeek(st) || st.history.races.some((r) => r.week === st.week);
export const confirmTeams = (st: Career): void => { st.teams_set = thisWeek(st); };
/** From the first race of a week to its last one nobody changes squads. */
export const teamsLocked = (st: Career): boolean => !st.offseason && teamsConfirmed(st) && !!nextPendingRace(st);

/**
 * An athlete goes to another squad, in front of `before` or to its end. In a full squad they
 * change places with their new neighbour; where they can't go, nothing changes.
 */
export function moveTo(st: Career, g: Gender, name: string, to: Squad, before: string | null = null): boolean {
  const squads = st.squads[g], places = ownPlaces(st, g), young = ownAthletes(st).filter(isJunior).map((a) => a.fullName);
  const from = SQUAD_KEYS.find((k) => squads[k].includes(name));
  if (!from || (from !== to && teamsLocked(st)) || (to === "junior" && !young.includes(name)) || (trialOf(st, g) && from !== to && (from === "wc" || to === "wc"))) return false;
  const next = { ...squads, [from]: without(squads[from], name) } as Squads, at = before ? next[to].indexOf(before) : -1, spot = at < 0 ? next[to].length : at;
  if (from !== to && next[to].length >= places[to]) {
    // The one below, or above if there is none
    const near = sortBy(next[to].filter((n) => from !== "junior" || young.includes(n)), (n) => Math.abs(next[to].indexOf(n) + (next[to].indexOf(n) >= spot ? 1 : 0) - spot - 0.5));
    if (!near.length) return false;
    next[to] = [...next[to].slice(0, spot), name, ...next[to].slice(spot)].filter((n) => n !== near[0]);
    const was = squads[from].indexOf(name);
    next[from] = [...next[from].slice(0, was), near[0], ...next[from].slice(was)];
  } else next[to] = [...next[to].slice(0, spot), name, ...next[to].slice(spot)];
  st.squads[g] = next;
  return true;
}

/** Names of the player's athletes in one squad, men and women. */
export const squadOf = (st: Career, key: Squad): string[] => GENDERS.flatMap((g) => st.squads[g][key]);
export const squadNames = (st: Career, genders = GENDERS): string[] => unique(genders.flatMap((g) => allOf(st.squads[g])));
export const squadKeyOf = (st: Career, name: string): Squad | undefined => SQUAD_KEYS.find((k) => GENDERS.some((g) => st.squads[g][k].includes(name)));

// ---- Championships and juniors -----------------------------------------------

/** Places for the player's nation in a race of the championships. Every nation can send two. */
export const champsSpots = (spots: number): number => Math.max(2, Math.min(CHAMPS_SPOTS, spots));

/** Which athletes go there for a medal: the best of each World Cup nation. */
export function contenders(athletes: readonly Person[], nations: Nation[]): Set<string> {
  const seen = new Map<string, number>(), out = new Set<string>();
  for (const a of sortBy(athletes, (a) => -a.overall_rating)) {
    const team = a.nation + a.gender, place = (seen.get(team) ?? 0) + 1;
    seen.set(team, place);
    if (a.overall_rating >= 80 && place <= CHAMPS_SPOTS && nationSpots(a.nation, a.gender, nations) > 0) out.add(a.fullName);
  }
  return out;
}
/** In the last World Cup before the championships, many rivals save their energy. */
export function skipsForChamps(st: Career, athletes: Current[]): Set<string> {
  if (weeksToChamps(st) !== 1) return new Set();
  const best = contenders(athletes, st.world.nations);
  return new Set(athletes.filter((a) => best.has(a.fullName) && a.energy < uniform(65, 95)).map((a) => a.fullName));
}

/**
 * Names in the other nations' junior teams: the best juniors who aren't good enough for their
 * nation's World Cup or IBU Cup team.
 */
export function juniorTeams(st: Career, athletes: readonly Person[], g: Gender): string[] {
  const place = new Map<string, number>(), taken = new Map<string, number>(), spots = new Map(st.world.nations.filter((n) => n.gender === g).map((n) => [n.nat, n]));
  const out: string[] = [];
  const able = sortBy(athletes.filter((a) => a.gender === g && a.nation !== st.nation), (a) => -a.overall_rating), racing = new Set([...spots.values()].flatMap((n) => worldCupTeam(able.filter((a) => a.nation === n.nat), n.wc_spots, n.holder)));
  for (const a of able) {
    const own = spots.get(a.nation), nth = (place.get(a.nation) ?? 0) + 1, after = nth - (own?.wc_spots ?? 0), senior = racing.has(a);
    place.set(a.nation, nth);
    if (!isJunior(a) || senior || !(after > Math.min(own?.spots ?? 0, IBU_SPOTS) || a.overall_rating < IBU_READY)) continue;
    const n = (taken.get(a.nation) ?? 0) + 1;
    taken.set(a.nation, n);
    if (n <= JUNIOR_SPOTS) out.push(a.fullName);
  }
  return out;
}
