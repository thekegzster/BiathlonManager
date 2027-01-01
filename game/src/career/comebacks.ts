// An unhappy athlete of the player gets a small goal every week. Reaching it brings their good
// mood back, whatever it was that made them unhappy. Kinds: "place" (at least this place in a
// race), "shots" (at most this many misses in one), "start" (any race) and "rest" (this much
// energy by the next week).
import { chance } from "../core/rng.ts";
import { count, mean, median, PLACE_LADDER, top, unique } from "../core/util.ts";
import type { RaceType } from "../core/types.ts";
import { FORMATS, isTeamRace, raceLabel } from "../race/formats.ts";
import type { Result } from "../race/results.ts";
import { CHAMPS, JUNIOR, nextPendingRace, racesThisWeek } from "./calendar.ts";
import { changeMood, getMood, UNHAPPY } from "./mood.ts";
import { outlookField } from "./outlook.ts";
import { isJunior, ownTeam, squadFor, squadKeyOf } from "./squads.ts";
import { soloOf } from "./standings.ts";
import { getDev, TIRED_BELOW } from "./training.ts";
import type { Career, CheerLine, Comeback, Current, Person, RaceInfo } from "./types.ts";

const COMEBACK_MOOD = 65; // at least this happy again
const COMEBACK_GAIN = 15;

/** The place an athlete can expect in a race of this series: from their rating, and from this season's races as soon as there are some. `full`: see outlookField(). */
export function expectedPlace(st: Career, a: Person, series: string, full = false): number {
  const all = st.world.athletes.filter((x) => x.gender === a.gender);
  const field = series === JUNIOR ? top(all.filter(isJunior), 60, (x) => x.overall_rating) : outlookField(all, st.world.nations, series, st.nation, full);
  const place = count(field, (x) => x.overall_rating > a.overall_rating) + 1;
  const ranks = st.history.races.filter((r) => r.series === series).flatMap((r) => soloOf(st.history.results[r.key]).filter((x) => x.fullName === a.fullName).map((x) => x.rank));
  return ranks.length ? mean([place, median(ranks.slice(-5))]) : place;
}

/** Misses that are reached about every second time. */
function usualMisses(shots: number, p: number): number {
  let sum = 0, one = (1 - p) ** shots;
  for (let k = 0; k <= shots; k++) {
    sum += one;
    if (sum >= 0.5) return k;
    one *= (shots - k) / (k + 1) * p / (1 - p);
  }
  return shots;
}

/** A goal for this week, or null if there is nothing to ask of them. */
function makeComeback(st: Career, a: Current): Comeback | null {
  const squad = squadKeyOf(st, a.fullName), races = racesThisWeek(st).filter((r) => r.gender === a.gender && !isTeamRace(r.race_type));
  if (squad === "practice" && a.energy >= TIRED_BELOW / 2 && races.some((r) => r.series !== JUNIOR)) return { kind: "start", label: "Race this week", done: false };
  const mine = races.filter((r) => squad === "wc" && races.some((x) => x.series === CHAMPS) ? r.series === CHAMPS : squadFor(r.series) === squad && squad !== undefined);
  if (!mine.length) {
    // Rest gives about twice this much
    const target = 5 * Math.ceil((a.energy + 12) / 5);
    return target <= 90 ? { kind: "rest", label: `Rest up to ${target} energy`, target, done: false } : null;
  }
  // Shooting goals for races everyone starts in
  const { series } = mine[0], open = unique(mine.map((r) => r.race_type)).filter((t) => ["SP", "IN", "SI"].includes(t));
  if (open.length && chance(0.4)) {
    const type = open[0], known = st.world.athletes.find((x) => x.fullName === a.fullName)!, stages = FORMATS[type as RaceType].shoots;
    const target = usualMisses(5 * stages.length, 1 - mean(stages.map((s) => known[s])));
    const label = `${target === 0 ? "No miss" : `At most ${target} ${target === 1 ? "miss" : "misses"}`} in the ${raceLabel(type).toLowerCase()}`;
    return { kind: "shots", label, series, race_type: type, target, done: false };
  }
  const place = Math.max(3, 1.25 * expectedPlace(st, a, series)), target = PLACE_LADDER.find((p) => p >= place) ?? Math.max(...PLACE_LADDER);
  const where = series === CHAMPS ? "in a race this week" : `in ${series === "IBU Cup" ? "an" : "a"} ${series} race this week`;
  return { kind: "place", label: `Top ${target} ${where}`, series, target, done: false };
}

/** At the start of a week: a new goal for everyone who is unhappy and fit. */
export function setComebacks(st: Career): void {
  st.team_life.comebacks = {};
  for (const a of ownTeam(st)) {
    const goal = a.mood < UNHAPPY && !a.out && squadKeyOf(st, a.fullName) ? makeComeback(st, a) : null;
    if (goal) st.team_life.comebacks[a.fullName] = goal;
  }
}

function cheerUp(st: Career, name: string): void {
  changeMood(st, name, Math.max(COMEBACK_GAIN, COMEBACK_MOOD - getMood(st, name)));
  delete getDev(st, name).mood_why;
  st.team_life.comebacks[name].done = true;
}

/** After a race. */
export function raceComebacks(st: Career, results: Result[], info: RaceInfo, starters: string[]): void {
  for (const [name, goal] of Object.entries(st.team_life.comebacks)) {
    if (goal.done || !starters.includes(name)) continue;
    const mine = soloOf(results).find((r) => r.fullName === name);
    const done = goal.kind === "start" ||
      // A good place counts at a higher level too
      (goal.kind === "place" && !!mine && [goal.series, "World Cup", CHAMPS].includes(info.series) && mine.rank <= goal.target!) ||
      (goal.kind === "shots" && !!mine && info.series === goal.series && info.race_type === goal.race_type && mine.gap !== "LAP" && mine.total_misses <= goal.target!);
    if (done) cheerUp(st, name);
  }
}
/** When the week is over: those who had to rest. */
export function restComebacks(st: Career): void {
  for (const [name, goal] of Object.entries(st.team_life.comebacks)) if (!goal.done && goal.kind === "rest" && getDev(st, name).energy >= goal.target!) cheerUp(st, name);
}

/** For the screen. */
export function comebackStatus(st: Career): CheerLine[] {
  const over = !nextPendingRace(st);
  return Object.entries(st.team_life.comebacks).map(([name, g]) => ({ from: name, face: name, label: g.label, now: "", done: g.done, missed: !g.done && g.kind !== "rest" && over }));
}
