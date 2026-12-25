// How good an athlete can become, and what the player knows about it. The young grow towards
// their potential at the usual pace, so it takes them years; not everybody gets there. The player
// only ever sees potentialRange(). The ratings of new juniors show after a few races.
import { chance, exponential, normal, uniform } from "../core/rng.ts";
import { clamp, interpolate, mean, round, sum } from "../core/util.ts";
import type { Athlete } from "../core/types.ts";
import type { Career, Dev, Person } from "./types.ts";
import { atLevel, skillLevel } from "./staff.ts";

/** Rating points usually still to come at an age. */
export const growthLeft = (age: number): number => interpolate([17, 19, 21, 23, 25, 27, 29, 31, 34], [27, 21, 15, 10, 6.5, 3.5, 1.5, 0.5, 0], age);
/** The most anyone can still gain at an age, whatever they once could have become. */
const room = (age: number | null): number => (age ?? 27) < 26 ? Infinity : interpolate([26, 28, 30, 32, 34, 36], [16, 10, 7, 5, 3.5, 1], age ?? 27);
export const withinReach = (a: { age: number | null; overall_rating: number; potential: number }): number =>
  clamp(a.potential, a.overall_rating, a.overall_rating + room(a.age));
/** Their age as far as growing goes. */
export const growAge = (a: { age: number | null; late?: number }): number => (a.age ?? 27) - (a.late ?? 0);

const LATE_BLOOM = 0.08; // chance a year that someone over 30 still makes a step on skis
export const REVEAL_RACES = 3;
const UNSEEN_WIDTH = [12, 6]; // width of what shows after one race, and two
const RANGE_WIDTH = [16, 14.5, 13, 11.5, 10]; // half the width of a first guess, by scouting level
const TEAM_LOOKS = 4; // what the coaches know about their own athletes
export const TRYOUT_LOOKS = 3;

/** How fast someone grows compared with others of their age: 1 when they have as much left as usual, hardly at all once they are there. */
export const growthShare = (a: { overall_rating: number; potential: number }, age: number): number =>
  clamp((a.potential - a.overall_rating) / Math.max(1.5, growthLeft(age)), 0.05, 1.5);

/** Potential for the real athletes at the start of a career. */
export function withPotential(a: Athlete): Person {
  const late = (a.age ?? 27) >= 20 && chance(0.07) ? uniform(1, 3.5) : 0;
  // Less is left near the top
  const left = growthLeft((a.age ?? 27) - late) * Math.exp(normal(-0.1, 0.45)) * clamp((99 - a.overall_rating) / 32, 0.25, 1) + exponential();
  return { ...a, late, guess: normal(), potential: withinReach({ ...a, potential: Math.min(99, a.overall_rating + left) }) };
}

/** After a season: better results than expected, and the athlete's own goals, lift what is possible a little. */
export function raisedPotential(st: Career, a: Person, dev: Dev): number {
  const [races, better] = dev.luck ?? [0, 0];
  const lift = races >= 4 ? clamp((better / Math.max(1, races) - 0.04) * 10, 0, 1.5) : 0;
  const goals = sum((st.objectives[a.fullName] ?? []).filter((g) => g.given).map((g) => ({ steady: 0.2, good: 0.5, challenge: 1 })[g.level]));
  return Math.min(99, a.potential + (lift + goals) * ((a.age ?? 27) < 30 ? 1 : 0.4));
}
/** Now and then someone finds another gear after 30. */
export function lateBloom(a: Person): number {
  const age = growAge(a), left = a.potential - a.overall_rating;
  return age >= 30 && age < 36 && left > 2 && chance(LATE_BLOOM) ? Math.min(left, uniform(1.5, 4)) : 0;
}

// ---- What the scouts think ---------------------------------------------------

export function lookAt(st: Career, names: string[], looks = 1): void {
  for (const n of names) st.looks[n] = (st.looks[n] ?? 0) + looks;
}

/**
 * Their best guess, or null for someone they don't know. It gets closer the more they see of an
 * athlete, but it can still be wrong.
 */
export function potentialRange(st: Career, a: Person): [number, number] | null {
  const mine = a.nation === st.nation && !("region" in a), looks = (st.looks[a.fullName] ?? 0) + (mine ? TEAM_LOOKS : 0);
  if (looks <= 0) return null;
  const trait = st.staff.juniors?.trait;
  const half = Math.max(2, atLevel(RANGE_WIDTH, skillLevel(st.staff.juniors, "eye")) / Math.sqrt(1 + 0.35 * looks));
  const middle = withinReach(a) + half * 0.75 * a.guess + (trait === "hopeful" ? 2.5 : trait === "doubtful" ? -2.5 : 0);
  let low = middle - half, high = middle + half;
  // Nobody expects less than an athlete already shows
  if (mine && !isUnseen(st, a.fullName)) [low, high] = [Math.max(low, a.overall_rating), Math.max(high, a.overall_rating + 1)];
  // The older they are, the less is still to come
  high = Math.min(99, round(Math.min(high, a.overall_rating + room(a.age))));
  return [Math.min(high - 1, Math.max(1, round(low))), high];
}

// ---- Ratings of the new ones -------------------------------------------------

export const isUnseen = (st: Career, name: string): boolean => name in st.unseen;
export function markUnseen(st: Career, names: string[]): void {
  for (const n of names) st.unseen[n] = 0;
}
/** After a race. */
export function countStarts(st: Career, starters: string[]): void {
  for (const n of starters) if (n in st.unseen && ++st.unseen[n] >= REVEAL_RACES) delete st.unseen[n];
}

/** What shows after a race or two; the same every time for an athlete. */
export function unseenRange(name: string, value: number, races: number): [number, number] {
  const width = UNSEEN_WIDTH[races - 1], low = round(value - width * (0.15 + 0.7 * (sum([...name].map((c) => c.codePointAt(0)!)) % 11) / 10));
  return [Math.max(1, low), Math.min(99, low + width)];
}
/** The overall rating as far as the player knows it, to sort by: the unknown come last. */
export function knownRating(st: Career, a: { fullName: string; overall_rating: number }): number {
  const races = st.unseen[a.fullName];
  return races === undefined ? a.overall_rating : races === 0 ? 0 : mean(unseenRange(a.fullName, a.overall_rating, races));
}
