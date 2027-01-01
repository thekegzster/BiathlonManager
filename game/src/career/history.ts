// Past seasons of the athletes: the real ones up to 2025, and those played in this career. The
// game begins with the season of 2026, so that one is always played. One line per athlete and
// season:
//   overall, ski, shooting           ratings
//   wc_ and ibu_ place, points, starts, wins, podiums, top10, best
//   relays, relay_podiums            World Cup and championships
//   champs_starts, junior_starts     only of seasons played here
//   gold, silver, bronze             at championships, relays included
//   prone, stand                     hit rates, in relays too
import { athlete } from "../core/data.ts";
import type { Gender, RaceType } from "../core/types.ts";
import { count, groupBy, round, sortBy, sum, unique } from "../core/util.ts";
import { FORMATS } from "../race/formats.ts";
import type { LegResult, Result, SoloResult } from "../race/results.ts";
import realSeasons from "../../data/seasons.json" with { type: "json" };
import { CHAMPS, JUNIOR } from "./calendar.ts";
import { isUnseen } from "./potential.ts";
import { countsForNations, pointsFor, racesOf, seasonMedals, soloOf, teamsOf } from "./standings.ts";
import { currentAthletes } from "./training.ts";
import type { Career, SeasonLine, Standing } from "./types.ts";

export const REAL_SEASONS = realSeasons as unknown as SeasonLine[];
const realByName = groupBy(REAL_SEASONS, (s) => s.fullName);

/** A real overall, for the first season of a career. */
export function realStandings(season: number, series: string, g: Gender): Standing[] {
  const key = series === "IBU Cup" ? "ibu_" : "wc_", of = (s: SeasonLine, what: string) => (s[key + what] as number | undefined) ?? 0;
  const own = REAL_SEASONS.filter((s) => s.season === season && of(s, "place") && athlete(s.fullName)?.gender === g);
  return sortBy(own, (s) => of(s, "place")).map((s) => ({ rank: of(s, "place"), fullName: s.fullName, nation: s.nation, points: of(s, "points"), starts: of(s, "starts"), wins: of(s, "wins") }));
}
/** Latest season first. */
export const careerHistory = (st: Career, name: string): SeasonLine[] =>
  sortBy([...st.careers.filter((s) => s.fullName === name), ...realByName.get(name) ?? []], (s) => -s.season);

/** What everybody did in one season. */
export const seasonLines = (st: Career, season: number): Map<string, SeasonLine> =>
  new Map([...REAL_SEASONS, ...st.careers].filter((s) => s.season === season).map((s) => [s.fullName, s]));

/** How often they were among the best six of a race in this career, relays included: those get flowers. What came before it isn't known. */
export const flowerCeremonies = (st: Career, name: string): number =>
  sum([...Object.values(st.past_seasons).map((s) => s.history), st.history].map((h) => count(racesOf(h), (r) => soloOf(r.results).some((x) => x.rank <= FLOWERS && x.fullName === name) || teamsOf(r.results).some((t) => t.rank <= FLOWERS && t.legs.some((l) => l.fullName === name)))));
const FLOWERS = 6;

/** Misses stage by stage, with what they shot at. Fewer stages than usual if they were lapped. */
export const stagesOf = (shooting: string, type: string) =>
  shooting === "" ? [] : shooting.split("+").map((m, i) => ({ misses: +m, stance: FORMATS[type as RaceType].shoots[i % FORMATS[type as RaceType].shoots.length] }));

/** Hits and shots of somebody in a race, stage by stage, spare rounds of relays included. `nation`: whose team they were in. */
export function shotsIn(results: Result[], type: string, name: string, nation?: string): { stance: string; hits: number; shots: number }[] {
  const me = soloOf(results).find((r) => r.fullName === name);
  if (me) return stagesOf(me.shooting, type).map(({ misses, stance }) => ({ stance, hits: 5 - misses, shots: 5 }));
  return teamsOf(results).filter((t) => !nation || t.nation === nation).flatMap((t) => legShots(t.legs.filter((l) => l.fullName === name), type));
}
/** In a relay: "penalties+spare rounds" for every stage of their legs. */
function legShots(legs: LegResult[], type: string) {
  const { shoots } = FORMATS[type as RaceType];
  return legs.flatMap((l) => l.shooting.split("  ").filter(Boolean)).map((s, i) => { const [loops, spare] = s.split("+").map(Number); return { stance: shoots[i % shoots.length], hits: 5 - loops, shots: 5 + spare }; });
}

