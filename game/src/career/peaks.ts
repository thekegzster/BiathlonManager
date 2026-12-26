// When teams are at their best. Every team builds up for the championships and for one other
// venue: the player picks theirs in the preseason, other countries like to pick a race at home. It
// moves form up around those weeks and down in the others, and evens out over a season.
import { chance, pickOne } from "../core/rng.ts";
import { mean, range, unique } from "../core/util.ts";
import { champsAfter, champsOn, seasonWeeks } from "./calendar.ts";
import { HOME_FORM, isHost, ownWorldCup } from "./hosting.ts";
import type { Career } from "./types.ts";

const HEIGHT = { champs: 5, venue: 4 }; // rating points
const WIDTH = { champs: 1.6, venue: 1.1 }; // weeks
const PEAK_HOME = 0.6; // how often another country picks a home race

/** Form points in every week of the season; `round`: of the other venue. */
export function peakCurve(st: Career, round?: number): number[] {
  const weeks = range(seasonWeeks(st), 1), bump = (kind: "champs" | "venue", at: number) => weeks.map((w) => HEIGHT[kind] * Math.exp(-(((w - at) / WIDTH[kind]) ** 2)));
  let curve = bump("champs", st.calendar.championships ? champsAfter(st.calendar) + 1.5 : weeks.length - 2);
  const venue = st.calendar.races.find((r) => r.series === "World Cup" && r.round === round);
  if (venue) curve = bump("venue", venue.week).map((x, i) => Math.max(x, curve[i]));
  const usual = mean(curve);
  return curve.map((x) => x - usual);
}

/** Form points this week on top of an athlete's own form: when the team peaks, and a coach for big races. */
export function dayForm(st: Career): (nation: string) => number {
  const known = new Map<number | undefined, number>(), active = !st.offseason && st.week >= 1;
  const boost = champsOn(st) ? 1.5 * Object.values(st.staff).filter((c) => c.trait === "big").length : 0;
  const home = ownWorldCup(st), crowd = active && home && st.calendar.races.some((r) => r.week === st.week && isHost(st, r)) ? HOME_FORM : 0;
  return (nation) => {
    if (!active) return nation === st.nation ? boost : 0;
    const round = st.peaks[nation];
    if (!known.has(round)) known.set(round, peakCurve(st, round)[Math.min(st.week, seasonWeeks(st)) - 1]);
    return known.get(round)! + (nation === st.nation ? boost + crowd : 0);
  };
}

/** A new season: other countries choose, the player hasn't yet. */
export function newPeaks(st: Career): void {
  const stops = st.calendar.world_cup_stops;
  st.peaks = Object.fromEntries(unique(st.world.athletes.map((a) => a.nation)).filter((n) => n !== st.nation).map((n) => {
    const home = stops.filter((s) => s.country === n);
    return [n, pickOne(home.length && chance(PEAK_HOME) ? home : stops).round];
  }));
}

/** Choosing the same again takes it back. */
export function choosePeak(st: Career, round: number): void {
  if (st.peaks[st.nation] === round) delete st.peaks[st.nation];
  else st.peaks[st.nation] = round;
}
