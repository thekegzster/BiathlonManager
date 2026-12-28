// The team for the championships. Two weeks before them the player names it, one athlete more than
// can start, and chooses how it gets ready. Afterwards it comes home.
import { nationSpots } from "../core/data.ts";
import type { Gender } from "../core/types.ts";
import { chance, normal } from "../core/rng.ts";
import { clamp, groupBy, mapValues, round, sortBy, sum, without } from "../core/util.ts";
import { weeksToChamps } from "./calendar.ts";
import { addNews, changeMood } from "./mood.ts";
import { isTeamRace } from "../race/formats.ts";
import { CHAMPS_SPOTS, champsSpots, GENDERS, ownSpots, ownTeam, squadNames } from "./squads.ts";
import { seasonMedals, medalTable } from "./standings.ts";
import { availableAthletes, getDev, limitForm, tiredness } from "./training.ts";
import type { Career, ChampsPrep, ChampsTeam, Current, RaceInfo } from "./types.ts";

export const PREPS: Record<ChampsPrep, { label: string; does: string; away: boolean }> = {
  altitude: { label: "Altitude camp", does: "Faster skiing, but not everyone takes it well", away: true }, home: { label: "Rest at home", does: "Fresh legs and a good mood", away: true }, range: { label: "Extra range time", does: "Better shooting, and they race the World Cup", away: false },
};
const RESERVE = 1;

export const champsTeam = (st: Career): ChampsTeam | null => st.champs?.season === st.season ? st.champs : null;
/** Time to name the team: only in the week before the last one. */
export const mustName = (st: Career): boolean => !st.offseason && weeksToChamps(st) === 2 && !champsTeam(st);

const shape = (a: Current) => a.overall_rating + 0.7 * a.form - 4 * tiredness(a.energy);
/** Everyone who could go, best first. */
export function champsCandidates(st: Career, g: Gender): Current[] {
  const mine = new Set(squadNames(st));
  return sortBy(ownTeam(st).filter((a) => a.gender === g && mine.has(a.fullName) && !a.out), (a) => -shape(a));
}
export const champsPlaces = (st: Career, g: Gender): number => Math.min(champsSpots(ownSpots(st, g)) + RESERVE, champsCandidates(st, g).length);
export const suggestTeam = (st: Career): Record<Gender, string[]> => (
  { M: champsCandidates(st, "M").slice(0, champsPlaces(st, "M")).map((a) => a.fullName), W: champsCandidates(st, "W").slice(0, champsPlaces(st, "W")).map((a) => a.fullName) }
);

const LEFT_OUT = ["I was sure I'd be on that list.", "I watched the names come up, and mine didn't.", "Tell me what I should have done better."];
export function nameTeam(st: Career, team: Record<Gender, string[]>, prep: ChampsPrep): void {
  if (!mustName(st) || GENDERS.some((g) => team[g].length !== champsPlaces(st, g))) return;
  st.champs = { season: st.season, team, prep };
  const upset = GENDERS.flatMap((g) => {
    changeMood(st, team[g], 5);
    // Those who had every reason to count on it
    return without(champsCandidates(st, g).slice(0, team[g].length).map((a) => a.fullName), ...team[g]);
  });
  changeMood(st, upset, -10, "You left me out of the championship team.");
  upset.slice(0, 2).forEach((n, i) => addNews(st, n, LEFT_OUT[(st.season + i) % LEFT_OUT.length]));
}

/** At the start of a week: the preparation begins, or shows, or the team is home again. */
export function champsWeek(st: Career): void {
  const weeks = weeksToChamps(st);
  if (weeks === 1 && !champsTeam(st)) {
    // Nobody named one, so the best go, and nobody misses a race
    st.champs = { season: st.season, team: suggestTeam(st), prep: "range" };
  }
  const now = champsTeam(st);
  if (!now) return;
  const names = [...now.team.M, ...now.team.W].filter((n) => ownTeam(st).some((a) => a.fullName === n));
  if (weeks === 1 && PREPS[now.prep].away) for (const n of names) st.team_life.away[n] = st.week;
  if (weeks === 0) for (const n of names) prepare(st, n, now.prep);
  if (weeks === -2 && !now.home) comeHome(st, now, names);
}
function prepare(st: Career, name: string, prep: ChampsPrep): void {
  const d = getDev(st, name), up = (ski: number, shoot: number) => { d.form = mapValues(d.form, (f, s) => limitForm(f + (s === "ski" ? ski : shoot))); };
  if (prep === "altitude") {
    up(normal(1.5, 1.8), 0);
    d.energy = clamp(d.energy, 78, 100);
    if (!d.setback && chance(0.08)) d.setback = { name: "Cold", level: 1, cost: 2, weeks: 1 };
  } else if (prep === "home") {
    up(0.5, 0.5);
    d.energy = 100;
    changeMood(st, name, 8);
  } else up(0, normal(2.2, 0.8));
}

