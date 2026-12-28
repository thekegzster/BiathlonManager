// Shooting and sprinting without a race around it, from the settings. A real race is worked out
// for it, so that everything feels the same.
import { athletes } from "../core/data.ts";
import { pickOne, shuffle } from "../core/rng.ts";
import { mean, sortBy, top } from "../core/util.ts";
import { REACH, SPRINT_SEC } from "../race/aiming.ts";
import { climbTime, hasClimb } from "../race/climb.ts";
import { FORMATS } from "../race/formats.ts";
import { PLAIN_RACE } from "../race/nerves.ts";
import { CLICK, LAP_PARTS, legsAt, orderAthlete, type Race, runRace, shotPlan, zeroShots } from "../race/simulate.ts";
import { venues } from "../race/venues.ts";
import { snowAt } from "../race/weather.ts";
import { climbYourself, hillOf } from "./climb_scene.ts";
import { shootYourself } from "./range_scene.ts";
import { type Finish, sprintYourself } from "./sprint_scene.ts";

/** What the sprint needs to know about the end of a race. `time`: where the player takes over. */
export function finishOf({ events, engine }: Race, name: string, time: number, wins: boolean, team: boolean): Omit<Finish, "venue" | "board"> {
  const e = events.findLast((e) => e.fullName === name && e.isFinish)!;
  return {
    name: e.fullName, nation: e.nation, tEnd: e.tEnd, raceTime: e.raceTime, seconds: e.tEnd - time, legs: legsAt(events, time).get(name)!, together: wins, snow: snowAt(engine, time),
    speed: 1000 * FORMATS[engine.draws[0]!.raceType].skiKm[e.gender] / LAP_PARTS / e.segmentSeconds,
    // Against the clock only those who are home count
    rivals: events.filter((r) => r.isFinish && r.checkpointIndex === e.checkpointIndex && r !== e && (wins || r.tEnd <= e.tEnd)).map((r) => ({ name: team ? r.nation : r.fullName.slice(r.fullName.indexOf(" ") + 1), nation: r.nation, tEnd: r.tEnd, raceTime: r.raceTime })),
  };
}

export type Drill = "prone" | "stand" | "sprint" | "climb";
export function practise(drill: Drill, done: () => void): void {
  const gender = pickOne(["W", "M"] as const), field = shuffle(top(athletes.filter((a) => a.gender === gender), 30, (a) => a.overall_rating));
  const roster = field.map((a, i) => ({ fullName: a.fullName, nation: a.nation, gender: a.gender, order: i + 1 })), one = field[0];
  let race = runRace(athletes, "MS", roster, { coached: one.nation, stakes: { ...PLAIN_RACE, lead: 0 } });
  if (drill === "sprint") {
    // Somebody with a place to win, as near the front as there is one
    const home = sortBy(race.events.filter((e) => e.isFinish && !e.lapped), (e) => e.tEnd), e = home.find((e, i) => i > 0 && e.tEnd - home[i - 1].tEnd < REACH.ahead) ?? home[1];
    sprintYourself({ ...finishOf(race, e.fullName, e.tEnd - SPRINT_SEC, true, false), venue: "Practice", board: "" }, done);
    return;
  }
  if (drill === "climb") {
    const e = sortBy(race.events.filter((e) => e.lap === 3 && hasClimb(e) && !e.lapped), (e) => e.tEnd)[pickOne([3, 5, 7])];
    climbYourself(hillOf(race, e.fullName, climbTime(e).at, true, pickOne(venues).venue_id), done);
    return;
  }
  const { x, y } = zeroShots(race.engine, one.fullName);
  race = orderAthlete(race, one.fullName, { clickX: -Math.round(mean(x) / CLICK), clickY: -Math.round(mean(y) / CLICK) }, 0);
  const at = race.events.find((e) => e.fullName === one.fullName && e.checkpointType === "SHOOT" && e.checkpointLabel.includes(drill === "prone" ? "prone" : "stand"))!.tStart;
  shootYourself(shotPlan(race, one.fullName, at)!, { nation: one.nation, snow: snowAt(race.engine, at), board: "", mat: 12 }, done);
}
