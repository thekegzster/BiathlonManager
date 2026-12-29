// The big climb of every course, skied by hand and without the pictures. The player pushes or eases
// off: pushing wins the most where it is steep, but takes the breath away, and whoever runs out of it
// blows up. Behind somebody it is easier. Rivals nearby wear out under the pressure, and whoever has
// something left at the top carries the speed over it.
import { uniform } from "../core/rng.ts";
import { clamp } from "../core/util.ts";
import type { Level } from "./aiming.ts";
import type { RaceEvent } from "./simulate.ts";
import { PLAIN, terrainOf } from "./terrain.ts";

const CLIMB_SHARE = 0.55; // of its quarter of the lap, at most
export const CLIMB_ON_MAP = 0.4;

/** When an athlete is on the climb of this lap: race time and seconds. */
export const climbTime = (e: RaceEvent, { climb } = PLAIN): { at: number; seconds: number } => ({ at: e.tStart + climb.from * e.segmentSeconds, seconds: Math.min(climb.seconds, CLIMB_SHARE * e.segmentSeconds) });
/** The big climb is in this part of the lap. */
export const hasClimb = (e: RaceEvent, { climb } = PLAIN): boolean => e.checkpointType !== "SHOOT" && e.part === climb.part;

/** Always the same for a venue. */
function fixed(text: string): (i: number) => number {
  const seed = [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7);
  return (i) => { const x = Math.sin(seed + i * 78.233) * 43758.5453; return x - Math.floor(x); };
}
/** How steep it is from the bottom to the crest, from 0 (nearly flat) to 1 (a wall), in equal steps. */
export function climbShape(venue: string): number[] {
  const luck = fixed(venue), { hills, climb: { kind } } = terrainOf(venue), first = luck(0) < 0.5 ? 0 : 1;
  const steep = (i: number): number => {
    if (kind === "wall") return i === 0 ? 0.35 : i === 1 ? 0.65 : 0.88 + 0.12 * luck(i);
    if (kind === "grind") return 0.5 + 0.2 * luck(i) + 0.012 * i;
    return i === 7 ? 0.8 : Math.floor(i / 2) % 2 === first ? 0.75 + 0.25 * luck(i) : 0.02 + 0.22 * luck(i);
  };
  return Array.from({ length: 8 }, (_, i) => clamp(steep(i) * (1 + 0.12 * hills), 0, 1));
}
/** From here on the hill is won, and it goes down again. */
export const CREST = 0.87;
const OVER_THE_TOP = -0.4;
export function steepAt(shape: number[], at: number): number {
  const x = clamp(at / CREST, 0, 1) * shape.length - 0.5, i = Math.floor(x), k = x - i, ease = k * k * (3 - 2 * k), value = (j: number) => shape[clamp(j, 0, shape.length - 1)];
  const hill = value(i) + (value(i + 1) - value(i)) * ease;
  return hill + (OVER_THE_TOP - hill) * clamp((at - CREST) / 0.05, 0, 1);
}

const RISE = 0.35, FALL = 0.45; // seconds until the body does what it is told
// How much faster or slower than their own pace they are; `steep`: what a wall adds
const PUSH = { pace: 0.05, steep: 0.38, crest: 0.62 }, EASE = { pace: 0.03, steep: 0.07, crest: 0.12 };
// Breath a second: what pushing takes, and what comes back
const TAKES = { flat: 0.12, steep: 0.05, crest: 0.14 }, BACK = { flat: 0.16, steep: 0.095 };
const BEHIND = { from: 0.15, to: 1.4, takes: 0.6, back: 1.6, ease: 0.2, room: 0.6 }; // seconds behind somebody, and what it is worth
const BLOWN = { sec: 5, pace: 0.38, steep: 0.2, left: 0.62 };
const LEGS = 0.0024; // what a second of pushing takes
const NEAR = 1.7; // seconds within which a rival feels the pressure
export const DROP_SEC = 2; // what it costs them to be dropped
/** How fast the breath goes. */
const HARDER: Record<Level, number> = { beginner: 0.84, amateur: 0.92, advanced: 1, professional: 1.08 };
const MOST = 6, LEAST = -8;