/** What the team brings home lifts everybody, or doesn't. */
function comeHome(st: Career, now: ChampsTeam, names: string[]): void {
  const mine = medalTable(seasonMedals(st).filter((m) => m.nation === st.nation))[0], won = mine?.total ?? 0, hoped = st.job.hoped ?? 0;
  const lift = won ? clamp(3 + 2 * (won - hoped) + 2 * mine.gold, 2, 12) : hoped >= 2 ? -4 : 0, kids = won > 0 && won >= hoped;
  changeMood(st, squadNames(st), lift, "We came home with nothing.");
  changeMood(st, names, won ? 2 : 0);
  // Children who watched it want to try it themselves
  if (kids) st.scouting.tryouts++;
  const crowd = won ? 900 * won + 2600 * mine.gold + 500 * Math.max(0, won - hoped) : 40 + 30 * hoped;
  now.home = { crowd: round(crowd * clamp(normal(1, 0.12), 0.7, 1.3), won ? -2 : -1), lift, kids };
}

/** Who may start at the championships: the team, and others in place of those who can't race. */
export function champsAllowed(st: Career, g: Gender, fit: Current[]): Set<string> | null {
  const now = champsTeam(st);
  if (!now) return null;
  const able = fit.filter((a) => a.gender === g), here = able.filter((a) => now.team[g].includes(a.fullName)).map((a) => a.fullName);
  const more = sortBy(able.filter((a) => !here.includes(a.fullName)), (a) => -shape(a)).slice(0, Math.max(0, now.team[g].length - here.length));
  return new Set([...here, ...more.map((a) => a.fullName)]);
}

export interface Favourite {
  /** Null for a relay team. */
  fullName: string | null;
  nation: string;
  place: number;
}
/** Who would win a race of the championships if everyone did what they can right now, and where the player's best would be. */
export function favourites(st: Career, info: RaceInfo, n = 5): Favourite[] {
  const field = GENDERS.filter((g) => info.gender === "X" || info.gender === g).flatMap((g) => {
    const all = sortBy(availableAthletes(st).filter((a) => a.gender === g), (a) => -a.overall_rating), mine = champsAllowed(st, g, all.filter((a) => a.nation === st.nation)), sent = new Map<string, number>();
    return all.filter((a) => {
      if (nationSpots(a.nation, g, st.world.nations) === 0 && a.nation !== st.nation) return false;
      if (a.nation === st.nation && mine && !mine.has(a.fullName)) return false;
      sent.set(a.nation, (sent.get(a.nation) ?? 0) + 1);
      return sent.get(a.nation)! <= CHAMPS_SPOTS;
    });
  });
  let order: Omit<Favourite, "place">[] = sortBy(field, (a) => -a.overall_rating);
  if (isTeamRace(info.race_type)) {
    const legs = info.race_type === "SMX" ? 1 : info.gender === "X" ? 2 : 4, genders = info.gender === "X" ? GENDERS : [info.gender as Gender];
    const teams = [...groupBy(field, (a) => a.nation)].flatMap(([nation, own]) => {
      const run = genders.map((g) => own.filter((a) => a.gender === g).slice(0, legs));
      return run.every((r) => r.length === legs) ? [{ fullName: null, nation, worth: sum(run.flat().map((a) => a.overall_rating)) }] : [];
    });
    order = sortBy(teams, (t) => -t.worth);
  }
  const list = order.map(({ fullName, nation }, i) => ({ fullName, nation, place: i + 1 })), own = list.find((f) => f.nation === st.nation);
  return [...list.slice(0, n), ...own && own.place > n ? [own] : []];
}
