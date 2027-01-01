// The last race of a career. The player's own athletes say so themselves; the stars of the other
// nations decide it shortly before the end of the season, so that everybody knows it at the start.
import { chance } from "../core/rng.ts";
import { isMassStart, isTeamRace } from "../race/formats.ts";
import { pendingRaces, raceInfo, raceKey } from "./calendar.ts";
import { massStartQualifiers } from "./career_race.ts";
import { careerHistory } from "./history.ts";
import { tell } from "./inbox.ts";
import { recordBook } from "./records.ts";
import { retirementChance } from "./team_day.ts";
import type { Career, RaceInfo } from "./types.ts";
import { unique } from "../core/util.ts";

const PURSUIT_FIELD = 60;
const KNOWN_BEFORE = 2; // weeks before the last one of the World Cup
/** Good enough that the whole sport says goodbye. */
const isStar = (b: { wins: number; podiums: number; medals: number }): boolean => b.wins >= 4 || b.podiums >= 15 || b.medals >= 5;

/** The stars of the other nations who stop make it known, once a season. */
export function goodbyes(st: Career): void {
  const weeks = st.calendar.races.filter((r) => r.series === "World Cup").map((r) => r.week), end = Math.max(...weeks);
  if (st.goodbyes?.season === st.season || st.week < end - KNOWN_BEFORE || st.week > end) return;
  const stars = new Set(recordBook(st).filter((b) => b.active && isStar(b)).map((b) => b.fullName));
  const asked = st.world.athletes.filter((a) => a.nation !== st.nation && stars.has(a.fullName)), leaving = asked.filter((a) => chance(retirementChance(a)));
  st.goodbyes = { season: st.season, asked: asked.map((a) => a.fullName), leaving: leaving.map((a) => a.fullName) };
  if (leaving.length) tell(st, { kind: "goodbyes", who: leaving.map(({ fullName, nation }) => ({ fullName, nation })) });
}
/** What a star of another nation has decided; undefined for everybody else. */
export const hasDecided = (st: Career, name: string): boolean | undefined =>
  st.goodbyes?.season === st.season && st.goodbyes.asked.includes(name) ? st.goodbyes.leaving.includes(name) : undefined;

/** Everybody of whom it is known that they stop after this season. */
export function leaving(st: Career): string[] {
  const here = new Set(st.world.athletes.map((a) => a.fullName));
  return unique([...st.team_life.farewell, ...st.goodbyes?.season === st.season ? st.goodbyes.leaving : []]).filter((n) => here.has(n));
}
/** Those who race for the last time in this race: nothing comes after it that they have a place in. `order`: everybody in it, from the first to the last. */
export function lastTimers(st: Career, info: RaceInfo, order: string[]): string[] {
  const names = leaving(st).filter((n) => order.includes(n));
  if (!names.length || isTeamRace(info.race_type)) return [];
  const later = pendingRaces(st, info.series).filter((r) => r.gender === info.gender && raceKey(raceInfo(r)) !== raceKey(info) && !isTeamRace(r.race_type)), pursuit = later.find((r) => r.race_type === "PU"), mass = later.find((r) => isMassStart(r.race_type));
  // Anybody can be in those
  if (later.some((r) => r !== pursuit && r !== mass)) return [];
  const in_it = new Set([...pursuit ? order.slice(0, PURSUIT_FIELD) : [], ...mass ? massStartQualifiers(st, mass).map((a) => a.fullName) : []]);
  return names.filter((n) => !in_it.has(n));
}

export interface CareerSum { from: number; to: number; seasons: number; wins: number; podiums: number; medals: number; best: number | null }
/** A career in a few numbers. `rank`: of a World Cup race that isn't in the results yet. */
export function careerSum(st: Career, name: string, rank = Infinity): CareerSum {
  const lines = careerHistory(st, name), years = unique([...lines.map((l) => l.season), st.season]), book = recordBook(st).find((b) => b.fullName === name);
  const places = lines.map((l) => l.wc_place as number | undefined).filter((p): p is number => !!p);
  return { from: Math.min(...years, book?.first ?? Infinity), to: st.season, seasons: years.length, wins: (book?.wins ?? 0) + (rank === 1 ? 1 : 0), podiums: (book?.podiums ?? 0) + (rank <= 3 ? 1 : 0), medals: book?.medals ?? 0, best: places.length ? Math.min(...places) : null };
}
