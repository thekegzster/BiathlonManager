// The big climb of every course, skied by hand and without the pictures: how steep it is, what
// pushing does to the heart, and what it is all worth to the race. A heart in the red makes the
// athlete crack; a high one at the top means shaky hands on the range.
import { clamp } from "../core/util.ts";
import type { Level } from "./aiming.ts";
import type { RaceEvent } from "./simulate.ts";
import { courseOf } from "./venues.ts";

export const CLIMB_PART = 3; // in this quarter of every lap...
export const CLIMB_FROM = 0.3; // ...from here...
const CLIMB_SHARE = 0.55; // ...and for at most this much of it
export const CLIMB_ON_MAP = 0.4;
const CLIMB_SEC = 40;

/** When an athlete is on the climb of this lap: race time and seconds. */
export const climbTime = (e: RaceEvent): { at: number; seconds: number } => ({ at: e.tStart + CLIMB_FROM * e.segmentSeconds, seconds: Math.min(CLIMB_SEC, CLIMB_SHARE * e.segmentSeconds) });

/** Always the same for a venue. */
function fixed(text: string): (i: number) => number {
  const seed = [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7);
  return (i) => { const x = Math.sin(seed + i * 78.233) * 43758.5453; return x - Math.floor(x); };
}
/** How steep it is from the bottom to the top, from 0 (nearly flat) to 1 (a wall), in equal steps. */
export function climbShape(venue: string): number[] {
  const luck = fixed(venue), steps = 6, first = luck(0) < 0.5 ? 0 : 1;
  const course = courseOf(venue);
  if (course === "climb") return Array.from({ length: steps }, (_, i) => i === 2 ? 0.5 : 0.82 + 0.18 * luck(i + 1));
  if (course === "flat") return Array.from({ length: steps }, (_, i) => i === steps - 1 ? 0.5 : 0.05 + 0.3 * luck(i + 1));
  // Steep and easier stretches take turns; the last one is always hard
  return Array.from({ length: steps }, (_, i) => i === steps - 1 ? 0.75 + 0.25 * luck(9) : i % 2 === first ? 0.72 + 0.28 * luck(i + 1) : 0.08 + 0.34 * luck(i + 1));
}
export function steepAt(shape: number[], at: number): number {
  const x = clamp(at, 0, 1) * shape.length - 0.5, i = Math.floor(x), k = x - i, ease = k * k * (3 - 2 * k), value = (j: number) => shape[clamp(j, 0, shape.length - 1)];
  return value(i) + (value(i + 1) - value(i)) * ease;
}

const STRENGTH = 0.27; // how much faster all out is than their own pace
const STEEP = { load: 0.55, pays: 1 }; // what a wall adds to the work, and to what it gains
const EASY = 0.55; // work the heart can keep up with
const SHELTER = 0.08; // more of it behind somebody
const SPEEDS: Record<Level, number> = { beginner: 0.062, amateur: 0.07, advanced: 0.078, professional: 0.086 }; // how fast the heart goes up
const CRACK_SEC = 7, CRACK_SLOW = 0.17; // falling apart, and how much slower that is

export interface Climb {
  shape: number[];
  /** Seconds it takes at their own pace, and how much of that is done. */
  all: number;
  done: number;
  time: number;
  /** How hard they go, 0-1; 0.5 is their own pace. */
  effort: number;
  /** From 0 (calm) to 1 (as high as it goes). */
  heart: number;
  /** Heavy legs can keep up with less. */
  able: number;
  rate: number;
  /** Seconds left of falling apart, and how often it happened. */
  cracked: number;
  cracks: number;
  spent: number;
}
/** `legs`: what is left in them; `aim`: how out of breath they are already (extra misses). */
export const newClimb = (venue: string, seconds: number, legs: number, aim: number, level: Level): Climb => (
  { shape: climbShape(venue), all: seconds, done: 0, time: 0, effort: 0.5, heart: clamp(0.36 + 0.5 * aim, 0.2, 0.6), able: EASY - 0.1 * clamp((0.3 - legs) / 0.3, 0, 1), rate: SPEEDS[level], cracked: 0, cracks: 0, spent: 0 }
);
export const steepNow = (c: Climb): number => steepAt(c.shape, c.done / c.all);

/** `dt` seconds on; true at the top. `push`: they are told to go; `sheltered`: right behind somebody. */
export function climbOn(c: Climb, dt: number, push: boolean, sheltered: boolean): boolean {
  const steep = steepNow(c), goal = c.cracked > 0 ? 0.15 : push ? 1 : 0.18;
  c.time += dt;
  c.cracked = Math.max(0, c.cracked - dt);
  c.effort += (goal - c.effort) * Math.min(1, dt * 2.4);
  c.spent += dt * (c.effort - 0.5);
  const work = c.effort * (1 - STEEP.load / 2 + STEEP.load * steep) - c.able - (sheltered ? SHELTER : 0);
  c.heart = clamp(c.heart + dt * c.rate * work * (work < 0 ? 0.8 : 1.4) * (c.cracked ? 0.7 : 1), 0.05, 1);
  if (c.heart >= 1 && !c.cracked) {
    c.cracked = CRACK_SEC;
    c.cracks++;
  }
  c.done += dt * (1 + STRENGTH * (c.effort - 0.5) * (1 - STEEP.pays / 2 + STEEP.pays * steep) - (c.cracked ? CRACK_SLOW : 0));
  return c.done >= c.all;
}

/** What it changes in the race: seconds won, extra misses at the next shooting (share) and legs used. */
export interface ClimbResult {
  gain: number;
  aim: number;
  legs: number;
}
export const climbResult = (c: Climb): ClimbResult => (
  { gain: clamp(c.all - c.time, -5, 5), aim: 0.3 * (c.heart - 0.45) + 0.1 * Math.min(2, c.cracks), legs: 0.05 * c.spent / c.all + 0.03 * Math.min(2, c.cracks) }
);
