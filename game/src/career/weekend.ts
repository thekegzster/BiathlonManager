// What a week of racing has changed: one look back when its last race is over.
import type { Result } from "../race/results.ts";
import { isTeamRace } from "../race/formats.ts";
import { sortBy } from "../core/util.ts";
import { CHAMPS, JUNIOR, nextPendingRace } from "./calendar.ts";
import { spotsDecided } from "./chances.ts";
import { goalStatus, seasonSoFar } from "./goals.ts";
import { leaving } from "./farewell.ts";
import { objectivesStatus } from "./objectives.ts";
import { addToStandings, pointsFor, soloOf, standingsKey } from "./standings.ts";
import { inPreseason, seasonOver } from "./season.ts";
import type { Career, Goal, History, Objective, RacedLine, SpotNews, Standing, Standings, Status } from "./types.ts";

export interface OwnBest { rank: number; names: string[]; race: RacedLine }
export interface Leader { gender: "M" | "W"; fullName: string; nation: string; lead: number; before: string | null }
export interface Weekend {
  races: RacedLine[];
  /** The best result of the player's team. */
  best: OwnBest | null;
  /** The yellow bibs, where there was a World Cup race. */
  leaders: Leader[];
  spots: SpotNews[];
  /** Goals that are further than a week ago, or decided. */
  goals: (Goal & Status & { was: string })[];
  met: (Objective & Status)[];
  /** Whose last season it was, once it is over. */
  farewells: string[];
}

const WORTH: Record<string, number> = { [CHAMPS]: 1.3, "World Cup": 1, "IBU Cup": 0.4, [JUNIOR]: 0.2 };
export const resultsOf = (st: Career, race: RacedLine): Result[] => st.history.results[race.key] ?? [];
/** How the player's team did in a race. */
export function ownBest(st: Career, race: RacedLine): OwnBest | null {
  const [r] = sortBy(resultsOf(st, race).filter((r) => r.nation === st.nation), (r) => r.rank);
  return r ? { rank: r.rank, names: "fullName" in r ? [r.fullName] : r.legs.map((l) => l.fullName), race } : null;
}
/** The races of this week are over, and the player hasn't looked back at them yet. */
export function weekendWaits(st: Career): boolean {
  if (inPreseason(st) || st.looked_back === `${st.season} ${st.week}` || nextPendingRace(st)) return false;
  return st.history.races.some((r) => r.week === st.week && (r.series === "World Cup" || r.series === CHAMPS || ownBest(st, r)));
}
export const lookedBack = (st: Career): void => { st.looked_back = `${st.season} ${st.week}`; };

/** The career as it was before this week, as far as the goals need it. */
function weekAgo(st: Career): Career {
  const races = st.history.races.filter((r) => r.week < st.week), history: History = { races, results: Object.fromEntries(races.map((r) => [r.key, st.history.results[r.key]])) };
  const tables: Record<string, Standing[]> = {};
  for (const r of races) if (r.series === "World Cup" || r.series === "IBU Cup") { const key = standingsKey(r); tables[key] = addToStandings(tables[key], history.results[r.key]); }
  return { ...st, history, standings: tables as Standings };
}
const first = (table: Standing[] | undefined) => table?.[0] && table[0].points > 0 ? table[0] : undefined;

export function weekend(st: Career): Weekend {
  const races = st.history.races.filter((r) => r.week === st.week), past = weekAgo(st), now = seasonSoFar(st), then = seasonSoFar(past), isNew = new Set(races.map((r) => `${r.series}|${r.round}`));
  const bests = races.map((r) => ownBest(st, r)).filter((b): b is OwnBest => !!b), [best] = sortBy(bests, (b) => -(pointsFor(b.rank) + 1 / b.rank) * WORTH[b.race.series], (b) => isTeamRace(b.race.race_type) ? 1 : 0);
  const leaders = (["M", "W"] as const).flatMap((gender): Leader[] => {
    const key = gender === "M" ? "world_cup_m" : "world_cup_w", table = st.standings[key], one = first(table);
    if (!one || !races.some((r) => r.series === "World Cup" && r.gender === gender && !isTeamRace(r.race_type))) return [];
    return [{ gender, fullName: one.fullName, nation: one.nation, lead: one.points - (table![1]?.points ?? 0), before: first(past.standings[key])?.fullName ?? null }];
  });
  const goals = [...st.goals ?? [], ...st.sponsor?.goals ?? [], ...(st.week_goals ?? []).filter((g) => isNew.has(`${g.series}|${g.round}`))].flatMap((g) => {
    const is = goalStatus(g, st, now), was = goalStatus(g, past, then);
    // What was fine before and still is, is no news
    if (is.done && was.done) return [];
    return is.now !== was.now || is.done !== was.done || (is.missed && !!g.round && isNew.has(`${g.series}|${g.round}`)) ? [{ ...is, was: was.now }] : [];
  });
  const all = seasonSoFar(st, true), before = seasonSoFar(past, true);
  const met = Object.keys(st.objectives).flatMap((name) => {
    const was = objectivesStatus({ ...past, objectives: { [name]: st.objectives[name].map((g) => ({ ...g, given: false })) } }, name, before);
    return objectivesStatus(st, name, all).filter((g, i) => g.kind === "finishes" && g.done && !was[i].done);
  });
  return { races, best: best ?? null, leaders, spots: spotsDecided(st, seasonOver(st)), goals: sortBy(goals, (g) => g.done ? 0 : g.missed ? 2 : 1), met, farewells: seasonOver(st) ? leaving(st).filter((n) => st.team_life.farewell.includes(n) || soloOf(Object.values(st.history.results).flat()).some((r) => r.fullName === n)) : [] };
}
