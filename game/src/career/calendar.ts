// The season: where the World Cup and IBU Cup go, which races there are, and which one is next.
// Every February has the World Championships, or the Winter Games every fourth year: two weeks
// after World Cup round 6 with nothing else on. They award medals, not World Cup points. The
// juniors (up to 23) have two stops and their own World Championships.
import { terrainOf } from "../race/terrain.ts";
import type { Gender } from "../core/types.ts";
import { chance, pickOne, pickSome, shuffle } from "../core/rng.ts";
import { range, unique } from "../core/util.ts";
import { type Venue, venue, venues } from "../race/venues.ts";
import { drawWeather, type Weather } from "../race/weather.ts";
import type { Calendar, CalendarRace, Career, RaceInfo, Series, Stop } from "./types.ts";

export const ROUNDS = 9; // of the World Cup and of the IBU Cup
export const CHAMPS = "Championships";
export const JUNIOR = "Junior Cup";
export const SERIES: Series[] = ["World Cup", "IBU Cup", CHAMPS, JUNIOR];
export const CHAMPS_ROUND = 0; // one event of two weeks, outside the numbered rounds
const CHAMPS_AFTER = 6; // held after this round
const CHAMPS_WEEKS = 2;
export const JUNIOR_WORLDS = 3;

// Week, race and gender
const CHAMPS_PROGRAMME: [number, string, Gender | "X"][] = [
  [1, "MX", "X"], [1, "SP", "W"], [1, "SP", "M"], [1, "PU", "W"], [1, "PU", "M"],
  [2, "IN", "W"], [2, "IN", "M"], [2, "SMX", "X"], [2, "RL", "W"], [2, "RL", "M"], [2, "MS", "W"], [2, "MS", "M"],
];
// Hosts already known in the real world; other years are drawn
const CHAMPS_HOSTS: Record<number, string> = { 2026: "ANT", 2027: "OTE", 2030: "LGB" };
const JUNIOR_EVENTS = [
  { round: 1, week: 2, races: ["SP", "PU"] },
  { round: 2, week: 5, races: ["IN", "SP"] },
  { round: JUNIOR_WORLDS, week: 9, races: ["IN", "SP", "PU"] },
];

export const champsName = (season: number): string => season % 4 === 2 ? "Winter Games" : "World Championships";
export const seriesTitle = (series: string, season: number): string => series === CHAMPS ? champsName(season) : series;
/** Events with a name of their own instead of a round. */
export const eventName = (info: { series: string; round: number }, season: number): string | null =>
  info.series === CHAMPS ? champsName(season) : info.series === JUNIOR ? info.round === JUNIOR_WORLDS ? "Junior World Championships" : null : null;
export const eventTitle = (info: { series: string; round: number }, season: number): string =>
  eventName(info, season) ?? `${info.series} ${info.round}`;

// ---- Making a season ---------------------------------------------------------

/**
 * Puts the venues in an order where those in North America follow each other. `fixed`: a venue
 * that has to be at this position.
 */
function travelOrder(ids: string[], fixed?: { id: string; at: number }): string[] {
  const overseas = ids.filter((id) => ["USA", "CAN"].includes(venue(id)!.country)), n = ids.length, k = overseas.length;
  const out: (string | null)[] = Array(n).fill(null);
  if (fixed) out[fixed.at] = fixed.id;
  if (k) {
    const starts = range(n - k + 1), inside = (s: number) => fixed!.at >= s && fixed!.at < s + k;
    const fits = fixed ? starts.filter((s) => inside(s) === overseas.includes(fixed.id)) : starts;
    const from = pickOne(fits.length ? fits : starts), left = shuffle(overseas.filter((id) => id !== fixed?.id));
    for (const i of range(k, from)) if (out[i] === null && left.length) out[i] = left.pop()!;
  }
  const rest = [...ids];
  for (const id of out) if (id) rest.splice(rest.indexOf(id), 1);
  const left = shuffle(rest);
  return out.map((id) => id ?? left.pop()!);
}
const stopAt = (series: Series, round: number, { venue_id, name, country, level }: Venue): Stop => ({ series, round, venue_id, name, country, level });