let running: { st: Career; races: number; week: number; lines: Map<string, SeasonLine> } | null = null;
/** Their seasons with the one that is going on, as far as it has got. */
export function allSeasons(st: Career, name: string): SeasonLine[] {
  const past = careerHistory(st, name);
  if (past.some((s) => s.season === st.season)) return past;
  const races = st.history.races.length;
  if (running?.st !== st || running.races !== races || running.week !== st.week) running = { st, races, week: st.week, lines: new Map(playedSeason(st).map((s) => [s.fullName, s])) };
  const [a] = isUnseen(st, name) ? [] : currentAthletes(st, st.world.athletes.filter((x) => x.fullName === name)), line = running.lines.get(name);
  return !a && !line ? past : [{ ...line, fullName: name, season: st.season, nation: line?.nation ?? a.nation, ...a && { overall: round(a.overall_rating), ski: round(a.ski_rating), shooting: round(a.shoot_accuracy_rating) } }, ...past];
}

/** The lines of the season that was just played, for everyone who raced. */
export function playedSeason(st: Career): SeasonLine[] {
  type Line = SoloResult & { series: string; race_type: string; gender: string };
  const races = racesOf(st.history), solo = races.flatMap((r) => soloOf(r.results).map((x): Line => ({ ...x, series: r.series, race_type: r.race_type, gender: r.gender })));
  const inRelays = new Map<string, ReturnType<typeof legShots>>(), nationOf = new Map<string, string>();
  for (const r of races) for (const t of teamsOf(r.results)) for (const [n, legs] of groupBy(t.legs, (l) => l.fullName)) {
    inRelays.set(n, [...inRelays.get(n) ?? [], ...legShots(legs, r.race_type)]);
    nationOf.set(n, t.nation);
  }
  const byName = groupBy(solo, (r) => r.fullName), relays = new Map<string, number[]>(), medals = groupBy(seasonMedals(st), (m) => m.fullName);
  for (const r of races.filter((r) => countsForNations(r.series))) {
    for (const team of teamsOf(r.results)) for (const n of unique(team.legs.map((l) => l.fullName))) relays.set(n, [...relays.get(n) ?? [], team.rank]);
  }
  // Points by series and gender, for the places
  const points = new Map<string, number[]>(), pointsOf = (own: Line[], series: string) => sum(own.filter((r) => r.series === series).map((r) => pointsFor(r.rank)));
  for (const own of byName.values()) for (const s of ["World Cup", "IBU Cup"]) points.set(s + own[0].gender, [...points.get(s + own[0].gender) ?? [], pointsOf(own, s)]);
  const rated = new Map(currentAthletes(st, st.world.athletes).filter((a) => !isUnseen(st, a.fullName)).map((a) => [a.fullName, a]));

  return unique([...byName.keys(), ...inRelays.keys()]).map((fullName) => {
    const own = byName.get(fullName) ?? [];
    const line: SeasonLine = { fullName, season: st.season, nation: own[0]?.nation ?? nationOf.get(fullName)! };
    for (const [series, prefix] of [["World Cup", "wc_"], ["IBU Cup", "ibu_"]]) {
      const ranks = own.filter((r) => r.series === series).map((r) => r.rank);
      if (!ranks.length) continue;
      const won = pointsOf(own, series);
      Object.assign(line, {
        [`${prefix}starts`]: ranks.length, [`${prefix}wins`]: count(ranks, (r) => r === 1), [`${prefix}podiums`]: count(ranks, (r) => r <= 3), [`${prefix}top10`]: count(ranks, (r) => r <= 10),
        [`${prefix}best`]: Math.min(...ranks), [`${prefix}points`]: won, ...(won > 0 ? { [`${prefix}place`]: 1 + count(points.get(series + own[0].gender)!, (p) => p > won) } : {}),
      });
    }
    for (const [series, what] of [[CHAMPS, "champs_starts"], [JUNIOR, "junior_starts"]]) {
      const n = count(own, (r) => r.series === series);
      if (n) line[what] = n;
    }
    const ran = relays.get(fullName), won = medals.get(fullName), a = rated.get(fullName), stages = [...own.flatMap((r) => stagesOf(r.shooting, r.race_type)).map((s) => ({ stance: s.stance, hits: 5 - s.misses, shots: 5 })), ...inRelays.get(fullName) ?? []];
    if (ran) Object.assign(line, { relays: ran.length, relay_podiums: count(ran, (r) => r <= 3) });
    if (won) ["gold", "silver", "bronze"].forEach((m, i) => { line[m] = count(won, (x) => x.rank === i + 1); });
    for (const s of ["prone", "stand"]) {
      const here = stages.filter((x) => x.stance === s);
      if (here.length) line[s] = sum(here.map((x) => x.hits)) / sum(here.map((x) => x.shots));
    }
    if (a) Object.assign(line, { overall: round(a.overall_rating), ski: round(a.ski_rating), shooting: round(a.shoot_accuracy_rating) });
    return line;
  });
}
