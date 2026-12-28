// Points, tables, medals and crystal globes.
import { count, groupBy, sortBy, unique } from "../core/util.ts";
import type { Result, SoloResult, TeamResult } from "../race/results.ts";
import { isMassStart, isTeamRace } from "../race/formats.ts";
import { CHAMPS, JUNIOR, JUNIOR_WORLDS, raceKey, splitKey } from "./calendar.ts";
import type { Career, Globe, History, Medal, RaceInfo, Standing } from "./types.ts";

const countdown = (from: number) => Array.from({ length: from }, (_, i) => from - i);
const WC_POINTS = [60, 54, 48, 43, 40, 38, 36, 34, 32, 31, ...countdown(30)];
export const pointsFor = (place: number): number => WC_POINTS[place - 1] ?? 0;

export const soloOf = (results: readonly Result[]): SoloResult[] => results.filter((r): r is SoloResult => "fullName" in r);
export const teamsOf = (results: readonly Result[]): TeamResult[] => results.filter((r): r is TeamResult => "legs" in r);
/** The races of a season with what they were. */
export const racesOf = (history: History): (ReturnType<typeof splitKey> & { key: string; results: Result[] })[] =>
  Object.entries(history.results).map(([key, results]) => ({ key, ...splitKey(key), results }));

/** "world_cup_m", "ibu_cup_relay", ... The championships are seeded by the World Cup. */
export const standingsKey = (info: { series: string; race_type: string; gender: string }): string =>
  `${info.series === "IBU Cup" ? "ibu_cup" : "world_cup"}_${isTeamRace(info.race_type) ? "relay" : info.gender.toLowerCase()}`;

/** Adds races to a table; relays are counted by nation. */
export function addToStandings(table: Standing[] | undefined, results: readonly Result[]): Standing[] {
  const lines = new Map((table ?? []).map((s) => [s.fullName + s.nation, { ...s }]));
  for (const r of results) {
    const fullName = "fullName" in r ? r.fullName : "", key = fullName + r.nation;
    const line = lines.get(key) ?? { rank: 0, fullName, nation: r.nation, points: 0, starts: 0, wins: 0 };
    line.points += pointsFor(r.rank);
    line.starts++;
    if (r.rank === 1) line.wins++;
    lines.set(key, line);
  }
  return sortBy([...lines.values()], (s) => -s.points, (s) => -s.wins, (s) => s.fullName, (s) => s.nation).map((s, i) => ({ ...s, rank: i + 1 }));
}

/** Points won so far in this event's individual races, by athlete; null if none were held. They decide the last places in a mass start. */
export function eventPoints(st: Career, info: RaceInfo): Map<string, number> | null {
  const lines = ["IN", "SI", "SP", "PU"].flatMap((type) => soloOf(st.history.results[raceKey(info, type)] ?? []));
  if (!lines.length) return null;
  const out = new Map<string, number>();
  for (const r of lines) out.set(r.fullName, (out.get(r.fullName) ?? 0) + pointsFor(r.rank));
  return out;
}

/** The overall of the juniors in a season. */
export const juniorStandings = (st: Career, g: string, history = st.history): Standing[] =>
  racesOf(history).filter((r) => r.series === JUNIOR && r.gender === g).reduce<Standing[]>((table, r) => addToStandings(table, r.results), []);
/** Nations with a medal at the Junior World Championships, one entry per medal. */
export const juniorMedals = (st: Career): string[] =>
  racesOf(st.history).filter((r) => r.series === JUNIOR && r.round === JUNIOR_WORLDS).flatMap((r) => r.results.filter((x) => x.rank <= 3).map((x) => x.nation));

// ---- Medals ------------------------------------------------------------------

/** One line per athlete on the podium; a relay medal gives everyone on the team one. */
export const raceMedals = (st: Career, results: Result[], info: RaceInfo): Medal[] =>
  results.filter((r) => r.rank <= 3).flatMap((r) => ("fullName" in r ? [r.fullName] : unique(r.legs.map((l) => l.fullName)))
    .map((fullName) => ({ season: st.season, race_type: info.race_type, gender: info.gender, rank: r.rank, nation: r.nation, fullName })));
export const seasonMedals = (st: Career, season = st.season): Medal[] => st.medals.filter((m) => m.season === season);

export interface MedalLine {
  nation: string;
  gold: number;
  silver: number;
  bronze: number;
  total: number;
  place: number;
}
/** Medals per nation, best first. A relay counts once. */
export function medalTable(medals: Medal[]): MedalLine[] {
  const each = [...new Map(medals.map((m) => [[m.season, m.race_type, m.gender, m.rank, m.nation].join("|"), m])).values()];
  const lines = [...groupBy(each, (m) => m.nation)].map(([nation, own]) => {
    const [gold, silver, bronze] = [1, 2, 3].map((r) => count(own, (m) => m.rank === r));
    return { nation, gold, silver, bronze, total: own.length };
  });
  const worth = (l: { gold: number; silver: number; bronze: number }) => l.gold * 1e4 + l.silver * 100 + l.bronze;
  return sortBy(lines, (l) => -worth(l), (l) => l.nation).map((l) => ({ ...l, place: 1 + count(lines, (x) => worth(x) > worth(l)) }));
}

// ---- Globes ------------------------------------------------------------------