/** Eight great venues and a smaller one for the World Cup; the others are for the IBU Cup. */
function drawStops(): { wc: Stop[]; ibu: Stop[] } {
  const ids = (level: string) => shuffle(venues.filter((v) => v.level === level).map((v) => v.venue_id));
  const great = ids("WRL"), small = ids("IBU"), wc = [...great.slice(0, ROUNDS - 1), small[0]];
  const pool = small.slice(1), need = Math.max(0, ROUNDS - (great.length - ROUNDS + 1));
  const fill = pool.length < need ? range(need).map(() => pickOne(pool)) : pool.slice(0, need);
  const stops = (series: Series, order: string[]) => order.map((id, i) => stopAt(series, i + 1, venue(id)!));
  return {
    wc: stops("World Cup", travelOrder(wc, { id: small[0], at: pickOne(range(ROUNDS - 3, 2)) })),
    ibu: stops("IBU Cup", travelOrder([...great.slice(ROUNDS - 1), ...fill].slice(0, ROUNDS))),
  };
}

/** The kinds of races of every round: six races, but fewer in the last one. `opening`: the first round has every kind. */
function drawProgramme(massStart: string, opening: boolean): string[][] {
  let individuals = 0, mixed = 0, sprintAlone = false;
  return range(ROUNDS, 1).map((round) => {
    if (round === 1 && opening) return ["SP", "PU", "IN", "RL", "MX", "SMX"];
    if (round === ROUNDS) return ["SP", "PU", massStart];
    const withMixed = mixed < 2 && chance(0.25), pairs = withMixed ? 2 : 3;
    const events = !sprintAlone && chance(0.15) ? ["SP"] : ["SP", "PU"];
    let pool = ["IN", "RL", ...round >= 3 ? [massStart] : []];
    if (events.length < pairs && individuals < 2 && chance(0.3)) {
      events.push("IN");
      pool = pool.filter((x) => x !== "IN");
    }
    events.push(...pickSome(pool, pairs - events.length));
    if (events.includes("IN")) individuals++;
    if (!events.includes("PU")) sprintAlone = true;
    if (withMixed) {
      mixed++;
      events.push("MX", "SMX");
    }
    return ["SP", "PU", "IN", "RL", massStart, "MX", "SMX"].filter((x) => events.includes(x));
  });
}

const race = (stop: Stop, week: number, race_no: number, race_type: string, gender: Gender | "X"): CalendarRace => (
  { series: stop.series, round: stop.round, week, venue_id: stop.venue_id, venue: stop.name, country: stop.country, level: stop.level, race_no, race_type, gender }
);

/** Both genders race everything, one kind of race after the other. */
const juniorRaces = (stop: Stop, { week, races }: { week: number; races: string[] }): CalendarRace[] =>
  races.flatMap((type) => (["W", "M"] as Gender[]).map((g) => [type, g] as const)).map(([type, g], i) => race(stop, week, i + 1, type, g));
/** Junior stops once had one kind of race; those still to come get the second. */
export function moreJuniorRaces(st: Career): void {
  for (const e of JUNIOR_EVENTS) {
    const of = (r: CalendarRace) => r.series === JUNIOR && r.round === e.round, stop = st.calendar.junior_stops.find((s) => s.round === e.round);
    if (!stop || e.week < st.week || st.calendar.progress[JUNIOR]?.[e.round] !== undefined || st.calendar.races.filter(of).length >= 2 * e.races.length) continue;
    st.calendar.races = [...st.calendar.races.filter((r) => !of(r)), ...juniorRaces(stop, e)];
  }
}

/** The winner of a bid gets one of the rounds: its own if it has one, otherwise one in the middle of the season. */
function giveRound(wc: Stop[], ibu: Stop[], host: string): void {
  if (wc.some((s) => s.venue_id === host)) return;
  const at = pickOne(wc.filter((s) => s.round > 1 && s.round < ROUNDS && !["USA", "CAN"].includes(s.country))).round - 1, old = venue(wc[at].venue_id)!;
  // The one that loses its round takes the place in the IBU Cup, if there is one
  ibu.forEach((s, i) => { if (s.venue_id === host) ibu[i] = stopAt("IBU Cup", s.round, old); });
  wc[at] = stopAt("World Cup", at + 1, venue(host)!);
}

