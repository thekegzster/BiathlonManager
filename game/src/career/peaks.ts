// When teams are at their best. Every team builds up for the championships. Other countries also
// pick one more venue, if they can a race at home; the player picks two weekends in the season plan,
// each a little less of a peak, and a down week. It moves form up around those weeks and down in the
// others, and evens out over a season.
import { chance, pickOne } from "../core/rng.ts";
import { mean, range, unique } from "../core/util.ts";
import { champsAfter, champsOn, seasonWeeks } from "./calendar.ts";
import { HOME_FORM, isHost, ownWorldCup } from "./hosting.ts";
import type { Career } from "./types.ts";

const HEIGHT = { champs: 5, venue: 4, twice: 3.2, easy: 1.5 }; // rating points; `twice`: with two of them
const WIDTH = { champs: 1.6, venue: 1.1, twice: 1.1, easy: 0.7 }; // weeks
const TOO_SOON = [1, 0.35, 0.75]; // how much of a peak is left one or two weeks after or before another
const PEAK_HOME = 0.6; // how often another country picks a home race

/** Form points in every week of the season, with peaks and a down week in these weeks. */
export function peakCurve(st: Career, at: number[], easy: number | null = null): number[] {
  const weeks = range(seasonWeeks(st), 1), bump = (kind: keyof typeof HEIGHT, at: number) => weeks.map((w) => HEIGHT[kind] * Math.exp(-(((w - at) / WIDTH[kind]) ** 2)));
  let curve = bump("champs", st.calendar.championships ? champsAfter(st.calendar) + 1.5 : weeks.length - 2);
  if (at.length > 1) {
    // Nobody can be at their best all the time
    const first = st.calendar.championships ? champsAfter(st.calendar) + 1 : -9, others = (w: number) => [first, first + 1, ...at.filter((x) => x !== w)].map((x) => Math.abs(x - w));
    const peaks = at.map((w) => bump("twice", w).map((x) => x * (TOO_SOON[Math.min(...others(w))] ?? 1)));
    curve = curve.map((x, i) => Math.max(x, ...peaks.map((p) => p[i])));
  } else for (const w of at) curve = bump("venue", w).map((x, i) => Math.max(x, curve[i]));
  if (easy) curve = bump("easy", easy).map((x, i) => curve[i] - x);
  const usual = mean(curve);
  return curve.map((x) => x - usual);
}

export const ownPeaks = (st: Career): number[] => peakCurve(st, st.season_plan.peaks, st.season_plan.easy);
const peakOf = (st: Career, round?: number) => peakCurve(st, st.calendar.races.filter((r) => r.series === "World Cup" && r.round === round).slice(0, 1).map((r) => r.week));

/** Form points this week on top of an athlete's own form: when the team peaks, and a coach for big races. */
export function dayForm(st: Career): (nation: string) => number {
  const known = new Map<number | undefined, number>(), today = (curve: number[]) => curve[Math.min(st.week, seasonWeeks(st)) - 1], active = !st.offseason && st.week >= 1;
  const boost = champsOn(st) ? 1.5 * Object.values(st.staff).filter((c) => c.trait === "big").length : 0;
  const home = ownWorldCup(st), crowd = active && home && st.calendar.races.some((r) => r.week === st.week && isHost(st, r)) ? HOME_FORM : 0, own = active ? today(ownPeaks(st)) : 0;
  return (nation) => {
    if (!active) return nation === st.nation ? boost : 0;
    if (nation === st.nation) return own + boost + crowd;
    const round = st.peaks[nation];
    if (!known.has(round)) known.set(round, today(peakOf(st, round)));
    return known.get(round)!;
  };
}

/** A new season: the other countries choose. */
export function newPeaks(st: Career): void {
  const stops = st.calendar.world_cup_stops;
  st.peaks = Object.fromEntries(unique(st.world.athletes.map((a) => a.nation)).filter((n) => n !== st.nation).map((n) => {
    const home = stops.filter((s) => s.country === n);
    return [n, pickOne(home.length && chance(PEAK_HOME) ? home : stops).round];
  }));
}