const GLOBE_TYPES: Record<string, string[]> = { Sprint: ["SP"], Pursuit: ["PU"], Individual: ["IN", "SI"], "Mass Start": ["MS"] };

/** Points in these races, best first. */
function pointsTable(races: Result[][]): Standing[] {
  return races.reduce<Standing[]>((table, r) => addToStandings(table, r), []);
}
/** The small globe a race counts for, and its table so far. */
export function globeTable(st: Career, info: RaceInfo): { globe: string; types: string[]; table: Standing[] } | null {
  const found = Object.entries(GLOBE_TYPES).find(([, types]) => types.includes(info.race_type));
  if (!found) return null;
  const [globe, types] = found;
  return { globe, types, table: pointsTable(racesOf(st.history).filter((r) => r.series === "World Cup" && types.includes(r.race_type) && r.gender === info.gender).map((r) => r.results)) };
}
export interface Bibs {
  yellow: string | null;
  red: string | null;
}
/**
 * The leaders' bibs in a race: yellow for the overall, red for the discipline. Before the first
 * race the yellow one is for last season's winner. Championships follow the World Cup.
 */
export function leaderBibs(st: Career, info: RaceInfo): Bibs {
  const first = (s: Standing[] | undefined) => s?.[0] && s[0].points > 0 ? s[0].fullName : null;
  if (info.series === JUNIOR) return { yellow: first(juniorStandings(st, info.gender)), red: null };
  const series = info.series === CHAMPS ? "World Cup" : info.series, key = standingsKey({ ...info, series });
  const types = isMassStart(info.race_type) ? ["MS", "M6"] : Object.values(GLOBE_TYPES).find((x) => x.includes(info.race_type)) ?? [];
  const same = racesOf(st.history).filter((r) => r.series === series && types.includes(r.race_type) && r.gender === info.gender);
  return { yellow: first(st.standings[key]) ?? first(st.previous_standings[key]), red: first(pointsTable(same.map((r) => r.results))) };
}
export const bibClass = (name: string, bibs: Bibs): string =>
  name === bibs.yellow ? name === bibs.red ? "bib-both" : "bib-yellow" : name === bibs.red ? "bib-red" : "";

/** Winners of every World Cup globe this season. */
export function seasonGlobes(st: Career): Globe[] {
  const races = racesOf(st.history).filter((r) => r.series === "World Cup"), out: Globe[] = [];
  const add = (globe: string, gender: string, s: Standing | undefined) => {
    if (s) out.push({ globe, gender, fullName: s.fullName || null, nation: s.nation, points: s.points });
  };
  for (const g of ["M", "W"]) add("Overall", g, st.standings[`world_cup_${g.toLowerCase()}`]?.[0]);
  for (const [globe, types] of Object.entries(GLOBE_TYPES)) {
    for (const g of ["M", "W"]) add(globe, g, pointsTable(races.filter((r) => types.includes(r.race_type) && r.gender === g).map((r) => r.results))[0]);
  }
  add("Relay", "X", st.standings.world_cup_relay?.[0]);
  return out;
}
/** Globes an athlete won in earlier seasons, e.g. "2026 Overall". */
export const pastGlobes = (st: Career, name: string): string[] =>
  Object.entries(st.past_seasons).flatMap(([season, s]) => s.globes.filter((g) => g.fullName === name).map((g) => `${season} ${g.globe}`));

// ---- The Nations Cup ---------------------------------------------------------
// One table for all nations over every World Cup and championship race. As in the real one, a
// nation's best three count in an individual race, everyone who finishes gets points, and relays
// are worth far more.

const NATION_POINTS = [160, 154, 148, 143, 140, 138, 136, 134, 132, 131, ...countdown(130)];
const RELAY_POINTS = [420, 390, 360, 330, 310, 290, 270, 250, 230, ...countdown(22).map((x) => x * 10)];
export const NATION_BEST = 3;
export const nationPoints = (place: number): number => NATION_POINTS[place - 1] ?? 0;
export const relayPoints = (place: number): number => RELAY_POINTS[place - 1] ?? 0;
export const countsForNations = (series: string): boolean => series === "World Cup" || series === CHAMPS;

export interface NationLine {
  rank: number;
  nation: string;
  points: number;
  men: number;
  women: number;
  relay: number;
  wins: number;
}
export function nationsCup(history: History, counts = countsForNations): NationLine[] {
  const lines = new Map<string, NationLine>();
  for (const race of racesOf(history).filter((r) => counts(r.series))) {
    const team = isTeamRace(race.race_type), part = team ? "relay" : race.gender === "M" ? "men" : "women", used = new Map<string, number>();
    for (const r of sortBy(race.results, (r) => r.rank)) {
      const n = (used.get(r.nation) ?? 0) + 1;
      used.set(r.nation, n);
      if (!team && n > NATION_BEST) continue;
      const line = lines.get(r.nation) ?? { rank: 0, nation: r.nation, points: 0, men: 0, women: 0, relay: 0, wins: 0 }, points = team ? relayPoints(r.rank) : nationPoints(r.rank);
      line[part] += points;
      line.points += points;
      if (r.rank === 1) line.wins++;
      lines.set(r.nation, line);
    }
  }
  return sortBy([...lines.values()], (l) => -l.points, (l) => -l.wins, (l) => l.nation).map((l, i) => ({ ...l, rank: i + 1 }));
}