export interface ClimbRival {
  /** Seconds they are ahead at the bottom and at the top, if the player's athlete just skis. */
  bottom: number;
  top: number;
  /** Teammates just ski. */
  mate: boolean;
  /** What is left in them: 1 is fresh, at 0 they lose contact. */
  left: number;
  /** Seconds won for the moment by a move of their own, or by hanging on. */
  won: number;
  /** When they go, and until when. */
  next: number;
  going: number;
  /** When they lost contact. */
  dropped: number | null;
}
export interface Climb {
  shape: number[];
  /** Seconds it takes at their own pace, and how much of that is done. */
  all: number;
  done: number;
  time: number;
  rivals: ClimbRival[];
  /** What the player wants, and how hard the athlete goes, 0-1. */
  push: boolean;
  effort: number;
  /** From 0 (calm) to 1 (empty), and how fast it gets there. */
  heart: number;
  harder: number;
  /** Until when they are blown, and how often they were. */
  blown: number;
  blows: number;
  spent: number;
  /** The rival they sit behind. */
  behind: ClimbRival | null;
}
/** Someone on the hill. `legs`: how much more they have left than the others around. */
export const climbRival = (bottom: number, top: number, legs: number, mate: boolean, all: number): ClimbRival => ({
  bottom, top, mate, left: clamp(uniform(0.35, 1.05) + 0.8 * legs, 0.25, 1.15), won: 0, next: all * uniform(0.15, 0.95), going: -1, dropped: null,
});
/** `legs`: what is left in them; `aim`: how out of breath they are already (extra misses). */
export const newClimb = (venue: string, seconds: number, legs: number, aim: number, level: Level, rivals: ClimbRival[]): Climb => ({
  shape: climbShape(venue), all: seconds, done: 0, time: 0, rivals, push: false, effort: 0.4, heart: clamp(0.28 + 0.5 * aim, 0.15, 0.5), harder: HARDER[level] * (1.22 - 0.4 * clamp(legs, 0, 0.7)),
  blown: -1, blows: 0, spent: 0, behind: null,
});
const share = (c: Climb) => c.done / c.all;
export const steepNow = (c: Climb): number => steepAt(c.shape, share(c));
export const isBlown = (c: Climb): boolean => c.time < c.blown;
export const isGoing = (c: Climb, r: ClimbRival): boolean => c.time < r.going;
/** How worn out they look: 0 fresh, 1 about to crack or dropped. */
export const wornOut = (r: ClimbRival): number => r.dropped !== null ? 1 : r.mate ? 0.15 : clamp(1.15 - 1.25 * r.left, 0, 1);

/** Seconds they are ahead now. At the top everyone is where they are in the race, but for who was dropped. */
export const rivalAhead = (c: Climb, r: ClimbRival): number => r.bottom + (r.top - r.bottom) * clamp(share(c), 0, 1) + r.won * clamp((1 - share(c)) / 0.2, 0, 1) - (r.dropped === null ? 0 : DROP_SEC * clamp((c.time - r.dropped) / 3, 0, 1)) - (c.done - c.time);

function rivalOn(c: Climb, r: ClimbRival, dt: number, steep: number): void {
  if (r.mate || r.dropped !== null) return;
  const by = rivalAhead(c, r), near = Math.abs(by) < NEAR, pressed = near && c.effort > 0.6 && !isBlown(c);
  if (c.time >= r.next) {
    r.next = Infinity;
    if (near && r.left > 0.4 && share(c) < 0.75) r.going = c.time + 2.6;
  }
  const going = isGoing(c, r), holds = pressed && by < 0.5 && r.left > 0.2;
  r.won = going ? r.won + 0.36 * dt : holds ? Math.min(Math.max(r.won, 0.7), r.won + 0.13 * dt) : r.won * Math.exp(-dt / 4);
  r.left -= dt * (0.004 + 0.006 * steep + (pressed ? 0.015 + 0.05 * steep : 0) + (going ? 0.04 : 0));
  if (r.left <= 0) r.dropped = c.time;
}
/** `dt` seconds on; true when they are over the top. */
export function climbOn(c: Climb, dt: number): boolean {
  c.time += dt;
  const crest = share(c) >= CREST, steep = clamp(steepNow(c), 0, 1), blown = isBlown(c), want = c.push && !blown ? 1 : 0;
  c.effort += (want - c.effort) * (1 - Math.exp(-dt / (want ? RISE : FALL)));
  for (const r of c.rivals) rivalOn(c, r, dt, steep);
  const ahead = c.rivals.map((r) => ({ r, by: rivalAhead(c, r) })).filter(({ r, by }) => r.dropped === null && by > BEHIND.from && by < BEHIND.to).sort((a, b) => a.by - b.by)[0];
  c.behind = ahead && !blown ? ahead.r : null;

  const e = c.effort, takes = (crest ? TAKES.crest : TAKES.flat + TAKES.steep * steep) * c.harder * (c.behind ? BEHIND.takes : 1), back = (BACK.flat - BACK.steep * steep) * (c.behind ? BEHIND.back : 1);
  c.heart = clamp(c.heart + dt * (e * takes - (1 - e) * back), 0.05, 1);
  c.spent += LEGS * e * dt;
  if (c.heart >= 1 && !blown) {
    c.blown = c.time + BLOWN.sec;
    c.blows++;
  }
  if (blown) c.heart = Math.max(BLOWN.left, c.heart);
  const fast = crest ? PUSH.crest : PUSH.pace + PUSH.steep * steep, slow = (crest ? EASE.crest : EASE.pace + EASE.steep * steep) * (c.behind ? BEHIND.ease : 1);
  let pace = blown ? -(BLOWN.pace + BLOWN.steep * steep) : e * fast - (1 - e) * slow;
  // Whoever sits behind somebody goes as fast as they do
  if (c.behind && e < 0.5 && ahead.by < BEHIND.room) pace = Math.min(pace, 0);
  c.done += dt * (1 + pace);
  return c.done >= c.all;
}

/** What it changes in the race: seconds won, extra misses at the next shooting (share) and legs used. */
export interface ClimbResult {
  gain: number;
  aim: number;
  legs: number;
}
export const climbResult = (c: Climb): ClimbResult => ({ gain: clamp(c.all - c.time, LEAST, MOST), aim: 0.34 * (c.heart - 0.5) + 0.05 * Math.min(2, c.blows), legs: c.spent - 0.012 });
