// Shooting and sprinting without a race around it, from the settings. A real race is worked out
// for it, so that everything feels the same.
import { athletes } from "../core/data.ts";
import { pickOne, shuffle } from "../core/rng.ts";
import { sortBy, top } from "../core/util.ts";
import { REACH, SPRINT_SEC } from "../race/aiming.ts";
import { climbTime, hasClimb } from "../race/climb.ts";
import { FORMATS } from "../race/formats.ts";
import { PLAIN_RACE } from "../race/nerves.ts";
import { legsAt } from "../race/legs.ts";
import { type Pace, PACE_NAME } from "../race/pace.ts";
import { LAP_PARTS, orderAthlete, type Race, runRace, shotPlan, zeroClicks } from "../race/simulate.ts";
import { terrainOf } from "../race/terrain.ts";
import { isSummerVenue, venues } from "../race/venues.ts";
import { snowAt } from "../race/weather.ts";
import { climbYourself, hillOf } from "./climb_scene.ts";
import { shootYourself } from "./range_scene.ts";
import { type Finish, sprintYourself } from "./sprint_scene.ts";
import type { StagePlace } from "./trackside/view.ts";

/** What the sprint needs to know about the end of a race. `time`: where the player takes over. */
export function finishOf({ events, engine }: Race, name: string, time: number, wins: boolean, team: boolean, chase?: { label: string; pace: Pace }): Omit<Finish, "place"> {
  const e = events.findLast((e) => e.fullName === name && e.isFinish)!, bibOf = (r: typeof e) => engine.bibs?.[r.fullName] ?? engine.bibs?.[r.nation];
  const pale = chase?.pace.events.at(-1);
  return {
    ...chase && pale && { pale: { who: PACE_NAME, name: chase.label, nation: "", woman: e.gender === "W", ghost: true, tEnd: pale.tEnd, raceTime: pale.raceTime } },
    who: e.fullName, name: e.fullName, nation: e.nation, number: bibOf(e), woman: e.gender === "W", tEnd: e.tEnd, raceTime: e.raceTime, seconds: e.tEnd - time, legs: legsAt(events, time).get(name)!, together: wins,
    speed: 1000 * FORMATS[engine.draws[0]!.raceType].skiKm[e.gender] / LAP_PARTS / e.segmentSeconds,
    // Against the clock only those who are home count
    rivals: events.filter((r) => r.isFinish && r.checkpointIndex === e.checkpointIndex && r !== e && (wins || r.tEnd <= e.tEnd)).map((r) => ({ who: r.fullName, number: bibOf(r), woman: r.gender === "W", name: team ? r.nation : r.fullName.slice(r.fullName.indexOf(" ") + 1), nation: r.nation, tEnd: r.tEnd, raceTime: r.raceTime })),
  };
}

export type Drill = "prone" | "stand" | "sprint" | "climb";
export function practise(drill: Drill, done: () => void): void {
  const gender = pickOne(["W", "M"] as const), field = shuffle(top(athletes.filter((a) => a.gender === gender), 30, (a) => a.overall_rating));
  const roster = field.map((a, i) => ({ fullName: a.fullName, nation: a.nation, gender: a.gender, order: i + 1 })), one = field[0];
  let race = runRace(athletes, "MS", roster, { coached: one.nation, stakes: { ...PLAIN_RACE, lead: 0 } });
  const { venue_id, country } = pickOne(venues), course = terrainOf(venue_id), place: StagePlace = { venue: venue_id, km: FORMATS.MS.skiKm[gender], day: String(Math.random()), snow: snowAt(race.engine, 0), wind: 0.3, summer: isSummerVenue(venue_id), crowded: true, home: country, own: false, team: false };
  if (drill === "sprint") {
    // Somebody with a place to win, as near the front as there is one
    const home = sortBy(race.events.filter((e) => e.isFinish && !e.lapped), (e) => e.tEnd), e = home.find((e, i) => i > 0 && e.tEnd - home[i - 1].tEnd < REACH.ahead) ?? home[1];
    sprintYourself({ ...finishOf(race, e.fullName, e.tEnd - SPRINT_SEC, true, false), place }, done);
    return;
  }
  if (drill === "climb") {
    race = { ...race, engine: { ...race.engine, course } };
    // Somebody with a rival just ahead
    const all = sortBy(race.events.filter((e) => e.lap === 3 && hasClimb(e, course) && !e.lapped), (e) => climbTime(e, course).at), gap = (i: number) => climbTime(all[i], course).at - climbTime(all[i - 1], course).at;
    const near = shuffle(all.map((_, i) => i).filter((i) => i > 0 && i < 20 && gap(i) > 0.4 && gap(i) < 2)), e = all[near[0] ?? 3];
    climbYourself(hillOf(race, e.fullName, climbTime(e, course).at, true, place), done);
    return;
  }
  race = orderAthlete(race, one.fullName, zeroClicks(race.engine, one.fullName), 0);
  const at = race.events.find((e) => e.fullName === one.fullName && e.checkpointType === "SHOOT" && e.checkpointLabel.includes(drill === "prone" ? "prone" : "stand"))!.tStart;
  const snow = snowAt(race.engine, at);
  shootYourself(shotPlan(race, one.fullName, at)!, { nation: one.nation, place: { ...place, snow }, mat: 12 }, done);
}