/** `given`: the venue that won the bid for a World Cup. */
export function newCalendar(season: number, given?: string): Calendar {
  const { wc, ibu } = drawStops();
  if (given) giveRound(wc, ibu, given);
  const weekOf = (round: number) => round > CHAMPS_AFTER ? round + CHAMPS_WEEKS : round;
  const tour = (stops: Stop[], massStart: string, opening: boolean) => drawProgramme(massStart, opening).flatMap((events, i) =>
    events.flatMap((type): [string, Gender | "X"][] => type === "MX" || type === "SMX" ? [[type, "X"]] : [[type, "M"], [type, "W"]])
      .map(([type, g], no) => race(stops[i], weekOf(i + 1), no + 1, type, g)));

  const free = venues.filter((v) => v.level === "WRL" && !wc.some((s) => s.venue_id === v.venue_id));
  const host = stopAt(CHAMPS, CHAMPS_ROUND, venue(CHAMPS_HOSTS[season] ?? "") ?? pickOne(free));
  const champs = CHAMPS_PROGRAMME.map(([week, type, g], i) => race(host, CHAMPS_AFTER + week, i + 1, type, g));

  const races = [...tour(wc, "MS", true), ...tour(ibu, "M6", false), ...champs];
  const unused = venues.filter((v) => !races.some((r) => r.venue_id === v.venue_id));
  const places = shuffle(unused.length >= JUNIOR_EVENTS.length ? unused : venues);
  const junior = JUNIOR_EVENTS.map((e, i) => ({ ...e, stop: stopAt(JUNIOR, e.round, places[i]) }));
  const juniors = junior.flatMap((e) => juniorRaces(e.stop, e));
  return {
    races: [...races, ...juniors], world_cup_stops: wc, ibu_cup_stops: ibu, junior_stops: junior.map((e) => e.stop), championships: host, progress: {}, weather: {},
  };
}

// ---- Where the season stands -------------------------------------------------

export const seasonWeeks = (st: Career): number => Math.max(...st.calendar.races.map((r) => r.week));
/** The week before the championships. */
export const champsAfter = (calendar: Calendar): number => Math.min(...calendar.races.filter((r) => r.series === CHAMPS).map((r) => r.week)) - 1;
/** Weeks until the championships start: 0 in their first week, negative after that; NaN if this season has none. */
export const weeksToChamps = (st: Career, week = st.week): number => st.calendar.championships ? champsAfter(st.calendar) + 1 - week : NaN;
export const champsOn = (st: Career): boolean => [0, -1].includes(weeksToChamps(st));
export const racesThisWeek = (st: Career): CalendarRace[] => st.calendar.races.filter((r) => r.week === st.week);
export const juniorWeek = (st: Career): boolean => racesThisWeek(st).some((r) => r.series === JUNIOR);
export const juniorWorldsWeek = (st: Career): boolean => racesThisWeek(st).some((r) => r.series === JUNIOR && r.round === JUNIOR_WORLDS);

/** The next race of a round, or null once it is complete. */
export function nextRaceNo(st: Career, series: string, round: number): number | null {
  const known = st.calendar.progress[series]?.[round];
  if (known !== undefined) return known;
  const nos = st.calendar.races.filter((r) => r.series === series && r.round === round).map((r) => r.race_no);
  return nos.length ? Math.min(...nos) : null;
}

/** Races of a series that are still to come, in order; only those of one week if given. */
export function pendingRaces(st: Career, series: string, week?: number): CalendarRace[] {
  const all = st.calendar.races.filter((r) => r.series === series && (week === undefined || r.week === week));
  const next = new Map(unique(all.map((r) => r.round)).map((r) => [r, nextRaceNo(st, series, r)]));
  return all.filter((r) => next.get(r.round) !== null && r.race_no >= next.get(r.round)!);
}
export const raceInfo = ({ series, round, venue_id, race_type, gender }: RaceInfo): RaceInfo => ({ series, round, venue_id, race_type, gender });
/** Key under which the results of a race are stored. */
export const raceKey = (info: RaceInfo, type = info.race_type): string => [info.series, info.round, type, info.gender].join("|");
export function splitKey(key: string): { series: string; round: number; race_type: string; gender: string } {
  const [series, round, race_type, gender] = key.split("|");
  return { series, round: +round, race_type, gender };
}

export function nextPendingRace(st: Career): RaceInfo | null {
  for (const s of SERIES) {
    const pending = pendingRaces(st, s, st.week);
    if (pending.length) return raceInfo(pending[0]);
  }
  return null;
}

export const raceWeather = (st: Career, info: RaceInfo): Weather | null => st.calendar.weather[raceKey(info)] ?? null;
export function ensureWeather(st: Career, info: RaceInfo): void {
  st.calendar.weather[raceKey(info)] ??= drawWeather(terrainOf(info.venue_id));
}
